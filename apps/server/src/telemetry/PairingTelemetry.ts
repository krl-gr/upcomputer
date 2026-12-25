import type {
  AuthClientMetadataDeviceType,
  AuthCreatePairingCredentialInput,
} from "@t3tools/contracts/auth";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Cause from "effect/Cause";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as SqlClient from "effect/sql/SqlClient";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import { isPairingCode, normalizePairingCode } from "../auth/PairingGrantStore.ts";
import { deriveAuthClientMetadata } from "../auth/utils.ts";
import * as AnalyticsService from "./AnalyticsService.ts";

export type PairingFailureReason =
  | "unknown_code"
  | "already_used"
  | "expired"
  | "revoked"
  | "not_allowed"
  | "clock"
  | "device_key"
  | "server_error"
  | "other";

interface PairingLinkState {
  readonly subject: string;
  readonly boundToKey: number;
  readonly consumedAt: string | null;
  readonly revokedAt: string | null;
  readonly expiresAt: string;
}

// A client retrying a dead code in a loop must not fill the project.
const MAX_EVENTS = 100;

function failureReason(
  link: PairingLinkState | undefined,
  error: unknown,
  now: string,
): PairingFailureReason {
  const { dpopFailureReason } = Object(error) as { readonly dpopFailureReason?: unknown };
  if (dpopFailureReason === "time_window") return "clock";
  if (dpopFailureReason !== undefined) return "device_key";
  if (link === undefined) return "unknown_code";
  if (link.consumedAt !== null) return "already_used";
  if (link.revokedAt !== null) return "revoked";
  if (link.expiresAt <= now) return "expired";
  if (EnvironmentAuth.isServerAuthInvalidRequestError(error)) return "not_allowed";
  return EnvironmentAuth.isServerAuthInternalError(error) ? "server_error" : "other";
}

/**
 * Reports pairing another device with a code from Settings or `up pair`: that a code was shown,
 * and how each use of one ended. The code itself, its name and the device's name are never sent.
 */
export const make = Effect.gen(function* () {
  const analytics = Option.getOrUndefined(
    yield* Effect.serviceOption(AnalyticsService.AnalyticsService),
  );
  const sql = Option.getOrUndefined(yield* Effect.serviceOption(SqlClient.SqlClient));
  let events = 0;
  const record = (event: string, properties?: Readonly<Record<string, string>>) =>
    analytics === undefined || events++ >= MAX_EVENTS
      ? Effect.void
      : Effect.asVoid(analytics.record(event, properties));

  const readLink = (code: string) =>
    sql === undefined
      ? Effect.succeedNone
      : sql<PairingLinkState>`
          SELECT subject, proof_key_thumbprint IS NOT NULL AS "boundToKey",
            consumed_at AS "consumedAt", revoked_at AS "revokedAt", expires_at AS "expiresAt"
          FROM auth_pairing_links WHERE credential = ${code}
        `.pipe(
          Effect.map((rows) => Option.some(rows[0])),
          Effect.catchCause(() => Effect.succeedNone),
        );

  return {
    codeShown: (input: AuthCreatePairingCredentialInput) =>
      input.access !== undefined || input.bindToSessionKey === true
        ? Effect.void
        : record("pairing.code_shown"),

    /** Reports how `exchange` ended when `credential` is a pairing code for another device. */
    finished: <A, E, R>(
      exchange: Effect.Effect<A, E, R>,
      credential: string,
      presentedDevice?: AuthClientMetadataDeviceType,
    ): Effect.Effect<A, E, R | HttpServerRequest.HttpServerRequest> =>
      analytics === undefined || !isPairingCode(credential)
        ? exchange
        : Effect.gen(function* () {
            const link = yield* readLink(normalizePairingCode(credential));
            const exit = yield* Effect.exit(exchange);
            // UpComputer Connect, this computer's own browser and linked servers use codes too.
            const forDevice = Option.exists(
              link,
              (row) =>
                row === undefined || (row.subject === "one-time-token" && row.boundToKey === 0),
            );
            if (forDevice && !Exit.hasInterrupts(exit)) {
              const request = yield* HttpServerRequest.HttpServerRequest;
              const device = presentedDevice ?? deriveAuthClientMetadata({ request }).deviceType;
              const now = DateTime.formatIso(yield* DateTime.now);
              yield* record("pairing.finished", {
                device,
                ...(Exit.isSuccess(exit)
                  ? { outcome: "paired" }
                  : {
                      outcome: "failed",
                      reason: failureReason(
                        Option.getOrUndefined(link),
                        Cause.squash(exit.cause),
                        now,
                      ),
                    }),
              });
            }
            return yield* exit;
          }),
  };
});
