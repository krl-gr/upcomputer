import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import { CommandId, EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { OrchestrationDispatchCommandError } from "@t3tools/contracts/orchestrationDispatch";
import {
  OrchestrationV2DispatchCommandError,
  OrchestrationV2ThreadLaunchError,
} from "@t3tools/contracts/orchestrationV2";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ComposerSendFailureReason, type ServerProvider } from "@t3tools/contracts/server";
import * as Cause from "effect/Cause";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as RpcClientError from "effect/rpc/RpcClientError";
import { describe, expect, it } from "vite-plus/test";

import {
  blockedProviderReason,
  createComposerAnalytics,
  isTypedInput,
  noAgentReason,
  sendErrorReason,
} from "./composerAnalytics";

const HOME = EnvironmentId.make("home");
const LAPTOP = EnvironmentId.make("laptop");
// What a person wrote and what an error can quote back.
const PRIVATE = "Fix login for Jane in C:\\work\\acme with acme-model";

const provider = (fields: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make("codex"),
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-01-01T00:00:00.000Z",
  models: [],
  slashCommands: [],
  skills: [],
  ...fields,
});

describe("sendErrorReason", () => {
  it("tells a lost connection, a refusal and a missing permission apart by the error's type", () => {
    const commandId = CommandId.make("command-1");
    const reasons = [
      new EnvironmentRpcUnavailableError({ environmentId: HOME, message: PRIVATE }),
      // What a send gets when a live connection does not answer it in time.
      new EnvironmentRpcUnavailableError({
        environmentId: HOME,
        message: PRIVATE,
        outcomeUnknown: true,
      }),
      new EnvironmentAuthorizationError({
        message: PRIVATE,
        requiredScope: "orchestration:operate",
      }),
      new OrchestrationV2DispatchCommandError({
        commandId,
        commandType: "message.dispatch",
        message: PRIVATE,
      }),
      new OrchestrationV2ThreadLaunchError({
        commandId,
        projectId: ProjectId.make("project-1"),
        message: PRIVATE,
      }),
      new OrchestrationDispatchCommandError({ message: PRIVATE }),
      new Error(PRIVATE),
    ].map((error) => sendErrorReason(Cause.fail(error)));
    expect(reasons).toEqual([
      "not_connected",
      "unconfirmed",
      "not_allowed",
      "rejected",
      "rejected",
      "rejected",
      "other",
    ]);
  });

  it("counts a reply lost with the socket as not connected", () => {
    expect(sendErrorReason(Cause.interrupt())).toBe("not_connected");
    const dropped = new RpcClientError.RpcClientError({
      reason: new RpcClientError.RpcClientDefect({ message: PRIVATE, cause: PRIVATE }),
    });
    expect(sendErrorReason(Cause.fail(dropped))).toBe("not_connected");
  });
});

describe("noAgentReason", () => {
  const input = { catalogPending: false, firstRunAgent: null, providers: [] };

  it("is starting while anything that could answer is still being checked or installed", () => {
    expect(noAgentReason({ ...input, catalogPending: true })).toBe("agent_starting");
    expect(
      noAgentReason({ ...input, firstRunAgent: { kind: "preparing", progress: 0.5, slow: false } }),
    ).toBe("agent_starting");
    expect(
      noAgentReason({
        ...input,
        providers: [provider({ installed: false }), provider({ statusPending: true })],
      }),
    ).toBe("agent_starting");
  });

  it("is signed out only when an installed agent waits for a sign-in", () => {
    const signedOut = provider({ auth: { status: "unauthenticated" }, status: "error" });
    expect(
      noAgentReason({ ...input, providers: [provider({ installed: false }), signedOut] }),
    ).toBe("signed_out");
    expect(noAgentReason({ ...input, providers: [{ ...signedOut, enabled: false }] })).toBe(
      "no_agent",
    );
    const failed = { kind: "failed", message: PRIVATE } as const;
    expect(noAgentReason({ ...input, firstRunAgent: { ...failed, reason: "auth" } })).toBe(
      "signed_out",
    );
    expect(noAgentReason({ ...input, firstRunAgent: { ...failed, reason: "install" } })).toBe(
      "no_agent",
    );
  });

  it("is no agent when none is installed or the installed one is broken", () => {
    expect(noAgentReason(input)).toBe("no_agent");
    expect(noAgentReason({ ...input, providers: [provider({ status: "error" })] })).toBe(
      "no_agent",
    );
  });
});

