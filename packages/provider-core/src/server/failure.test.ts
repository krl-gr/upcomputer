import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  NodeId,
  ProviderSessionId,
  ProviderThreadId,
  ProviderTurnId,
  RunId,
  ThreadId,
} from "@t3tools/contracts/baseSchemas";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { ProviderSetupError } from "@t3tools/contracts/providerSetup";
import * as Cause from "effect/Cause";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  knownProviderFailureMessage,
  makeProviderFailure,
  makeProviderFailureTurnItem,
  providerFailureTitle,
  MAX_PROVIDER_FAILURE_MESSAGE_LENGTH,
  ContextHandoffBudgetError,
  ContextHandoffBackgroundWorkError,
} from "./failure.ts";
import * as IdAllocator from "./IdAllocator.ts";
import * as ProviderAdapter from "@t3tools/provider-core/server/ProviderAdapter";

it("redacts credentials and URL secrets from provider failures", () => {
  const failure = makeProviderFailure({
    message:
      'request failed: Authorization: Bearer bearer-secret https://user:pass@example.test/path?access_token=url-secret#fragment {"token":"json-secret"} api_key=key-secret sk-abcdefghijklmnop',
    code: "provider_rejected",
    class: "provider_error",
  });

  assert.equal(failure.class, "provider_error");
  assert.equal(failure.code, "provider_rejected");
  assert.include(failure.message, "[REDACTED]");
  assert.include(failure.message, "https://example.test/path");
  assert.notInclude(failure.message, "bearer-secret");
  assert.notInclude(failure.message, "user:pass");
  assert.notInclude(failure.message, "url-secret");
  assert.notInclude(failure.message, "json-secret");
  assert.notInclude(failure.message, "key-secret");
  assert.notInclude(failure.message, "sk-abcdefghijklmnop");
});

it("redacts credentials whose key names end in a credential word", () => {
  const failure = makeProviderFailure({
    code: '{"refresh_token":"code value"}',
    message:
      'oauth refresh failed: client_secret=client-value refresh_token=refresh-value {"client_secret":"json-value"} clientSecret: camel-value X-Auth-Token: header-value max_tokens=4096',
  });

  assert.equal(failure.code, '{"refresh_token":"[REDACTED]"}');
  assert.equal(
    failure.message,
    'oauth refresh failed: client_secret=[REDACTED] refresh_token=[REDACTED] {"client_secret":"[REDACTED]"} clientSecret: [REDACTED] X-Auth-Token: [REDACTED] max_tokens=4096',
  );
});

it("reports an oversized provider request as not retryable instead of the gateway's error page", () => {
  for (const message of [
    "413 <html>\n<head><title>413 Request Entity Too Large</title></head>\n<body>\n<center><h1>413 Request Entity Too Large</h1></center>\n<hr><center>nginx</center>\n</body>\n</html>",
    "unexpected status 413 Payload Too Large: request body exceeds the limit",
    'API Error: 413 {"type":"error","error":{"type":"request_too_large"}}',
  ]) {
    const failure = makeProviderFailure({ message, class: "provider_error", retryable: true });

    assert.equal(failure.class, "provider_error");
    assert.equal(failure.retryable, false);
    assert.equal(
      failure.message,
      "This thread's request is too large for the agent (HTTP 413), so sending it again fails the same way. Start a fresh session with /clear, or continue in a new thread.",
    );
  }
  for (const message of [
    "Request too large for gpt-4o on tokens per min (TPM): Limit 30000, Requested 41300.",
    "Rate limited after 413 requests.",
    "Tool result content too large to return.",
  ]) {
    const failure = makeProviderFailure({ message, retryable: true });
    assert.equal(failure.message, message);
    assert.equal(failure.retryable, true);
  }
});

const UNEXPLAINED =
  "The agent stopped with an error it didn't explain. Send the message again; if it repeats, check the agent in Settings.";

