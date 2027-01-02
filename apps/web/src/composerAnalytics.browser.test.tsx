import {
  scopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
} from "@t3tools/client-runtime/environment";
import { EnvironmentRpcUnavailableError } from "@t3tools/client-runtime/rpc";
import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import { ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import { PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "@t3tools/contracts/chatAttachment";
import {
  missingWorkspaceMessage,
  ORCHESTRATION_V2_WS_METHODS,
  type OrchestrationV2TurnItem,
  WORKSPACE_MISSING_ERROR_CODE,
} from "@t3tools/contracts/orchestrationV2";
import { WS_METHODS } from "@t3tools/contracts/rpc";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { expect, it, vi } from "vite-plus/test";
import { cdp, page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { composerAnalytics, startSendingDraft } from "~/composerAnalytics";
import { draftFanoutSelectionsAtom, draftSendState } from "~/components/chat/chatViewSend";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import {
  answerRpc,
  CODEX_PROVIDER,
  ENVIRONMENT_ID,
  dropConnection,
  type FakeDriver,
  installFakeEnvironment,
  PROJECT_ID,
  rejectPendingCommand,
  threadWithHistory,
} from "../test/fakeEnvironment";
import { openApp as bootApp } from "../test/openApp";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const insertText = (text: string) => cdp().send("Input.insertText", { text });
const SECRET = "Fix login for Jane in acme";
class Unexpected extends Schema.TaggedError<Unexpected>()("Unexpected", {
  message: Schema.String,
}) {}

/** Every `name` event the app sends, exactly as it goes to the server. */
function captureEvents(name: "app.first_message_typed" | "composer.send_failed") {
  const events: unknown[] = [];
  const answer = answerRpc(WS_METHODS.serverRecordClientEvent, (input: { event: string }) => {
    if (input.event === name) events.push(input);
    return Effect.succeed({});
  });
  return { events, [Symbol.dispose]: () => answer[Symbol.dispose]() };
}

const typedOnce = { event: "app.first_message_typed", ageMs: expect.any(Number) };
const failed = (reason: string) => ({
  event: "composer.send_failed",
  reason,
  ageMs: expect.any(Number),
});

async function openApp(path: string) {
  const app = await bootApp(path);
  await expect.element(page.getByTestId("composer-editor")).toBeVisible();
  return app;
}

/** An unsent chat whose saved draft already holds a message, open in the real app. */
async function openDraft(
  name: string,
  prompt = SECRET,
  options: { readonly envMode?: "worktree"; readonly branch?: string } = {},
) {
  const draftId = DraftId.make(name);
  const store = useComposerDraftStore.getState();
  store.setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, PROJECT_ID), draftId, {
    threadId: ThreadId.make(`thread-${name}`),
    ...options,
  });
  store.setPrompt(draftId, prompt);
  const app = await openApp(`/draft/${draftId}`);
  if (prompt.length < 1_000) {
    await expect.element(page.getByTestId("composer-editor")).toHaveTextContent(prompt);
  }
  return app;
}

/** Puts a file in the message box, which starts its upload. */
async function pasteFile() {
  const clipboardData = new DataTransfer();
  clipboardData.items.add(
    new File([new Uint8Array([1, 2, 3])], "jane.txt", { type: "text/plain" }),
  );
  const editor = page.getByTestId("composer-editor");
  await userEvent.click(editor);
  editor
    .element()
    .dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  await expect.element(page.getByText(/jane\.txt/).first()).toBeVisible();
}

async function pressSend() {
  await userEvent.click(page.getByTestId("composer-editor"));
  await userEvent.keyboard("{Enter}");
}

it("a restored draft, text the app inserts and a paste are not typing; a key press is, once", async () => {
  using _environment = installFakeEnvironment([]);
  using captured = captureEvents("app.first_message_typed");
  using typed = vi.spyOn(composerAnalytics, "typed");
  await using _app = await openDraft("typing");
  const editor = page.getByTestId("composer-editor");

  await userEvent.click(editor);
  const clipboardData = new DataTransfer();
  clipboardData.setData("text/plain", " pasted");
  editor
    .element()
    .dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(editor.element().textContent).toContain("pasted"));
  // Reported synchronously with the input event, so nothing is still on its way.
  expect(typed).not.toHaveBeenCalled();

  await insertText("a");
  await vi.waitFor(() => expect(captured.events).toEqual([typedOnce]));
  await userEvent.keyboard("bc");
  await vi.waitFor(() => expect(editor.element().textContent).toContain("abc"));
  expect(captured.events).toHaveLength(1);
});

