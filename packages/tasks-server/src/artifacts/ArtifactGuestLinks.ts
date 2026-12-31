import { GuestShareId } from "@t3tools/contracts/baseSchemas";
import { GUEST_SHARE_TTL_MS, type GuestRedeemRequest } from "@t3tools/contracts/guestShare";
import {
  ARTIFACT_GUEST_PARAM,
  type ArtifactGuestEvent,
  type ArtifactGuestPage,
  type ArtifactGuestSave,
} from "@t3tools/tasks-contracts/artifactGuestPage";
import {
  ARTIFACT_GUEST_MAX_STATE_LENGTH,
  ARTIFACT_GUEST_WRITE_LIMIT,
  ARTIFACT_GUEST_WRITE_WINDOW_MS,
  ARTIFACT_MAX_STATE_LENGTH,
  type Artifact,
  type ArtifactFile,
  type ArtifactGuestResolveInput,
  ArtifactId,
  ArtifactKind,
  ArtifactVersionNumber,
  TaskError,
} from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Base64Url from "effect/encoding/Base64Url";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import {
  AnalyticsService,
  CloudManagedEndpointRuntime,
  PayloadSigner,
  ServerSettingsService,
} from "../../../../apps/server/src/extensionApi.ts";
import { ARTIFACT_PERSON, ArtifactService } from "./ArtifactService.ts";

const SIGNING_SECRET_NAME = "artifact-guest-signing-key";
const LINK_ID_BYTES = 16;
/** How soon an open page notices what nothing announces, such as Connect no longer serving it. */
const RECHECK_INTERVAL = Duration.seconds(30);

const GUEST_MESSAGES = {
  invalid: "This guest link is not valid.",
  inactive: "This guest link has ended.",
  used: "This guest link was already used in another browser.",
  unreachable: "This guest link does not work right now.",
  stale_page: "This page has changed. Reload it to continue.",
  too_large: "This page holds more than a guest can save.",
  too_often: "This page saves too often. Wait a moment.",
  failed: "The owner's computer could not do this.",
} as const;

