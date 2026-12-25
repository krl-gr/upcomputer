import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

// Loaded here so its first transform stays out of a test's timeout.
import "~/components/ChatView";
import { composerAnalytics } from "~/composerAnalytics";
import { DraftId, useComposerDraftStore } from "~/composerDraftStore";
import { refreshArchivedThreadsForEnvironment } from "~/lib/archivedThreadsState";
import {
  answerRpc,
  ENVIRONMENT_ID,
  type FakeDriver,
  type FakeThread,
  installFakeEnvironment,
  threadWithHistory,
} from "../../test/fakeEnvironment";
import { openApp } from "../../test/openApp";

// oxlint-disable-next-line t3code/no-mock-soup-in-tests -- the socket is the only fake layer; the app has no other seam for it
vi.mock("../../../../packages/client-runtime/src/connection/driver.ts", async (importOriginal) => {
  const [actual, { fakeDriver }, Layer] = await Promise.all([
    importOriginal<{ readonly ConnectionDriver: Context.Key<unknown, FakeDriver> }>(),
    import("../../test/fakeEnvironment"),
    import("effect/Layer"),
  ]);
  return { ...actual, layer: Layer.succeed(actual.ConnectionDriver, fakeDriver) };
});

const PROMPT = "Give me three ideas for a small app I can build in a weekend";
const SCRATCH = { id: ProjectId.make("project-scratch"), title: "scratch" };

/** The empty chat without a project, on a computer that holds `threads` and `archived`. */
async function openEmptyChat(
  threads: ReadonlyArray<FakeThread>,
  archived: ReadonlyArray<{ readonly latestUserMessageAt: string }> = [],
) {
  const stack = new AsyncDisposableStack();
  stack.use(
    installFakeEnvironment(threads, {
      extraProjects: [SCRATCH],
      scratchWorkspaceRoot: "/workspace/scratch",
    }),
  );
  const readArchived = vi.fn(() => Effect.succeed({ threads: archived }));
  stack.use(answerRpc(ORCHESTRATION_V2_WS_METHODS.getArchivedShellSnapshot, readArchived));
  // The app's store outlives a test, so an earlier answer would still be fresh.
  refreshArchivedThreadsForEnvironment(ENVIRONMENT_ID);
  const draftId = DraftId.make("draft-starter-prompts");
  const store = useComposerDraftStore.getState();
  store.setProjectDraftThreadId(scopeProjectRef(ENVIRONMENT_ID, SCRATCH.id), draftId);
  store.setRuntimeMode(draftId, "approval-required");
  stack.defer(() => useComposerDraftStore.getState().clearDraftThread(draftId));
  stack.use(await openApp(`/draft/${draftId}`));
  await expect
    .element(page.getByRole("heading", { name: "What should we work on?" }))
    .toBeVisible();
  return { readArchived, [Symbol.asyncDispose]: () => stack.disposeAsync() };
}

const prompts = () => page.getByRole("list", { name: "Examples to try" });

it("a click sends the shown text with the draft's access level, and is not typing", async () => {
  await using _chat = await openEmptyChat([]);
  using typed = vi.spyOn(composerAnalytics, "typed");
  const sent: unknown[] = [];
  using _launch = answerRpc(ORCHESTRATION_V2_WS_METHODS.launchThread, (input: never) => {
    sent.push(input);
    return Effect.never;
  });
  const editor = page.getByTestId("composer-editor");
  await expect.element(prompts()).toBeVisible();
  await userEvent.click(editor);
  await userEvent.keyboard("a");
  await expect.element(prompts()).not.toBeInTheDocument();
  await userEvent.keyboard("{Backspace}");
  typed.mockClear();

  await userEvent.click(page.getByRole("button", { name: PROMPT }));
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]).toMatchObject({
    projectId: SCRATCH.id,
    runtimeMode: "approval-required",
    initialMessage: { text: PROMPT, attachments: [] },
  });
  expect(typed).not.toHaveBeenCalled();
  await expect.element(prompts()).not.toBeInTheDocument();
});

it("someone whose chats are all archived or settled long ago never sees them", async () => {
  {
    await using chat = await openEmptyChat(
      [],
      [{ latestUserMessageAt: "2026-03-17T19:12:28.000Z" }],
    );
    await vi.waitFor(() => expect(chat.readArchived).toHaveBeenCalled());
    await expect.element(prompts()).not.toBeInTheDocument();
  }
  await using _chat = await openEmptyChat([{ ...threadWithHistory("old", 1), olderSettled: true }]);
  await expect.element(prompts()).not.toBeInTheDocument();
});