it("keeps arbitrary cause messages out of the main message and in the detail", () => {
  const cause = new Error("Adapter failed", {
    cause: new Error("Session expired. Sign in again."),
  });
  for (const value of [
    cause,
    Cause.fail(cause),
    "Session expired. Sign in again.",
    { message: "Session expired. Sign in again." },
  ]) {
    const failure = makeProviderFailure({ cause: value });
    assert.equal(failure.message, UNEXPLAINED);
    assert.include(failure.detail ?? "", "Session expired. Sign in again.");
    assert.equal(
      makeProviderFailure({ cause: value, message: "Provider connection closed." }).message,
      "Provider connection closed.",
    );
  }
});

it("preserves actionable T3 errors wrapped by turn startup", () => {
  for (const error of [
    new ContextHandoffBudgetError(),
    new ContextHandoffBackgroundWorkError(),
    new ProviderSetupError({
      instanceId: ProviderInstanceId.make("codex"),
      operation: "runtime",
      detail: "Codex 0.144.3 does not work with this Up.computer release.",
    }),
  ]) {
    const cause = new ProviderAdapter.ProviderAdapterTurnStartError({
      driver: ProviderDriverKind.make("codex"),
      threadId: ThreadId.make("thread:handoff-error"),
      providerThreadId: ProviderThreadId.make("provider-thread:handoff-error"),
      runId: RunId.make("run:handoff-error"),
      cause: error,
    });
    assert.equal(makeProviderFailure({ cause: Cause.fail(cause) }).message, error.message);
  }
  const unanswered = {
    _tag: "CodexAppServerUnresponsiveError",
    message: "Codex app-server did not answer turn/start within 2 minutes.",
  };
  assert.equal(
    makeProviderFailure({
      cause: Cause.fail({ _tag: "ProviderAdapterEventStreamError", cause: unanswered }),
    }).message,
    unanswered.message,
  );
});

it("names how the provider process exited and the stage it failed in, without its output", () => {
  for (const [exit, status] of [
    [{ signal: "SIGILL" }, "it quit after signal SIGILL"],
    [{ code: 134 }, "it quit with exit code 134"],
    [{}, "it quit unexpectedly"],
    [{ signal: "SIGILL Bearer signal-secret" }, "it quit unexpectedly"],
  ] as const) {
    const sessionOpenFailure = {
      _tag: "ProviderSessionOpenError",
      cause: new ProviderAdapter.ProviderAdapterOpenSessionError({
        driver: ProviderDriverKind.make("antigravity"),
        providerSessionId: ProviderSessionId.make("provider-session:private-id"),
        cause: {
          _tag: "AcpProcessExitedError",
          ...exit,
          pid: 4242,
          stderr: "*** SIGILL *** token=stderr-secret",
          cause: new Error("Process interrupted with private-detail"),
        },
      }),
    };
    const failure = makeProviderFailure({ cause: Cause.fail(sessionOpenFailure) });
    assert.equal(
      failure.message,
      `The agent couldn't start: ${status}. Check the agent in Settings, then send the message again.`,
    );
    assert.equal(failure.code, "session_open_failed");
  }
  assert.equal(
    makeProviderFailure({ cause: { _tag: "AcpProcessExitedError", code: 1 } }).message,
    "The agent stopped before finishing: it quit with exit code 1. Send the message again; if it keeps happening, check the agent in Settings.",
  );
  const denied = makeProviderFailure({
    cause: {
      _tag: "CodexAppServerProcessExitedError",
      code: 1,
      stderr: "Error: Operation not permitted (os error 1) at /Users/private/Desktop",
    },
  }).message;
  assert.include(denied, "The agent stopped. It was denied access");
  assert.include(denied, "Files and Folders");
  assert.notInclude(denied, "/Users/private");
});

