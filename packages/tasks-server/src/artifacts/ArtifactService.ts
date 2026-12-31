import type { RunId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  Artifact,
  ARTIFACT_LIST_LIMIT,
  ARTIFACT_MAX_ASSET_BYTES,
  ARTIFACT_MAX_ASSETS,
  ARTIFACT_MAX_ASSETS_BYTES,
  ARTIFACT_MAX_STATE_LENGTH,
  ArtifactAsset,
  ArtifactAuthor,
  ArtifactConflict,
  ArtifactGuestInput,
  ArtifactGuestLink,
  ArtifactId,
  ArtifactTags,
  ArtifactVersion,
  ArtifactVersionInfo,
  TaskError,
  type ArtifactAssetInput,
  type ArtifactChange,
  type ArtifactCreateInput,
  type ArtifactFile,
  type ArtifactListInput,
  type ArtifactRestoreInput,
  type ArtifactStateInput,
  type ArtifactUpdateInput,
} from "@t3tools/tasks-contracts/v1";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../../../../apps/server/src/extensionApi.ts";
import { makeFirstUseRecorder } from "../telemetry/firstUse.ts";
import { ARTIFACT_ASSET_EXTENSIONS, artifactMediaType } from "./artifactMedia.ts";

/** Who writes, and the chat and run they write from. */
export interface ArtifactOrigin {
  readonly author: ArtifactAuthor;
  readonly threadId: ThreadId | null;
  readonly runId: RunId | null;
}

export const ARTIFACT_PERSON: ArtifactOrigin = {
  author: { kind: "user", id: null, name: "You" },
  threadId: null,
  runId: null,
};

type WriteError = TaskError | ArtifactConflict;

export class ArtifactService extends Context.Service<
  ArtifactService,
  {
    readonly list: (input: ArtifactListInput) => Effect.Effect<ReadonlyArray<Artifact>, TaskError>;
    readonly get: (id: ArtifactId) => Effect.Effect<Artifact, TaskError>;
    readonly version: (
      id: ArtifactId,
      version: number,
    ) => Effect.Effect<ArtifactVersion, TaskError>;
    /** Newest first. */
    readonly versions: (
      id: ArtifactId,
    ) => Effect.Effect<ReadonlyArray<ArtifactVersionInfo>, TaskError>;
    readonly create: (
      input: ArtifactCreateInput,
      origin: ArtifactOrigin,
    ) => Effect.Effect<Artifact, TaskError>;
    readonly update: (
      input: ArtifactUpdateInput,
      origin: ArtifactOrigin,
    ) => Effect.Effect<Artifact, WriteError>;
    /** Brings an older version back, with its state, as the next one. */
    readonly restore: (
      input: ArtifactRestoreInput,
      origin: ArtifactOrigin,
    ) => Effect.Effect<Artifact, WriteError>;
    readonly updateState: (input: ArtifactStateInput) => Effect.Effect<void, TaskError>;
    readonly setArchived: (id: ArtifactId, archived: boolean) => Effect.Effect<Artifact, TaskError>;
    readonly asset: (
      id: ArtifactId,
      version: number,
      name: string,
    ) => Effect.Effect<ArtifactFile, TaskError>;
    /** What a guest did through a link and the owner has not decided on; null when nothing waits. */
    readonly guestInput: (id: ArtifactId) => Effect.Effect<ArtifactGuestInput | null, TaskError>;
    /** Closes one artifact's guest link, or every one. What a guest did stays for the owner. */
    readonly endGuestLinks: (id?: ArtifactId) => Effect.Effect<void, TaskError>;
    /** Tells every client to read the artifact again, after a change made outside this service. */
    readonly announce: (id: ArtifactId) => Effect.Effect<void>;
    /** The folder with one artifact's files. */
    readonly directory: (id: ArtifactId) => string;
    readonly changes: Stream.Stream<ArtifactChange>;
  }
>()("@t3tools/tasks-server/artifacts/ArtifactService") {}

const fail = (message: string, code?: string) =>
  new TaskError({ message, ...(code === undefined ? {} : { code }) });
const isTaskError = Schema.is(TaskError);
const isConflict = Schema.is(ArtifactConflict);
const asError = (cause: unknown) =>
  isTaskError(cause)
    ? cause
    : new TaskError({ message: "Up.computer couldn't read or save this artifact.", cause });
const asWriteError = (cause: unknown) => (isConflict(cause) ? cause : asError(cause));