it("a selected agent blocks sending for its install, its sign-in, then its model", () => {
  expect(blockedProviderReason(provider({ installed: false }))).toBe("no_agent");
  expect(blockedProviderReason(provider({ auth: { status: "unauthenticated" } }))).toBe(
    "signed_out",
  );
  expect(blockedProviderReason(provider())).toBe("no_model");
});

it("only key presses and IME text are typing", () => {
  const typed = ["insertText", "insertCompositionText"];
  const others = ["insertFromPaste", "insertFromDrop", "insertReplacementText", "historyUndo", ""];
  expect([...typed, ...others].filter((inputType) => isTypedInput({ inputType }))).toEqual(typed);
  expect(isTypedInput({})).toBe(false);
});

describe("createComposerAnalytics", () => {
  function setup() {
    const sent: Array<readonly [EnvironmentId, unknown]> = [];
    const clock = { now: 0 };
    const analytics = createComposerAnalytics(() => clock.now);
    let unavailable = false;
    const connect = (...ids: EnvironmentId[]) =>
      analytics.connect(ids, async (environmentId, event) => {
        if (unavailable) {
          return AsyncResult.failure(
            Cause.fail(new EnvironmentRpcUnavailableError({ environmentId, message: PRIVATE })),
          );
        }
        sent.push([environmentId, event]);
        return AsyncResult.success({});
      });
    return {
      analytics,
      clock,
      connect,
      sent,
      setUnavailable: (value: boolean) => {
        unavailable = value;
      },
    };
  }

  it("reports typing once per environment for as long as the app is open", () => {
    const { analytics, connect, sent } = setup();
    connect(HOME, LAPTOP);
    analytics.typed(HOME);
    analytics.typed(HOME);
    analytics.typed(LAPTOP);
    connect(HOME, LAPTOP);
    analytics.typed(HOME);
    expect(sent).toEqual([
      [HOME, { event: "app.first_message_typed", ageMs: 0 }],
      [LAPTOP, { event: "app.first_message_typed", ageMs: 0 }],
    ]);
  });

  it("sends every reason with nothing but the reason and its age", () => {
    const { analytics, connect, sent } = setup();
    connect(HOME);
    for (const reason of ComposerSendFailureReason.literals) analytics.sendFailed(HOME, reason);
    expect(sent).toEqual(
      ComposerSendFailureReason.literals.map((reason) => [
        HOME,
        { event: "composer.send_failed", reason, ageMs: 0 },
      ]),
    );
  });

  it("counts a held Enter once and a later press again", () => {
    const { analytics, clock, connect, sent } = setup();
    connect(HOME);
    for (let press = 0; press < 5; press += 1) {
      analytics.sendFailed(HOME, "no_agent");
      clock.now += 400;
    }
    expect(sent).toHaveLength(1);
    clock.now += 1_000;
    analytics.sendFailed(HOME, "no_agent");
    expect(sent).toHaveLength(2);
  });

  it("holds what happens without a connection for that environment, once, with its age", async () => {
    const { analytics, clock, connect, sent, setUnavailable } = setup();
    analytics.typed(HOME);
    clock.now = 1_000;
    connect(LAPTOP);
    analytics.sendFailed(HOME, "not_connected");
    expect(sent).toEqual([]);

    // The connection drops again before the held events go out.
    setUnavailable(true);
    connect(HOME, LAPTOP);
    await Promise.resolve();
    expect(sent).toEqual([]);

    clock.now = 60_000;
    setUnavailable(false);
    connect(HOME, LAPTOP);
    connect(HOME, LAPTOP);
    expect(sent).toEqual([
      [HOME, { event: "app.first_message_typed", ageMs: 60_000 }],
      [HOME, { event: "composer.send_failed", reason: "not_connected", ageMs: 59_000 }],
    ]);
  });
});