it("explains ACP sign-in and MCP startup failures without exposing agent details", () => {
  const providerSessionId = ProviderSessionId.make("provider-session:private-id");
  const sessionOpenFailure = (code: number, details?: string, method = "session/new") => ({
    _tag: "ProviderSessionOpenError",
    cause: new ProviderAdapter.ProviderAdapterOpenSessionError({
      driver: ProviderDriverKind.make("acpRegistry"),
      providerSessionId,
      cause: Cause.fail({
        _tag: "AcpRequestError",
        method,
        code,
        errorMessage: "Private agent text",
        data: { details },
      }),
    }),
  });

  assert.equal(
    makeProviderFailure({ cause: Cause.fail(sessionOpenFailure(-32000)) }).message,
    "The agent needs you to sign in. Sign in from Settings or with the agent's own app or CLI, then send the message again.",
  );
  assert.notInclude(
    makeProviderFailure({ cause: Cause.fail(sessionOpenFailure(-32603)) }).message,
    "sign in",
  );
  assert.isUndefined(knownProviderFailureMessage(sessionOpenFailure(-32603)));
  assert.isUndefined(knownProviderFailureMessage(sessionOpenFailure(-32603, "fetch failed")));
  const details = "MCP private-name initialize failed: HTTP 401: private details";
  for (const method of ["session/new", "session/load", "session/resume", "session/fork"]) {
    assert.equal(
      makeProviderFailure({
        cause: Cause.fail(sessionOpenFailure(-32603, details, method)),
      }).message,
      "The agent couldn't start one of its MCP servers. Check the agent's MCP server settings, then send the message again.",
    );
  }
  assert.isUndefined(
    knownProviderFailureMessage(sessionOpenFailure(-32603, details, "session/prompt")),
  );
});

it("keeps unrecognized reasons and provider text out of category messages", () => {
  // A protocol error's own detail is our adapters' text and may show; see its catalogue test.
  for (const cause of [
    "Private launch command",
    { _tag: "ProviderAdapterProtocolError", reason: "private-config" },
    { _tag: "ProviderAdapterProtocolError", reason: "constructor" },
    { _tag: "constructor", cause: "private-config" },
    {
      _tag: "CodexAppServerRequestError",
      method: "thread/goal/set",
      message: "thread not found: private-thread",
    },
    {
      _tag: "CodexAppServerRequestError",
      method: "turn/start",
      message: "goal objective must be at most 4000 characters",
    },
    { _tag: "CommandExecutionError", command: "goal", message: "private-goal-output" },
    {
      _tag: "CommandExecutionError",
      command: "review",
      message: "A goal objective is limited to 4000 characters (got 4001).",
    },
  ]) {
    assert.equal(
      makeProviderFailure({ cause: { _tag: "ProviderAdapterTurnStartError", cause } }).message,
      "The agent couldn't start this reply. Send the message again.",
    );
  }
  assert.equal(
    makeProviderFailure({
      cause: { _tag: "ProviderAdapterProtocolError", reason: "previous_turn_active" },
    }).message,
    "The agent stopped before finishing: the previous turn is still running. Send the message again; if it keeps happening, check the agent in Settings.",
  );
});

it("uses the innermost category without carrying an outer reason into it", () => {
  assert.equal(
    makeProviderFailure({
      cause: {
        _tag: "ProviderAdapterTurnStartError",
        cause: {
          _tag: "ProviderAdapterProtocolError",
          reason: "previous_turn_active",
          cause: Cause.fail({ _tag: "ProviderAdapterOpenSessionError" }),
        },
      },
    }).message,
    "The agent couldn't start. Check the agent in Settings, then send the message again.",
  );
});

it("explains a session an ACP agent refuses because it was sent MCP servers", () => {
  const messageFor = (error: { code: number; errorMessage: string; data?: unknown }) =>
    makeProviderFailure({
      cause: new ProviderAdapter.ProviderAdapterOpenSessionError({
        driver: ProviderDriverKind.make("acpRegistry"),
        providerSessionId: ProviderSessionId.make("provider-session:mcp-refused"),
        cause: { _tag: "AcpRequestError", method: "session/new", ...error },
      }),
    }).message;

  for (const refusal of [
    {
      code: -32602,
      errorMessage: "Invalid params: session-level mcpServers declarations are not supported",
    },
    {
      code: -32603,
      errorMessage: "Internal error",
      data: { details: "ACP bridge mode does not support per-session MCP servers. Private hint." },
    },
  ]) {
    const message = messageFor(refusal);
    assert.match(message, /does not accept the MCP servers/u);
    assert.notMatch(message, /session-level|Private hint/u);
  }
  assert.notMatch(
    messageFor({ code: -32602, errorMessage: "Invalid params: cwd is not supported" }),
    /MCP/u,
  );
});