const JsonObject = Schema.fromJsonString(Schema.Record(Schema.String, Schema.Json));
const decodeState = Schema.decodeUnknownEffect(JsonObject);
const encodeState = Schema.encodeEffect(JsonObject);
const encodeTags = Schema.encodeEffect(Schema.fromJsonString(ArtifactTags));
const encodeAuthor = Schema.encodeEffect(Schema.fromJsonString(ArtifactAuthor));
const Assets = Schema.fromJsonString(Schema.Array(ArtifactAsset));
const encodeAssets = Schema.encodeEffect(Assets);

const decodeGuestInputs = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ ...ArtifactGuestInput.fields, patch: JsonObject })),
);

const versionInfoRow = {
  ...ArtifactVersionInfo.fields,
  author: Schema.fromJsonString(ArtifactAuthor),
};
const decodeVersionInfos = Schema.decodeUnknownEffect(Schema.Array(Schema.Struct(versionInfoRow)));
const decodeVersions = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ ...ArtifactVersion.fields, ...versionInfoRow, assets: Assets })),
);
const decodeArtifacts = Schema.decodeUnknownEffect(
  Schema.Array(
    Schema.Struct({
      ...Artifact.fields,
      tags: Schema.fromJsonString(ArtifactTags),
      createdBy: Schema.fromJsonString(ArtifactAuthor),
      lastChange: Schema.fromJsonString(
        Schema.Struct({
          ...Artifact.fields.lastChange.fields,
          author: Schema.fromJsonString(ArtifactAuthor),
        }),
      ),
      guestLink: Schema.NullOr(Schema.fromJsonString(ArtifactGuestLink)),
    }),
  ),
);

