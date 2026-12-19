import { describe, expect, it } from "@effect/vitest";
import { markedTextEnglish } from "@t3tools/client-runtime/errors";
import { relayProtectedErrorText } from "@t3tools/client-runtime/relay";
import { RelayEnvironmentLinkUnavailableError } from "@t3tools/contracts/relay";
import { RELAY_HEALTH_RESPONSE_TYP } from "@t3tools/shared/relayJwt";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as RelaySchema from "../src/persistence/schema.ts";
import * as Crypto from "../testkit/story/Crypto.ts";
import * as Story from "../testkit/story/Story.ts";

const START = "2026-08-25T12:00:00.000Z";
const PROVIDER_SECRET = "private-provider-token";

const decodeLinkUnavailable = Schema.decodeUnknownSync(RelayEnvironmentLinkUnavailableError);

/** The host answers health checks with a valid signature over a `checkedAt` far in the past. */
const answerHealthCheckedAt = (host: Story.HostRef, checkedAt: string) =>
  Story.do(`${host.id} answers health checked at ${checkedAt}`, (state) => {
    const linked = state.getLinkedHost(host);
    const identity = state.ensureHost(host);
    state.ctx.http.hostResponders.set(linked.hostname, (recorded) =>
      Effect.gen(function* () {
        const requestProof = (JSON.parse(recorded.bodyText) as { readonly proof: string }).proof;
        const { nonce } = Crypto.decodeBase64UrlJson(requestProof.split(".")[1]!) as {
          readonly nonce: string;
        };
        const now = yield* state.nowSeconds;
        const descriptor = {
          environmentId: host.id,
          label: "Story Host",
          platform: { os: "linux", arch: "x64" },
          serverVersion: "0.0.0-story",
          capabilities: { repositoryIdentity: true },
        };
        const proof = yield* identity.signJwt(
          {
            iss: `t3-env:${host.id}`,
            sub: host.id,
            aud: Crypto.TEST_RELAY_ISSUER,
            jti: Crypto.randomJti(),
            iat: now,
            exp: now + 60,
            environmentId: host.id,
            requestNonce: nonce,
            status: "online",
            descriptor,
            checkedAt,
          },
          { typ: RELAY_HEALTH_RESPONSE_TYP },
        );
        return Response.json({
          environmentId: host.id,
          status: "online",
          descriptor,
          checkedAt,
          proof,
        });
      }),
    );
  });