/** What a guest is told. The message comes from `reason`, never from a cause. */
export class ArtifactGuestError extends Schema.TaggedError<ArtifactGuestError>()(
  "ArtifactGuestError",
  {
    reason: Schema.Literals([
      "invalid",
      "inactive",
      "used",
      "unreachable",
      "stale_page",
      "too_large",
      "too_often",
      "failed",
    ]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return GUEST_MESSAGES[this.reason];
  }
}

const refuse = (reason: ArtifactGuestError["reason"]) => new ArtifactGuestError({ reason });
const isGuestError = Schema.is(ArtifactGuestError);
const asGuestError = (cause: unknown) =>
  isGuestError(cause) ? cause : new ArtifactGuestError({ reason: "failed", cause });

const isTaskError = Schema.is(TaskError);
const fail = (message: string, code: string) => new TaskError({ message, code });
const asOwnerError = (cause: unknown) =>
  isTaskError(cause)
    ? cause
    : new TaskError({ message: "Up.computer couldn't change this guest link.", cause });

const Patch = Schema.Record(Schema.String, Schema.Json);
const PatchJson = Schema.fromJsonString(Patch);
const encodePatch = Schema.encodeEffect(PatchJson);
const decodeState = Schema.decodeUnknownEffect(Schema.NullOr(PatchJson));
const OpenLink = Schema.Struct({
  linkId: GuestShareId,
  artifactId: ArtifactId,
  host: Schema.String,
  expiresAt: Schema.String,
  guestName: Schema.NullOr(Schema.String),
  patch: Schema.NullOr(PatchJson),
  round: Schema.Int,
  title: Schema.String,
  kind: ArtifactKind,
  version: ArtifactVersionNumber,
});
type OpenLink = typeof OpenLink.Type;
const decodeOpenLinks = Schema.decodeUnknownEffect(Schema.Array(OpenLink));

/**
 * Guest links for artifacts: the owner opens one, and one browser without a session uses the
 * latest version of that page. A guest writes to the link's own row and to nothing else, so
 * nothing here may start a run, send a message, or touch a task, the page or the owner's state.
 */
export class ArtifactGuestLinks extends Context.Service<
  ArtifactGuestLinks,
  {
    readonly create: (id: ArtifactId) => Effect.Effect<{ readonly url: string }, TaskError>;
    readonly end: (id: ArtifactId) => Effect.Effect<void, TaskError>;
    /** The owner keeps what the guest did, as the next version, or drops it. */
    readonly resolve: (input: ArtifactGuestResolveInput) => Effect.Effect<Artifact, TaskError>;

    /** Spends the link and returns the session token for the guest's cookie. */
    readonly redeem: (
      request: GuestRedeemRequest,
    ) => Effect.Effect<
      { readonly linkId: GuestShareId; readonly token: string },
      ArtifactGuestError
    >;
    readonly check: (session: string) => Effect.Effect<void, ArtifactGuestError>;
    readonly stream: (
      session: string,
    ) => Effect.Effect<Stream.Stream<ArtifactGuestEvent>, ArtifactGuestError>;
    readonly page: (session: string) => Effect.Effect<ArtifactGuestPage, ArtifactGuestError>;
    /** A file of the latest version; `version` is the one the guest's page was built from. */
    readonly asset: (
      session: string,
      version: number,
      name: string,
    ) => Effect.Effect<ArtifactFile, ArtifactGuestError>;
    /** Saves what the guest did. `read` runs only for a guest who may still save. */
    readonly save: <R>(
      session: string,
      read: Effect.Effect<ArtifactGuestSave, ArtifactGuestError, R>,
    ) => Effect.Effect<void, ArtifactGuestError, R>;
  }
>()("@t3tools/tasks-server/artifacts/ArtifactGuestLinks") {}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const artifacts = yield* ArtifactService;
  const settings = yield* ServerSettingsService;
  const connect = yield* CloudManagedEndpointRuntime;
  const analytics = yield* AnalyticsService;
  const random = yield* SecureRandom.SecureRandom;
  const signer = yield* PayloadSigner.make(SIGNING_SECRET_NAME);

  const enabled = settings.getSettings.pipe(
    Effect.map((current) => current.artifactGuestLinksEnabled),
    Effect.orElseSucceed(() => false),
  );
  const hostname = Effect.map(connect.inspectConnector, (facts) => facts?.hostname ?? null);
  const used = (feature: string) =>
    analytics.record("feature.used", { feature: `artifact_guest_link.${feature}` });

  // Switched off, every link ends for good: switching it on again opens none of them.
  const changes = yield* settings.subscribeChanges;
  const endAll = artifacts
    .endGuestLinks()
    .pipe(
      Effect.catch((error) =>
        Effect.logWarning("Could not end the artifacts' guest links").pipe(
          Effect.annotateLogs({ error: error.message }),
        ),
      ),
    );
  if (!(yield* enabled)) yield* endAll;
  yield* changes.pipe(
    Stream.map((current) => current.artifactGuestLinksEnabled),
    Stream.changes,
    Stream.runForEach((on) => (on ? Effect.void : endAll)),
    Effect.forkScoped,
  );

  // A token is `<link id>.<signature>`: nothing secret is stored, and a link that is gone from
  // its row has no working token.
  const sign = (kind: "invite" | "session", linkId: string) =>
    signer.sign(`${kind}:${linkId}`).pipe(Effect.orDie);
  const verify = Effect.fnUntraced(function* (kind: "invite" | "session", token: string) {
    const [linkId, signature, extra] = token.split(".");
    if (!linkId || !signature || extra !== undefined) return yield* refuse("invalid");
    const valid = yield* signer.verify(`${kind}:${linkId}`, signature).pipe(Effect.orDie);
    return valid ? GuestShareId.make(linkId) : yield* refuse("invalid");
  });

  const readOpen = Effect.fnUntraced(function* (linkId: GuestShareId) {
    const [link] = yield* sql`
      SELECT g.link_id AS "linkId", g.artifact_id AS "artifactId", g.host,
        g.expires_at AS "expiresAt", g.guest_name AS "guestName", g.patch_json AS "patch",
        g.round, a.title, a.kind, a.current_version AS "version"
      FROM artifact_guest_links g JOIN artifacts a ON a.id = g.artifact_id
      WHERE g.link_id = ${linkId} AND g.ended_at IS NULL AND a.archived_at IS NULL
    `.pipe(Effect.flatMap(decodeOpenLinks));
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    return link === undefined || now >= Date.parse(link.expiresAt)
      ? yield* refuse("inactive")
      : link;
  });
  /** The open link a token stands for, while Connect still serves the address it points at. */
  const authorize = Effect.fn("ArtifactGuestLinks.authorize")(function* (
    kind: "invite" | "session",
    token: string,
  ) {
    const linkId = yield* verify(kind, token);
    if (!(yield* enabled)) return yield* refuse("inactive");
    const link = yield* readOpen(linkId);
    if (kind === "session" && link.guestName === null) return yield* refuse("inactive");
    if ((yield* hostname) !== link.host) return yield* refuse("unreachable");
    return link;
  });

  const ownerState = Effect.fnUntraced(function* ({ artifactId, version }: OpenLink) {
    const current = yield* artifacts.version(artifactId, version);
    return { current, state: yield* decodeState(current.state) };
  });

  const create = Effect.fn("ArtifactGuestLinks.create")(function* (id: ArtifactId) {
    if (!(yield* enabled))
      return yield* fail(
        "Guest links for artifacts are off. Turn them on in Settings > Labs.",
        "artifact_guest_links_off",
      );
    const host = yield* hostname;
    if (host === null)
      return yield* fail(
        "Guest links need a running UpComputer Connect tunnel.",
        "artifact_guest_connect_unavailable",
      );
    const linkId = Base64Url.encode(yield* random.randomBytes(LINK_ID_BYTES));
    const now = yield* DateTime.now;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        const artifact = yield* artifacts.get(id);
        if (artifact.archivedAt !== null)
          return yield* fail("An archived artifact can't be shared.", "artifact_archived");
        if ((yield* artifacts.guestInput(id)) !== null)
          return yield* fail(
            "Keep or discard what the last guest did, then make a new link.",
            "artifact_guest_input_waits",
          );
        yield* sql`INSERT OR REPLACE INTO artifact_guest_links
          (artifact_id, link_id, host, created_at, expires_at)
          VALUES (${id}, ${linkId}, ${host}, ${DateTime.formatIso(now)},
            ${DateTime.formatIso(DateTime.add(now, { milliseconds: GUEST_SHARE_TTL_MS }))})`;
      }),
    );
    yield* artifacts.announce(id);
    yield* used("create");
    const secret = `${linkId}.${yield* sign("invite", linkId)}`;
    return { url: `https://${host}/guest?${ARTIFACT_GUEST_PARAM}=${linkId}#${secret}` };
  }, Effect.mapError(asOwnerError));

  const end = Effect.fn("ArtifactGuestLinks.end")(function* (id: ArtifactId) {
    yield* artifacts.endGuestLinks(id);
    yield* used("close");
  });

  const resolve = Effect.fn("ArtifactGuestLinks.resolve")(function* (
    input: ArtifactGuestResolveInput,
  ) {
    const { id } = input;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        const guest = yield* artifacts.guestInput(id);
        if (guest === null || guest.linkId !== input.linkId)
          return yield* fail(
            "There is nothing from this guest to decide on.",
            "artifact_guest_input_gone",
          );
        if (guest.revision !== input.revision)
          return yield* fail(
            `${guest.guestName} did more since you looked. Look again, then decide.`,
            "artifact_guest_input_changed",
          );
        if (input.decision === "keep") {
          const { currentVersion } = yield* artifacts.get(id);
          const { state } = yield* artifacts.version(id, currentVersion);
          // A version of its own: the one before still has what the owner had.
          yield* artifacts.update(
            {
              id,
              baseVersion: currentVersion,
              state: { ...(yield* decodeState(state)), ...guest.patch },
              summary: "Kept what a guest did",
            },
            ARTIFACT_PERSON,
          );
        }
        yield* sql`UPDATE artifact_guest_links
          SET patch_json = NULL, revision = revision + 1, round = round + 1
          WHERE artifact_id = ${id}`;
        yield* sql`DELETE FROM artifact_guest_links WHERE artifact_id = ${id}
          AND (ended_at IS NOT NULL OR expires_at <= ${DateTime.formatIso(yield* DateTime.now)})`;
      }),
    );
    yield* artifacts.announce(id);
    yield* used(input.decision);
    return yield* artifacts.get(id);
  }, Effect.mapError(asOwnerError));

  const redeem = Effect.fn("ArtifactGuestLinks.redeem")(function* (request: GuestRedeemRequest) {
    const { linkId, artifactId } = yield* authorize("invite", request.credential);
    // One statement, so of two browsers with the same link only one gets in.
    const joined = yield* sql`UPDATE artifact_guest_links SET guest_name = ${request.name}
      WHERE link_id = ${linkId} AND guest_name IS NULL RETURNING link_id`;
    if (joined.length === 0) return yield* refuse("used");
    yield* artifacts.announce(artifactId);
    yield* used("join");
    return { linkId, token: `${linkId}.${yield* sign("session", linkId)}` };
  }, Effect.mapError(asGuestError));

  const check = Effect.fn("ArtifactGuestLinks.check")(function* (session: string) {
    yield* authorize("session", session);
  }, Effect.mapError(asGuestError));

  const stream = Effect.fn("ArtifactGuestLinks.stream")(function* (session: string) {
    const { artifactId, expiresAt } = yield* authorize("session", session);
    /** Null closes the response without `ended`: the browser asks again, and may get back in. */
    const look = authorize("session", session).pipe(
      Effect.map(({ linkId, title, kind, version, round, expiresAt }): ArtifactGuestEvent => ({
        type: "view",
        view: { linkId, title, kind, version, round, expiresAt },
      })),
      Effect.catch((error) =>
        Effect.succeed(
          isGuestError(error) && error.reason === "inactive" ? ({ type: "ended" } as const) : null,
        ),
      ),
    );
    const untilExpiry = Math.max(
      0,
      Date.parse(expiresAt) - DateTime.toEpochMillis(yield* DateTime.now),
    );
    return artifacts.changes.pipe(
      Stream.filter(({ kind, artifactIds }) => kind === "sync" || artifactIds.includes(artifactId)),
      Stream.map(() => undefined),
      Stream.merge(Stream.fromEffect(Effect.sleep(untilExpiry))),
      Stream.merge(Stream.tick(RECHECK_INTERVAL)),
      Stream.mapEffect(() => look),
      Stream.changesWith((left, right) => Equal.equals(left, right)),
      Stream.takeUntil((event) => event === null || event.type === "ended"),
      Stream.filter((event) => event !== null),
    );
  }, Effect.mapError(asGuestError));

  const page = Effect.fn("ArtifactGuestLinks.page")(function* (session: string) {
    const link = yield* authorize("session", session);
    const { current, state } = yield* ownerState(link);
    return {
      version: link.version,
      round: link.round,
      content: current.content,
      data: current.data,
      state: link.patch === null ? current.state : yield* encodePatch({ ...state, ...link.patch }),
      assets: current.assets.map(({ name }) => name),
    };
  }, Effect.mapError(asGuestError));

  const asset = Effect.fn("ArtifactGuestLinks.asset")(function* (
    session: string,
    version: number,
    name: string,
  ) {
    const link = yield* authorize("session", session);
    if (version !== link.version) return yield* refuse("stale_page");
    return yield* artifacts.asset(link.artifactId, version, name);
  }, Effect.mapError(asGuestError));

  /** The saves of each link in the current window. Links that ended leave with the next window. */
  const saves = new Map<GuestShareId, { readonly since: number; count: number }>();
  const countSave = Effect.fnUntraced(function* (linkId: GuestShareId) {
    const now = DateTime.toEpochMillis(yield* DateTime.now);
    for (const [id, { since }] of saves)
      if (now - since >= ARTIFACT_GUEST_WRITE_WINDOW_MS) saves.delete(id);
    const window = saves.get(linkId) ?? { since: now, count: 0 };
    saves.set(linkId, window);
    window.count += 1;
    if (window.count > ARTIFACT_GUEST_WRITE_LIMIT) return yield* refuse("too_often");
  });

  const save = Effect.fn("ArtifactGuestLinks.save")(function* <R>(
    session: string,
    read: Effect.Effect<ArtifactGuestSave, ArtifactGuestError, R>,
  ) {
    const { linkId, artifactId } = yield* authorize("session", session);
    yield* countSave(linkId);
    const { round, patch } = yield* read;
    const { changed, first } = yield* sql.withTransaction(
      Effect.gen(function* () {
        // Read again: the owner may have ended the link or decided while the body came in.
        const link = yield* readOpen(linkId);
        if (link.round !== round) return yield* refuse("stale_page");
        const { state } = yield* ownerState(link);
        // What matches the owner's own state is no change, as a box ticked and unticked again.
        const own = Object.fromEntries(
          Object.entries({ ...link.patch, ...patch }).filter(
            ([key, value]) =>
              state === null || !Object.hasOwn(state, key) || !Equal.equals(state[key], value),
          ),
        );
        const text = Object.keys(own).length === 0 ? null : yield* encodePatch(own);
        if (
          (text?.length ?? 0) > ARTIFACT_GUEST_MAX_STATE_LENGTH ||
          (yield* encodePatch({ ...state, ...own })).length > ARTIFACT_MAX_STATE_LENGTH
        )
          return yield* refuse("too_large");
        yield* sql`UPDATE artifact_guest_links SET patch_json = ${text}, revision = revision + 1
          WHERE link_id = ${linkId}`;
        return { changed: (text === null) !== (link.patch === null), first: link.patch === null };
      }),
    );
    // Only the first change is announced: each one makes every client read its list again.
    if (changed) yield* artifacts.announce(artifactId);
    if (changed && first) yield* used("use");
  }, Effect.mapError(asGuestError));

  return ArtifactGuestLinks.of({ create, end, resolve, redeem, check, stream, page, asset, save });
});

export const layer = Layer.effect(ArtifactGuestLinks, make);
