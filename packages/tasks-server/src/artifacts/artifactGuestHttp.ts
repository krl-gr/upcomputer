import { GUEST_SHARE_TTL_MS, GuestRedeemRequest } from "@t3tools/contracts/guestShare";
import {
  ARTIFACT_GUEST_PARAM,
  ARTIFACT_GUEST_ROUTE_PREFIX,
  artifactGuestCookieName,
  ArtifactGuestEvent,
  ArtifactGuestSave,
} from "@t3tools/tasks-contracts/artifactGuestPage";
import { ARTIFACT_GUEST_MAX_STATE_LENGTH } from "@t3tools/tasks-contracts/v1";
import * as ByteSize from "effect/ByteSize";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as HttpIncomingMessage from "effect/http/HttpIncomingMessage";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as Schema from "effect/Schema";

import {
  defineHttpRouteContribution,
  eventStreamResponse,
} from "../../../../apps/server/src/extensionApi.ts";
import { ArtifactGuestError, ArtifactGuestLinks } from "./ArtifactGuestLinks.ts";

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const REDEEM_MAX_BODY_BYTES = 4 * 1024;
// The limit counts characters, and one takes up to three bytes.
const SAVE_MAX_BODY_BYTES = 3 * ARTIFACT_GUEST_MAX_STATE_LENGTH + 1024;

const STATUS = {
  invalid: 403,
  inactive: 403,
  used: 409,
  unreachable: 409,
  stale_page: 409,
  too_large: 413,
  too_often: 429,
  failed: 500,
} as const satisfies Record<ArtifactGuestError["reason"], number>;

const decodeRedeem = Schema.decodeUnknownEffect(GuestRedeemRequest);
const decodeSave = Schema.decodeUnknownEffect(ArtifactGuestSave);
const encodeEvent = Schema.encodeEffect(Schema.fromJsonString(ArtifactGuestEvent));

const done = HttpServerResponse.empty({ status: 204, headers: HEADERS });
const badRequest = HttpServerResponse.jsonUnsafe(
  { reason: "bad_request", message: "The request was not valid." },
  { status: 400, headers: HEADERS },
);
const refused = (error: ArtifactGuestError) =>
  HttpServerResponse.jsonUnsafe(
    { reason: error.reason, message: error.message },
    { status: STATUS[error.reason], headers: HEADERS },
  );

/** The body, or null when it is not JSON. */
const readJson = Effect.fnUntraced(function* (maxBytes: number) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  if (Number(request.headers["content-length"] ?? "0") > maxBytes)
    return yield* new ArtifactGuestError({ reason: "too_large" });
  return yield* request.json.pipe(
    Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(maxBytes)),
    Effect.orElseSucceed(() => null),
  );
});

/** The query and the session of the link it names. */
const guest = Effect.map(HttpServerRequest.HttpServerRequest, (request) => {
  const params = new URLSearchParams(request.url.split("?", 2)[1] ?? "");
  const linkId = params.get(ARTIFACT_GUEST_PARAM);
  return {
    params,
    session: linkId === null ? "" : (request.cookies[artifactGuestCookieName(linkId)] ?? ""),
  };
});

const route = <R>(
  method: "GET" | "POST",
  name: string,
  handler: Effect.Effect<HttpServerResponse.HttpServerResponse, ArtifactGuestError, R>,
) => {
  const answer: Effect.Effect<HttpServerResponse.HttpServerResponse, never, R> = handler.pipe(
    Effect.catchTags({ ArtifactGuestError: (error) => Effect.succeed(refused(error)) }),
  );
  return defineHttpRouteContribution({
    id: `artifact-guest-${name}`,
    ownerId: "upcomputer.tasks",
    version: 1,
    method,
    path: `${ARTIFACT_GUEST_ROUTE_PREFIX}/${name}`,
    handler: answer,
  });
};

/**
 * Everything a guest's browser can call. No route takes an artifact id or a version to show: the
 * link's own row says which page it is, and `state` writes to that row alone.
 */
export const ARTIFACT_GUEST_HTTP_ROUTES = [
  route(
    "POST",
    "redeem",
    Effect.gen(function* () {
      const request = yield* readJson(REDEEM_MAX_BODY_BYTES).pipe(
        Effect.flatMap(decodeRedeem),
        Effect.catchTags({ SchemaError: () => Effect.succeed(null) }),
      );
      if (request === null) return badRequest;
      const links = yield* ArtifactGuestLinks;
      const { linkId, token } = yield* links.redeem(request);
      return yield* HttpServerResponse.setCookie(done, artifactGuestCookieName(linkId), token, {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: ARTIFACT_GUEST_ROUTE_PREFIX,
        maxAge: Duration.millis(GUEST_SHARE_TTL_MS),
      }).pipe(Effect.mapError((cause) => new ArtifactGuestError({ reason: "failed", cause })));
    }),
  ),
  // Lets a returning guest skip the name form.
  route(
    "GET",
    "session",
    Effect.gen(function* () {
      const links = yield* ArtifactGuestLinks;
      yield* links.check((yield* guest).session);
      return done;
    }),
  ),
  route(
    "GET",
    "stream",
    Effect.gen(function* () {
      const links = yield* ArtifactGuestLinks;
      return eventStreamResponse(yield* links.stream((yield* guest).session), encodeEvent);
    }),
  ),
  // The page is JSON, never a document of this origin: the guest page puts it in its locked frame.
  route(
    "GET",
    "page",
    Effect.gen(function* () {
      const links = yield* ArtifactGuestLinks;
      return HttpServerResponse.jsonUnsafe(yield* links.page((yield* guest).session), {
        headers: HEADERS,
      });
    }),
  ),
  route(
    "GET",
    "asset",
    Effect.gen(function* () {
      const { params, session } = yield* guest;
      const links = yield* ArtifactGuestLinks;
      const file = yield* links.asset(
        session,
        Number(params.get("version")),
        params.get("name") ?? "",
      );
      return HttpServerResponse.jsonUnsafe(file, { headers: HEADERS });
    }),
  ),
  route(
    "POST",
    "state",
    Effect.gen(function* () {
      const links = yield* ArtifactGuestLinks;
      const body = readJson(SAVE_MAX_BODY_BYTES).pipe(
        Effect.flatMap(decodeSave),
        Effect.catchTags({
          SchemaError: (cause) => Effect.fail(new ArtifactGuestError({ reason: "invalid", cause })),
        }),
      );
      yield* links.save((yield* guest).session, body);
      return done;
    }),
  ),
];