/** Completes the pending link with a proof signed on a clock `skewSeconds` off the relay's. */
const completeLinkSignedWithSkew = (
  user: Story.UserRef,
  host: Story.HostRef,
  skewSeconds: number,
) =>
  Story.do(`${host.id} signs its link proof ${skewSeconds}s off`, (state) =>
    Effect.gen(function* () {
      const proof = yield* Crypto.signLinkProof({
        host: state.ensureHost(host),
        challenge: state.lastChallenge!,
        nowSeconds: (yield* state.nowSeconds) + skewSeconds,
        managedTunnelsEnabled: false,
      });
      yield* state.http("POST", "/v1/client/environment-links", {
        headers: {
          authorization: `Bearer ${state.ensureUser(user).sessionToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          proof,
          notificationsEnabled: true,
          liveActivitiesEnabled: true,
          managedTunnelsEnabled: false,
        }),
      });
    }),
  );

describe("Up.computer: relay proof failures the apps explain to users", () => {
  const story = Story.make({ name: "upcomputer-proof-failures", startTime: START });

  it.effect("names a stale key when health and mint answers are signed by another key", () => {
    const alice = Story.User.ref("user_stale_key");
    const box = Story.Host.ref("env-stale-key");
    const dpop = Story.Dpop.ref("stale-key-mobile");
    const endpointInvalid = (proofFailure: string) => ({
      code: "environment_endpoint_unavailable",
      reason: "endpoint_response_invalid",
      proofFailure,
    });
    return story(
      Story.User.link(alice, box),
      Story.Host.respondWith(box, { signWithHost: Story.Host.impostorOf(box) }),
      Story.User.checkStatus(alice, box, { dpop }),
      Story.status(502, endpointInvalid("key_mismatch")),
      Story.User.connect(alice, box, { dpop }),
      Story.status(502, endpointInvalid("key_mismatch")),
    );
  });

  it.effect("names clock skew for a signed health answer with a stale checkedAt", () => {
    const alice = Story.User.ref("user_clock_skew");
    const box = Story.Host.ref("env-clock-skew");
    const dpop = Story.Dpop.ref("clock-skew-mobile");
    return story(
      Story.User.link(alice, box),
      answerHealthCheckedAt(box, "2026-05-24T00:00:00.000Z"),
      Story.User.checkStatus(alice, box, { dpop }),
      Story.status(502, {
        code: "environment_endpoint_unavailable",
        reason: "endpoint_response_invalid",
        proofFailure: "clock_skew",
      }),
    );
  });

  it.effect(
    "calls an answer invalid, without a proof failure, when the linked key is malformed",
    () => {
      const alice = Story.User.ref("user_bad_key");
      const box = Story.Host.ref("env-bad-key");
      const dpop = Story.Dpop.ref("bad-key-mobile");
      return story(
        Story.User.link(alice, box),
        Story.do("corrupt the linked public key", ({ ctx }) =>
          Effect.promise(() =>
            ctx.db
              .update(RelaySchema.relayEnvironmentLinks)
              .set({ environmentPublicKey: "not a pem public key" })
              .where(
                and(
                  eq(RelaySchema.relayEnvironmentLinks.userId, alice.userId),
                  eq(RelaySchema.relayEnvironmentLinks.environmentId, box.id),
                ),
              ),
          ),
        ),
        Story.User.checkStatus(alice, box, { dpop }),
        Story.status(502, { reason: "endpoint_response_invalid" }),
        Story.response("no proof failure is named", (res) => {
          expect(res.body).not.toHaveProperty("proofFailure");
        }),
      );
    },
  );

  it.effect("rejects link proofs signed on a clock 10 minutes behind or ahead", () => {
    const alice = Story.User.ref("user_link_skew");
    const behind = Story.Host.ref("env-link-behind");
    const ahead = Story.Host.ref("env-link-ahead");
    return story(
      Story.User.startLink(alice, { managedTunnelsEnabled: false }),
      Story.ok(),
      completeLinkSignedWithSkew(alice, behind, -600),
      Story.status(401, { code: "environment_link_proof_expired" }),
      Story.User.startLink(alice, { managedTunnelsEnabled: false }),
      Story.ok(),
      completeLinkSignedWithSkew(alice, ahead, 600),
      Story.status(400, { code: "environment_link_proof_invalid" }),
    );
  });

  it.effect("returns the failed provisioning stage without the provider's secrets", () => {
    const alice = Story.User.ref("user_provisioning");
    const box = Story.Host.ref("env-provisioning");
    return story(
      Story.Cloudflare.failTunnelOp("tunnel.create", { cause: new Error(PROVIDER_SECRET) }),
      Story.User.startLink(alice),
      Story.ok(),
      Story.User.completeLink(alice, box),
      Story.status(503),
      Story.response("only the stage and trace id reach the client", (res) => {
        expect(res.body).toEqual({
          _tag: "RelayEnvironmentLinkUnavailableError",
          code: "environment_link_unavailable",
          reason: "managed_endpoint_provisioning_failed",
          provisioningStage: "ensure-tunnel",
          traceId: expect.any(String),
        });
        expect(JSON.stringify(res.body)).not.toContain(PROVIDER_SECRET);
        expect(markedTextEnglish(relayProtectedErrorText(decodeLinkUnavailable(res.body)))).toBe(
          "UpComputer Connect couldn't set up access for this computer right now (failed at ensure-tunnel). Try again in a few minutes.",
        );
      }),
    );
  });

  it.effect("names a key mismatch when tunnel recovery is signed by another key", () => {
    const alice = Story.User.ref("user_recovery_key");
    const box = Story.Host.ref("env-recovery-key");
    return story(
      Story.User.link(alice, box),
      Story.Host.registerRecovery(Story.Host.impostorOf(box)),
      Story.status(401, { code: "environment_key_mismatch" }),
    );
  });
});