it.for([
  ["no_agent", { installed: false, status: "error" }],
  ["signed_out", { auth: { status: "unauthenticated" }, status: "error" }],
  ["agent_starting", { installed: false, status: "warning", auth: { status: "unknown" } }],
] as const)("a press with no agent to send to reports %s", async ([reason, state]) => {
  using _environment = installFakeEnvironment([], {
    providers: [{ ...CODEX_PROVIDER, models: [], ...state }],
  });
  using captured = captureEvents("composer.send_failed");
  await using _app = await openDraft(`agent-${reason}`);
  await pressSend();
  await vi.waitFor(() => expect(captured.events).toEqual([failed(reason)]));
});

it("the app sends neither event while the person's own server shares no usage data", async () => {
  using _environment = installFakeEnvironment([], {
    providers: [{ ...CODEX_PROVIDER, models: [], installed: false, status: "error" }],
    usageDataOff: true,
  });
  using typing = captureEvents("app.first_message_typed");
  using connect = vi.spyOn(composerAnalytics, "connect");
  using reported = vi.spyOn(composerAnalytics, "sendFailed");
  await using _app = await openDraft("opted-out");
  await vi.waitFor(() =>
    expect(connect).toHaveBeenLastCalledWith([ENVIRONMENT_ID], false, expect.any(Function)),
  );
  using captured = captureEvents("composer.send_failed");
  await insertText("a");
  await pressSend();
  await vi.waitFor(() => expect(reported).toHaveBeenCalledWith(ENVIRONMENT_ID, "no_agent"));
  expect([...typing.events, ...captured.events]).toEqual([]);
});

it("a message over the length limit reports too_long, and an empty box nothing", async () => {
  using _environment = installFakeEnvironment([]);
  using captured = captureEvents("composer.send_failed");
  await using _app = await openDraft("long", "a".repeat(PROVIDER_SEND_TURN_MAX_INPUT_CHARS + 1));
  await pressSend();
  await vi.waitFor(() => expect(captured.events).toEqual([failed("too_long")]));
  useComposerDraftStore.getState().setPrompt(DraftId.make("long"), "");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("");
  await pressSend();
  expect(captured.events).toHaveLength(1);
});

it("a draft with no chosen model or an unmet choice says which", async () => {
  using _environment = installFakeEnvironment([], {
    capabilities: { requiredWorktreeBootstrap: true },
  });
  using captured = captureEvents("composer.send_failed");
  await using _app = await openDraft("choices");
  const selections = draftFanoutSelectionsAtom(
    scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, ThreadId.make("thread-choices"))),
  );
  appAtomRegistry.set(selections, []);
  await pressSend();
  await vi.waitFor(() => expect(captured.events).toEqual([failed("no_model")]));
  appAtomRegistry.set(selections, [
    { instanceId: CODEX_PROVIDER.instanceId, model: "gpt-5.4" },
  ] as never);
  await pressSend();
  await vi.waitFor(() =>
    expect(captured.events).toEqual([failed("no_model"), failed("needs_choice")]),
  );
});

it("a refused message reports rejected, and another message pressed meanwhile still_sending", async () => {
  const thread = threadWithHistory("refused", 1);
  using _environment = installFakeEnvironment([thread], {
    acceptCommands: true,
    holdCommand: (command) => command.type === "message.dispatch",
  });
  using captured = captureEvents("composer.send_failed");
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await expect.element(page.getByText(`Answer 0 for ${thread.id}.`)).toBeVisible();
  await userEvent.click(page.getByTestId("composer-editor"));
  await insertText(SECRET);
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByText(SECRET).first()).toBeVisible();
  await insertText("Another");
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(captured.events).toEqual([failed("still_sending")]));
  await vi.waitFor(() => rejectPendingCommand(`No access to /home/jane/${SECRET}`));
  await vi.waitFor(() =>
    expect(captured.events).toEqual([failed("still_sending"), failed("rejected")]),
  );
});