it("surfaces Codex managed requirements rejections for simple and compound policy variants", () => {
  const codexRejection = (message: string) =>
    new ProviderAdapter.ProviderAdapterTurnStartError({
      driver: ProviderDriverKind.make("codex"),
      threadId: ThreadId.make("thread:codex-requirements"),
      providerThreadId: ProviderThreadId.make("provider-thread:codex-requirements"),
      runId: RunId.make("run:codex-requirements"),
      cause: {
        _tag: "CodexAppServerRequestError",
        method: "turn/start",
        message,
      },
    });

  assert.equal(
    makeProviderFailure({
      cause: Cause.fail(
        codexRejection(
          "invalid thread settings override: invalid value for `approval_policy`: `Never` is not in the allowed set [OnRequest, UnlessTrusted]",
        ),
      ),
    }).message,
    "Codex's managed requirements do not allow `approval_policy` `Never`, which this thread's access mode uses. Switch the thread to an access mode the policy allows.",
  );

  assert.equal(
    makeProviderFailure({
      cause: Cause.fail(
        codexRejection(
          "invalid thread settings override: invalid value for `approval_policy`: `Granular(GranularApprovalConfig { sandbox_approval: false, rules: false, skill_approval: false, request_permissions: false, mcp_elicitations: true })` is not in the allowed set [Never, OnRequest, UnlessTrusted]",
        ),
      ),
    }).message,
    "Codex's managed requirements do not allow `approval_policy` `Granular`, which this thread's access mode uses. Switch the thread to an access mode the policy allows.",
  );

  const sandboxFailure = makeProviderFailure({
    cause: Cause.fail(
      codexRejection(
        'invalid thread settings override: invalid value for `sandbox_mode`: `WorkspaceWrite { writable_roots: ["/private/secret"] }` is not in the allowed set [ReadOnly]',
      ),
    ),
  });
  assert.equal(
    sandboxFailure.message,
    "Codex's managed requirements do not allow `sandbox_mode` `WorkspaceWrite`, which this thread's access mode uses. Switch the thread to an access mode the policy allows.",
  );
  assert.notInclude(sandboxFailure.message, "/private/secret");

  // Codex 0.177's permission-profile requirements reject Full access with this wording.
  const profileFailure = makeProviderFailure({
    cause: Cause.fail(codexRejection("managed requirements do not allow `:danger-full-access`")),
  });
  assert.include(profileFailure.message, "managed requirements");
  assert.include(profileFailure.message, "Switch the thread to an access mode the policy allows.");

  assert.isUndefined(
    knownProviderFailureMessage(codexRejection("unrelated internal codex error with secret=xyz")),
  );
});

it("does not expose defect text nested inside a known error category", () => {
  const failure = makeProviderFailure({
    cause: {
      _tag: "ProviderAdapterEventStreamError",
      cause: new Error(
        `Session rejected: Bearer nested-secret https://user:pass@example.test/path?token=secret ${"x".repeat(5000)}`,
      ),
    },
  });
  assert.include(failure.message, "The connection to the agent dropped while it was working");
  assert.equal(failure.code, "connection_lost");
  assert.notInclude(failure.message, "Session rejected:");
  assert.notInclude(failure.message, "nested-secret");
  assert.include(failure.detail ?? "", "Session rejected:");
  for (const secret of ["nested-secret", "user:pass", "token=secret"]) {
    assert.notInclude(failure.message, secret);
    assert.notInclude(failure.detail ?? "", secret);
  }
  assert.isBelow(failure.message.length, MAX_PROVIDER_FAILURE_MESSAGE_LENGTH);
  assert.isAtMost(failure.detail?.length ?? 0, MAX_PROVIDER_FAILURE_MESSAGE_LENGTH);
});