const now = Effect.map(DateTime.now, DateTime.formatIso);

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const recordFirstUse = yield* makeFirstUseRecorder;
  const digest = yield* Digest.Digest;
  const { stateDir } = yield* ServerConfig;
  const directory = (id: ArtifactId) => path.join(stateDir, "artifacts", id);
  const assetPath = (id: ArtifactId, hash: string) => path.join(directory(id), "assets", hash);

  const events = yield* PubSub.sliding<ArtifactChange>(256);
  yield* Effect.addFinalizer(() => PubSub.shutdown(events));
  let sequence = 0;
  const publish = (change: Pick<ArtifactChange, "artifactIds" | "created">) =>
    Effect.suspend(() =>
      PubSub.publish(events, { ...change, kind: "changed" as const, sequence: ++sequence }),
    );
  const changes = Stream.unwrap(
    Effect.gen(function* () {
      // Subscribed before `sync`, so a write during the client's first read is not missed.
      const queue = yield* PubSub.subscribe(events);
      return Stream.concat(
        Stream.succeed<ArtifactChange>({ kind: "sync", sequence, artifactIds: [] }),
        Stream.fromSubscription(queue),
      );
    }),
  );

  const columns = sql`
    a.id, a.project_id AS "projectId", a.title, a.tags_json AS "tags", a.kind,
    a.current_version AS "currentVersion", a.created_by_json AS "createdBy",
    a.source_thread_id AS "sourceThreadId", a.source_run_id AS "sourceRunId",
    a.archived_at AS "archivedAt", a.created_at AS "createdAt", a.updated_at AS "updatedAt",
    json_object('author', v.author_json, 'summary', v.summary, 'createdAt', v.created_at)
      AS "lastChange",
    CASE WHEN g.link_id IS NULL THEN NULL ELSE json_object('id', g.link_id,
      'guestName', g.guest_name, 'expiresAt', g.expires_at, 'endedAt', g.ended_at,
      'changed', json(iif(g.patch_json IS NULL, 'false', 'true'))) END AS "guestLink"
  `;
  const source = sql`
    FROM artifacts a
    JOIN artifact_versions v ON v.artifact_id = a.id AND v.version = a.current_version
    LEFT JOIN artifact_guest_links g ON g.artifact_id = a.id
  `;

  const read = Effect.fnUntraced(function* (id: ArtifactId) {
    const [artifact] = yield* sql`SELECT ${columns} ${source} WHERE a.id = ${id}`.pipe(
      Effect.flatMap(decodeArtifacts),
    );
    return artifact ?? (yield* fail("There is no artifact with this id.", "artifact_not_found"));
  });
  const readVersion = Effect.fnUntraced(function* (id: ArtifactId, version: number) {
    const [found] = yield* sql`
      SELECT artifact_id AS "artifactId", version, author_json AS "author", summary,
        created_at AS "createdAt", content, data, state_json AS "state", assets_json AS "assets"
      FROM artifact_versions WHERE artifact_id = ${id} AND version = ${version}
    `.pipe(Effect.flatMap(decodeVersions));
    if (found !== undefined) return found;
    const { currentVersion } = yield* read(id);
    return yield* fail(
      `This artifact has no version ${version}. The latest is ${currentVersion}.`,
      "artifact_version_not_found",
    );
  });

  const decodeAsset = Effect.fnUntraced(function* ({ name, base64 }: ArtifactAssetInput) {
    const mediaType = artifactMediaType(name);
    if (mediaType === null)
      return yield* fail(
        `${name} can't be bundled. Its name must end in one of: ${ARTIFACT_ASSET_EXTENSIONS}.`,
      );
    const bytes = Buffer.from(base64, "base64");
    if (bytes.byteLength === 0) return yield* fail(`${name} is empty or not valid base64.`);
    if (bytes.byteLength > ARTIFACT_MAX_ASSET_BYTES)
      return yield* fail(`${name} is over ${ARTIFACT_MAX_ASSET_BYTES / 1024 / 1024} MB.`);
    return { name, mediaType, bytes };
  });
  const writeAsset = Effect.fnUntraced(function* (
    id: ArtifactId,
    { name, mediaType, bytes }: Effect.Success<ReturnType<typeof decodeAsset>>,
  ) {
    const hash = yield* digest.digestHex(Digest.sha256, bytes);
    const target = assetPath(id, hash);
    if (!(yield* fileSystem.exists(target))) {
      yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
      const partial = `${target}.${yield* random.uuidV4()}`;
      yield* fileSystem.writeFile(partial, bytes);
      yield* fileSystem.rename(partial, target);
    }
    return { name, mediaType, size: bytes.byteLength, hash } satisfies ArtifactAsset;
  });
  /** The version's files: the earlier ones, with files of the same name replaced. */
  const mergeAssets = Effect.fnUntraced(function* (
    id: ArtifactId,
    earlier: ReadonlyArray<ArtifactAsset>,
    added: ReadonlyArray<ArtifactAssetInput>,
  ) {
    // Checked before any file is written: nothing deletes the files of a refused write.
    const files = yield* Effect.forEach(added, decodeAsset);
    const sizes = new Map(earlier.map(({ name, size }) => [name, size]));
    for (const { name, bytes } of files) sizes.set(name, bytes.byteLength);
    if (sizes.size > ARTIFACT_MAX_ASSETS)
      return yield* fail(`An artifact holds at most ${ARTIFACT_MAX_ASSETS} files.`);
    if ([...sizes.values()].reduce((total, size) => total + size, 0) > ARTIFACT_MAX_ASSETS_BYTES)
      return yield* fail(
        `An artifact's files hold at most ${ARTIFACT_MAX_ASSETS_BYTES / 1024 / 1024} MB together.`,
      );
    const merged = new Map(earlier.map((asset) => [asset.name, asset]));
    for (const file of files) merged.set(file.name, yield* writeAsset(id, file));
    return [...merged.values()];
  });

  const insertVersion = Effect.fnUntraced(function* (version: ArtifactVersion) {
    yield* sql`INSERT INTO artifact_versions
      (artifact_id, version, content, data, state_json, assets_json, author_json, summary, created_at)
      VALUES (${version.artifactId}, ${version.version}, ${version.content}, ${version.data},
        ${version.state}, ${yield* encodeAssets(version.assets)},
        ${yield* encodeAuthor(version.author)}, ${version.summary}, ${version.createdAt})`;
  });

  /** Refuses a write made from an older version, with what it needs to try again. */
  const requireCurrent = Effect.fnUntraced(function* (id: ArtifactId, baseVersion: number) {
    const artifact = yield* read(id);
    const current = yield* readVersion(id, artifact.currentVersion);
    if (artifact.currentVersion !== baseVersion)
      return yield* new ArtifactConflict({
        artifactId: id,
        baseVersion,
        currentVersion: artifact.currentVersion,
        content: current.content,
        data: current.data,
      });
    return { artifact, current };
  });

  const endGuestLinks = Effect.fnUntraced(function* (id?: ArtifactId) {
    const which = id === undefined ? sql`1 = 1` : sql`artifact_id = ${id}`;
    const closed = yield* sql.withTransaction(
      Effect.gen(function* () {
        const empty = yield* sql<{ readonly id: ArtifactId }>`DELETE FROM artifact_guest_links
          WHERE ${which} AND patch_json IS NULL RETURNING artifact_id AS "id"`;
        const waiting = yield* sql<{ readonly id: ArtifactId }>`UPDATE artifact_guest_links
          SET ended_at = ${yield* now} WHERE ${which} AND ended_at IS NULL
          RETURNING artifact_id AS "id"`;
        return [...empty, ...waiting];
      }),
    );
    if (closed.length > 0) yield* publish({ artifactIds: closed.map((link) => link.id) });
  });

  return ArtifactService.of({
    directory,
    changes,
    announce: Effect.fn("ArtifactService.announce")(function* (id) {
      yield* publish({ artifactIds: [id] });
    }),
    endGuestLinks: Effect.fn("ArtifactService.endGuestLinks")(
      endGuestLinks,
      Effect.mapError(asError),
    ),
    guestInput: Effect.fn("ArtifactService.guestInput")(function* (id) {
      const [input] = yield* sql`
        SELECT link_id AS "linkId", guest_name AS "guestName", patch_json AS "patch", revision
        FROM artifact_guest_links WHERE artifact_id = ${id} AND patch_json IS NOT NULL
      `.pipe(Effect.flatMap(decodeGuestInputs));
      return input ?? null;
    }, Effect.mapError(asError)),
    list: Effect.fn("ArtifactService.list")(function* (input) {
      const query = input.query?.trim().toLowerCase() ?? "";
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      const conditions = [
        ...(input.projectId === undefined ? [] : [sql`a.project_id = ${input.projectId}`]),
        ...(input.sourceThreadId === undefined
          ? []
          : [sql`a.source_thread_id = ${input.sourceThreadId}`]),
        ...(input.includeArchived === true ? [] : [sql`a.archived_at IS NULL`]),
        ...(input.tags ?? []).map(
          (tag) =>
            sql`EXISTS (SELECT 1 FROM json_each(a.tags_json) WHERE lower(value) = ${tag.toLowerCase()})`,
        ),
        ...(query === ""
          ? []
          : [
              sql`(lower(a.title) LIKE ${pattern} ESCAPE '\\' OR EXISTS (
                SELECT 1 FROM json_each(a.tags_json) WHERE lower(value) LIKE ${pattern} ESCAPE '\\'))`,
            ]),
      ];
      return yield* sql`
        SELECT ${columns} ${source}
        ${conditions.length === 0 ? sql`` : sql`WHERE ${sql.and(conditions)}`}
        ORDER BY a.updated_at DESC, a.id
        LIMIT ${input.limit ?? ARTIFACT_LIST_LIMIT}
      `.pipe(Effect.flatMap(decodeArtifacts));
    }, Effect.mapError(asError)),
    get: Effect.fn("ArtifactService.get")(function* (id) {
      return yield* read(id);
    }, Effect.mapError(asError)),
    version: Effect.fn("ArtifactService.version")(function* (id, version) {
      return yield* readVersion(id, version);
    }, Effect.mapError(asError)),
    versions: Effect.fn("ArtifactService.versions")(function* (id) {
      yield* read(id);
      return yield* sql`
        SELECT artifact_id AS "artifactId", version, author_json AS "author", summary,
          created_at AS "createdAt"
        FROM artifact_versions WHERE artifact_id = ${id} ORDER BY version DESC
      `.pipe(Effect.flatMap(decodeVersionInfos));
    }, Effect.mapError(asError)),
    create: Effect.fn("ArtifactService.create")(function* (input, origin) {
      const id = ArtifactId.make(yield* random.uuidV4());
      const assets = yield* mergeAssets(id, [], input.assets ?? []);
      const createdAt = yield* now;
      yield* sql.withTransaction(
        Effect.gen(function* () {
          yield* sql`INSERT INTO artifacts
            (id, project_id, title, tags_json, kind, current_version, created_by_json,
              source_thread_id, source_run_id, archived_at, created_at, updated_at)
            VALUES (${id}, ${input.projectId}, ${input.title},
              ${yield* encodeTags([...new Set(input.tags ?? [])])}, ${input.kind}, 1,
              ${yield* encodeAuthor(origin.author)}, ${origin.threadId}, ${origin.runId}, NULL,
              ${createdAt}, ${createdAt})`;
          yield* insertVersion({
            artifactId: id,
            version: 1,
            content: input.content,
            data: input.data || null,
            state: null,
            assets,
            author: origin.author,
            summary: input.summary ?? "",
            createdAt,
          });
        }),
      );
      yield* publish({
        artifactIds: [id],
        created: { artifactId: id, threadId: origin.threadId, title: input.title },
      });
      yield* recordFirstUse("app.first_artifact_created", {
        via: origin.author.kind === "user" ? "app" : "agent",
      });
      return yield* read(id);
    }, Effect.mapError(asError)),
    update: Effect.fn("ArtifactService.update")(function* (input, origin) {
      const { id } = input;
      // Refused before any file is written; the transaction below checks again.
      const before = yield* requireCurrent(id, input.baseVersion);
      const state = input.state === undefined ? undefined : yield* encodeState(input.state);
      if ((state?.length ?? 0) > ARTIFACT_MAX_STATE_LENGTH)
        return yield* fail("The page's state is too large to save.");
      const assets = yield* mergeAssets(id, before.current.assets, input.assets ?? []);
      const changesPage =
        input.content !== undefined ||
        input.data !== undefined ||
        input.state !== undefined ||
        input.assets !== undefined;
      if (!changesPage && input.title === undefined && input.tags === undefined)
        return yield* fail("Nothing to change: pass content, data, state, assets, title or tags.");
      const createdAt = yield* now;
      yield* sql.withTransaction(
        Effect.gen(function* () {
          const { artifact, current } = yield* requireCurrent(id, input.baseVersion);
          const version = artifact.currentVersion + (changesPage ? 1 : 0);
          if (changesPage) {
            yield* insertVersion({
              artifactId: id,
              version,
              content: input.content ?? current.content,
              data: input.data === undefined ? current.data : input.data || null,
              state: state ?? current.state,
              assets,
              author: origin.author,
              summary: input.summary ?? "",
              createdAt,
            });
          }
          yield* sql`UPDATE artifacts SET
            title = ${input.title ?? artifact.title},
            tags_json = ${yield* encodeTags([...new Set(input.tags ?? artifact.tags)])},
            current_version = ${version},
            updated_at = ${createdAt}
            WHERE id = ${id}`;
        }),
      );
      yield* publish({ artifactIds: [id] });
      return yield* read(id);
    }, Effect.mapError(asWriteError)),
    restore: Effect.fn("ArtifactService.restore")(function* (input, origin) {
      const createdAt = yield* now;
      yield* sql.withTransaction(
        Effect.gen(function* () {
          const { artifact } = yield* requireCurrent(input.id, input.baseVersion);
          const older = yield* readVersion(input.id, input.version);
          const version = artifact.currentVersion + 1;
          yield* insertVersion({
            ...older,
            version,
            author: origin.author,
            summary: `Restored v${older.version}`,
            createdAt,
          });
          yield* sql`UPDATE artifacts SET current_version = ${version}, updated_at = ${createdAt}
            WHERE id = ${input.id}`;
        }),
      );
      yield* publish({ artifactIds: [input.id] });
      return yield* read(input.id);
    }, Effect.mapError(asWriteError)),
    // Other open copies of the page keep what they show, so a saved state is not announced.
    updateState: Effect.fn("ArtifactService.updateState")(function* (input) {
      yield* sql.withTransaction(
        Effect.gen(function* () {
          const versions = new Set([input.version]);
          if (input.latest === true) versions.add((yield* read(input.id)).currentVersion);
          for (const version of versions) {
            const { state } = yield* readVersion(input.id, version);
            const next = yield* encodeState({
              ...(state === null ? {} : yield* decodeState(state)),
              ...input.patch,
            });
            if (next.length > ARTIFACT_MAX_STATE_LENGTH)
              return yield* fail("The page's state is too large to save.");
            yield* sql`UPDATE artifact_versions SET state_json = ${next}
              WHERE artifact_id = ${input.id} AND version = ${version}`;
          }
        }),
      );
    }, Effect.mapError(asError)),
    setArchived: Effect.fn("ArtifactService.setArchived")(function* (id, archived) {
      const { archivedAt } = yield* read(id);
      if ((archivedAt !== null) !== archived) {
        yield* sql`UPDATE artifacts SET archived_at = ${archived ? yield* now : null}
          WHERE id = ${id}`;
        if (archived) yield* endGuestLinks(id);
        yield* publish({ artifactIds: [id] });
      }
      return yield* read(id);
    }, Effect.mapError(asError)),
    asset: Effect.fn("ArtifactService.asset")(function* (id, version, name) {
      const asset = (yield* readVersion(id, version)).assets.find((entry) => entry.name === name);
      if (asset === undefined) return yield* fail(`This version has no file named ${name}.`);
      const bytes = yield* fileSystem.readFile(assetPath(id, asset.hash));
      return { mediaType: asset.mediaType, base64: Buffer.from(bytes).toString("base64") };
    }, Effect.mapError(asError)),
  });
});

export const layer = Layer.effect(ArtifactService, make);