it("pressing again while the same message is still being prepared is not a failure", async () => {
  using _environment = installFakeEnvironment([]);
  const layout = Promise.withResolvers<void>();
  const readLayout = vi.fn(() => layout.promise);
  using _layout = answerRpc(WS_METHODS.workspaceLayoutCommands, () =>
    Effect.promise(readLayout).pipe(Effect.as({ commands: [] })),
  );
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, () =>
    Effect.fail(new Unexpected({ message: SECRET })),
  );
  using captured = captureEvents("composer.send_failed");
  using reported = vi.spyOn(composerAnalytics, "sendFailed");
  await using _app = await openDraft("impatient", SECRET, { envMode: "worktree", branch: "main" });
  await pressSend();
  await vi.waitFor(() => expect(readLayout).toHaveBeenCalledOnce());
  await pressSend();
  await pressSend();
  // A press that is refused is reported before the key press returns.
  expect(reported).not.toHaveBeenCalled();
  layout.resolve();
  await vi.waitFor(() => expect(captured.events).toEqual([failed("other")]));
});

it("a press refused for a send in flight counts only for another message", async () => {
  using _environment = installFakeEnvironment([]);
  using reported = vi.spyOn(composerAnalytics, "sendFailed");
  await using _app = await openDraft("in-flight");
  const { sendInFlight } = draftSendState(
    scopedThreadKey(scopeThreadRef(ENVIRONMENT_ID, ThreadId.make("thread-in-flight"))),
  );
  sendInFlight.current = true;
  const settle = startSendingDraft(DraftId.make("in-flight"));
  await pressSend();
  await expect.element(page.getByText("Still sending your previous message.")).toBeVisible();
  expect(reported).not.toHaveBeenCalled();
  await insertText("Another");
  await pressSend();
  await vi.waitFor(() => expect(reported.mock.calls).toEqual([[ENVIRONMENT_ID, "still_sending"]]));
  settle();
  sendInFlight.current = false;
});

it.for([
  [
    "not_allowed",
    Effect.fail(
      new EnvironmentAuthorizationError({
        message: SECRET,
        requiredScope: "orchestration:operate",
      }),
    ),
  ],
  [
    "unconfirmed",
    Effect.fail(
      new EnvironmentRpcUnavailableError({
        environmentId: ENVIRONMENT_ID,
        message: SECRET,
        outcomeUnknown: true,
      }),
    ),
  ],
  [
    "not_connected",
    Effect.fail(
      new EnvironmentRpcUnavailableError({ environmentId: ENVIRONMENT_ID, message: SECRET }),
    ),
  ],
  ["other", Effect.fail(new Unexpected({ message: SECRET }))],
] as const)("a send that ends in another failure reports %s", async ([reason, end]) => {
  using _environment = installFakeEnvironment([]);
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, () => end);
  using captured = captureEvents("composer.send_failed");
  await using _app = await openDraft(`launch-${reason}`);
  await pressSend();
  await vi.waitFor(() => expect(captured.events).toEqual([failed(reason)]));
});

it("an attachment that cannot upload reports attachment", async () => {
  using _environment = installFakeEnvironment([]);
  using _upload = answerRpc(WS_METHODS.attachmentsCreateUploadUrl, () =>
    Effect.fail(new Unexpected({ message: SECRET })),
  );
  using captured = captureEvents("composer.send_failed");
  await using _app = await openDraft("attachment");
  await pasteFile();
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(captured.events).toEqual([failed("attachment")]));
});