it("handles cyclic causes and throwing accessors", () => {
  const cyclic: { message: string; cause?: unknown } = {
    message: "Provider disconnected. Retry the turn.",
  };
  cyclic.cause = cyclic;
  assert.equal(makeProviderFailure({ cause: cyclic }).message, UNEXPLAINED);
  assert.equal(
    makeProviderFailure({
      cause: {
        get message() {
          throw new Error("unreadable");
        },
        get cause() {
          throw new Error("unreadable");
        },
      },
    }).message,
    UNEXPLAINED,
  );
});

it("falls back when inspecting a provider cause throws", () => {
  const cause = new Proxy(
    {},
    {
      has() {
        throw new Error("unreadable provider cause");
      },
    },
  );
  assert.equal(makeProviderFailure({ cause }).message, UNEXPLAINED);
});

it("does not serialize arbitrary provider causes", () => {
  const failure = makeProviderFailure({
    cause: {
      payload: { authorization: "Bearer nested-secret" },
      stack: "private provider stack",
    },
    class: "transport_error",
  });

  assert.deepEqual(failure, {
    class: "transport_error",
    message: UNEXPLAINED,
    code: null,
    retryable: null,
  });
});

it("names the provider and keeps its typed reason in the main message", () => {
  const driver = ProviderDriverKind.make("opencode");
  const failure = makeProviderFailure({
    driver,
    class: "provider_error",
    cause: {
      _tag: "OpenCodeRuntimeError",
      detail: "OpenCode command admission did not complete within 10 seconds.",
      cause: new Error("socket hang up"),
    },
  });
  assert.equal(
    failure.message,
    "OpenCode stopped before finishing: OpenCode command admission did not complete within 10 seconds. Send the message again; if it keeps happening, check OpenCode in Settings.",
  );
  assert.include(failure.detail ?? "", "socket hang up");
  assert.equal(providerFailureTitle(failure, driver), "OpenCode stopped with an error");
});

it("explains why a session could not open instead of leaking its internal id", () => {
  const driver = ProviderDriverKind.make("codex");
  const failure = makeProviderFailure({
    driver,
    cause: {
      _tag: "ProviderAdapterOpenSessionError",
      message: "Failed to open codex provider session ps_123.",
      cause: new ProviderSetupError({
        instanceId: ProviderInstanceId.make("codex"),
        operation: "start",
        detail: "Set up managed Codex before starting a session.",
      }),
    },
  });
  assert.equal(failure.message, "Set up managed Codex before starting a session.");
  assert.notInclude(failure.message, "ps_123");
  assert.equal(failure.code, "session_open_failed");
  assert.equal(providerFailureTitle(failure, driver), "Couldn't start Codex");
});

it("reads the exit code of a crashed ACP agent and keeps stderr for the details", () => {
  const failure = makeProviderFailure({
    driver: ProviderDriverKind.make("kiro"),
    cause: { _tag: "AcpProcessExitedError", code: 3, stderr: "panic: out of cheese" },
  });
  assert.equal(
    failure.message,
    "Kiro stopped before finishing: it quit with exit code 3. Send the message again; if it keeps happening, check Kiro in Settings.",
  );
  assert.include(failure.detail ?? "", "panic: out of cheese");
});

it("says attachments and compaction failures will not get better by retrying", () => {
  const attachment = makeProviderFailure({
    driver: ProviderDriverKind.make("claudeAgent"),
    cause: {
      _tag: "ProviderAdapterTurnStartError",
      cause: {
        _tag: "ProviderAdapterProtocolError",
        detail: "Unsupported Claude image attachment type 'image/heic'",
      },
    },
  });
  assert.equal(attachment.code, "attachment_unsupported");
  assert.equal(attachment.retryable, false);
  assert.include(attachment.message, "can't read this attachment");

  const compact = makeProviderFailure({
    cause: {
      _tag: "ProviderAdapterTurnStartError",
      cause: {
        _tag: "ProviderAdapterProtocolError",
        detail: "This provider does not support context compaction.",
      },
    },
  });
  assert.equal(compact.code, "compact_unsupported");
  assert.equal(compact.retryable, false);
});

