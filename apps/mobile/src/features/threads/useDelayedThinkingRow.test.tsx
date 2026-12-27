import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { MessageId, RunId } from "@t3tools/contracts/baseSchemas";
import type { ThreadFeedEntry } from "@t3tools/client-runtime/work-log/thread-feed";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { FINISHED_REPLY_THINKING_DELAY_MS, useDelayedThinkingRow } from "./useDelayedThinkingRow";

const runId = RunId.make("run-1");
const createdAt = "2026-12-27T00:00:00.000Z";

const message = (id: string, role: "user" | "assistant") =>
  ({
    type: "message",
    id,
    createdAt,
    message: { id: MessageId.make(id), role, text: id, runId, streaming: false },
  }) as unknown as ThreadFeedEntry;
const thinking = (extra: object = {}): ThreadFeedEntry => ({
  type: "thinking",
  id: "live-activity-row",
  createdAt,
  runId,
  ...extra,
});

function setup(initial: ReadonlyArray<ThreadFeedEntry>) {
  const root = createRoot(document.createElement("div"));
  let rows: ReadonlyArray<ThreadFeedEntry> = [];
  function Probe(props: { readonly feed: ReadonlyArray<ThreadFeedEntry> }) {
    const current = useDelayedThinkingRow(props.feed);
    useLayoutEffect(() => {
      rows = current;
    });
    return null;
  }
  const render = (feed: ReadonlyArray<ThreadFeedEntry>) =>
    act(() => root.render(<Probe feed={feed} />));
  render(initial);
  return {
    render,
    wait: (ms: number) => act(() => vi.advanceTimersByTime(ms)),
    get rows() {
      return rows.map((row) => (row.type === "thinking" ? "thinking" : row.id));
    },
    [Symbol.dispose]: () => act(() => root.unmount()),
  };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const user = message("user", "user");
const reply = message("reply", "assistant");

it("never shows Thinking under a reply whose turn ends right after it", () => {
  using feed = setup([user, thinking()]);
  expect(feed.rows).toEqual(["user", "thinking"]);
  feed.render([user, reply, thinking()]);
  expect(feed.rows).toEqual(["user", "reply"]);
  feed.wait(FINISHED_REPLY_THINKING_DELAY_MS - 1);
  feed.render([user, reply]);
  feed.wait(FINISHED_REPLY_THINKING_DELAY_MS);
  expect(feed.rows).toEqual(["user", "reply"]);
});

it("shows Thinking once the agent keeps working after a reply", () => {
  using feed = setup([user, thinking()]);
  feed.render([user, reply, thinking()]);
  feed.wait(FINISHED_REPLY_THINKING_DELAY_MS);
  expect(feed.rows).toEqual(["user", "reply", "thinking"]);
  // The next reply of the same turn waits again.
  feed.render([user, reply, message("reply-2", "assistant"), thinking()]);
  expect(feed.rows).toEqual(["user", "reply", "reply-2"]);
});

it("shows the row right away in a chat opened after the reply, also when its feed loads late", () => {
  using feed = setup([]);
  feed.render([user, reply, thinking()]);
  expect(feed.rows).toEqual(["user", "reply", "thinking"]);
});

it("does not delay a row that says what the turn waits for", () => {
  using feed = setup([user, thinking()]);
  for (const row of [
    thinking({ waitingOnSubagents: true }),
    thinking({ providerStartingLabel: "Starting Claude" }),
  ]) {
    feed.render([user, reply, row]);
    expect(feed.rows).toEqual(["user", "reply", "thinking"]);
  }
});