it("the hosted app, which has no server of its own, reports to the chat's server", async () => {
  using _environment = installFakeEnvironment([], {
    providers: [{ ...CODEX_PROVIDER, models: [], installed: false, status: "error" }],
  });
  {
    // Connects the chat's server, which a hosted page would have saved from an earlier visit.
    await using _connected = await openDraft("hosted");
  }
  vi.stubEnv("VITE_HOSTED_APP_CHANNEL", "latest");
  try {
    using captured = captureEvents("composer.send_failed");
    using connect = vi.spyOn(composerAnalytics, "connect");
    await using app = await openDraft("hosted");
    expect(app.router.state.matches[0]?.context).toMatchObject({
      authGateState: { status: "hosted-static" },
    });
    // This page connects the reporter itself, not the earlier one.
    await vi.waitFor(() =>
      expect(connect).toHaveBeenCalledWith([ENVIRONMENT_ID], true, expect.any(Function)),
    );
    await pressSend();
    await vi.waitFor(() => expect(captured.events).toEqual([failed("no_agent")]));
  } finally {
    vi.unstubAllEnvs();
  }
});

it("a chat that is still loading reports not_ready", async () => {
  const thread = threadWithHistory("loading", 1);
  using _environment = installFakeEnvironment([thread]);
  using _load = answerRpc(ORCHESTRATION_V2_WS_METHODS.subscribeThread, () => Stream.never);
  using captured = captureEvents("composer.send_failed");
  useComposerDraftStore.getState().setPrompt(scopeThreadRef(ENVIRONMENT_ID, thread.id), SECRET);
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await pressSend();
  await vi.waitFor(() => expect(captured.events).toEqual([failed("not_ready")]));
});

it("a chat whose folder is gone reports workspace_missing", async () => {
  const history = threadWithHistory("folder", 1);
  const run = { ...history.runs[0]!, status: "failed" as const };
  const thread = {
    ...history,
    runs: [run],
    items: [
      ...history.items,
      {
        ...history.items[1]!,
        id: TurnItemId.make("folder-error"),
        ordinal: 2,
        nodeId: run.rootNodeId,
        type: "error" as const,
        status: "failed" as const,
        failure: {
          class: "provider_error" as const,
          message: missingWorkspaceMessage("/workspace/render"),
          code: WORKSPACE_MISSING_ERROR_CODE,
          retryable: true,
        },
      } as OrchestrationV2TurnItem,
    ],
  };
  using _environment = installFakeEnvironment([thread]);
  using captured = captureEvents("composer.send_failed");
  await using _app = await openApp(`/${ENVIRONMENT_ID}/${thread.id}`);
  await expect.element(page.getByText(`Answer 0 for ${thread.id}.`)).toBeVisible();
  await userEvent.click(page.getByTestId("composer-editor"));
  await insertText(SECRET);
  await userEvent.keyboard("{Enter}");
  await vi.waitFor(() => expect(captured.events).toEqual([failed("workspace_missing")]));
});

it("names every control on the empty chat", async () => {
  using _environment = installFakeEnvironment([]);
  await using _app = await openDraft("names", "");
  await expect.element(page.getByText("render", { exact: true }).first()).toBeVisible();
  const composer = document.querySelector("[data-chat-composer-overlay]")!;
  const names = [...composer.querySelectorAll("button, a[href], [role=button]")].map((control) =>
    control.getAttribute("data-track"),
  );
  expect(names).toEqual(expect.arrayContaining(["composer.attach", "composer.send"]));
  expect(names.filter((name) => name === null)).toEqual([]);
});

// Last: the connection comes back only after the app's own retry delay.
it("a connection lost while an attachment uploads reports not_connected, not attachment", async () => {
  using _environment = installFakeEnvironment([]);
  const upload = Promise.withResolvers<void>();
  using _upload = answerRpc(WS_METHODS.attachmentsCreateUploadUrl, () =>
    Effect.promise(() => upload.promise).pipe(
      Effect.andThen(Effect.fail(new Unexpected({ message: SECRET }))),
    ),
  );
  using reported = vi.spyOn(composerAnalytics, "sendFailed");
  await using _app = await openDraft("dropped");
  await pasteFile();
  await userEvent.keyboard("{Enter}");
  await expect.element(page.getByTestId("composer-editor")).toHaveTextContent("");
  using _offline = dropConnection();
  upload.resolve();
  await vi.waitFor(() => expect(reported.mock.calls).toEqual([[ENVIRONMENT_ID, "not_connected"]]));
});