it("titles usage limits after the provider", () => {
  const failure = makeProviderFailure({ class: "usage_limit", message: "Limit reached." });
  assert.equal(
    providerFailureTitle(failure, ProviderDriverKind.make("claudeAgent")),
    "Claude usage limit reached",
  );
  assert.equal(providerFailureTitle(failure, undefined), "Agent usage limit reached");
});

it("truncates long provider failure messages at whole grapheme clusters", () => {
  const limit = MAX_PROVIDER_FAILURE_MESSAGE_LENGTH - 1;
  for (const cluster of ["\u{1F1E9}\u{1F1EA}", "\u{1F469}\u200D\u{1F4BB}", "e\u0301"]) {
    const kept = "x".repeat(limit - cluster.length + 1);
    const failure = makeProviderFailure({ message: `${kept}${cluster} tail` });
    assert.equal(failure.message, `${kept}…`);
  }
});

it("keeps only trusted Google account verification URLs on provider failures", () => {
  const validUrls = [
    "https://accounts.google.com/v3/signin/continue?plt=fixture&flowName=GlifWebSignIn",
    "https://accounts.google.com/signin/continue?sarp=1&scc=1&plt=fixture",
  ];
  for (const url of validUrls) {
    assert.equal(makeProviderFailure({ verificationUrl: url }).verificationUrl, url);
  }
  for (const invalid of [
    undefined,
    "",
    "http://accounts.google.com/v3/signin/continue?plt=fixture",
    "https://accounts.google.com/v3/signin/continue?",
    "https://accounts.google.com/logout?continue=https://example.invalid",
    "https://accounts.google.com.example.invalid/v3/signin/continue?plt=fixture",
    "https://accounts.google.com/v3/signin/continue?plt=fixture#frag",
    "https://accounts.google.com/v3/signin/continue?plt=fixture\u0007",
  ]) {
    assert.isUndefined(makeProviderFailure({ verificationUrl: invalid }).verificationUrl);
  }
});

it.effect("keys terminal failure items by provider turn across retries and fallback paths", () =>
  Effect.gen(function* () {
    const idAllocator = yield* IdAllocator.IdAllocatorV2;
    const driver = ProviderDriverKind.make("codex");
    const runId = RunId.make("run:provider-failure-id");
    const base = {
      idAllocator,
      driver,
      threadId: ThreadId.make("thread:provider-failure-id"),
      runId,
      nodeId: NodeId.make("node:provider-failure-id"),
      providerThreadId: ProviderThreadId.make("provider-thread:provider-failure-id"),
      itemOrdinal: 101,
      failure: makeProviderFailure({ message: "Provider failed" }),
      occurredAt: DateTime.makeUnsafe("2026-06-22T12:00:00.000Z"),
    } as const;
    const firstTurnId = ProviderTurnId.make("provider-turn:provider-failure-id:first");
    const secondTurnId = ProviderTurnId.make("provider-turn:provider-failure-id:second");

    const firstAttempt = makeProviderFailureTurnItem({
      ...base,
      providerTurnId: firstTurnId,
    });
    const retriedAttempt = makeProviderFailureTurnItem({
      ...base,
      providerTurnId: secondTurnId,
    });
    const ingestorFallback = makeProviderFailureTurnItem({
      ...base,
      runId: null,
      nodeId: null,
      providerTurnId: firstTurnId,
    });

    assert.notEqual(firstAttempt.id, retriedAttempt.id);
    assert.equal(firstAttempt.id, ingestorFallback.id);
    assert.equal(firstAttempt.ordinal, 101);
  }).pipe(Effect.provide(IdAllocator.layer.pipe(Layer.provide(NodeCrypto.layerSecureRandom)))),
);
