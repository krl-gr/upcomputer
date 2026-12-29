import { describe, expect, it } from "vite-plus/test";

import type { ThreadListRowItem } from "../../threads/threadList";
import { previewProjects, sidebarListItems } from "./sidebarListItems";

const thread = (key: string, pinned = false, groupId?: string) =>
  ({
    type: "list-thread",
    key,
    item: { pinned, thread: { group: groupId === undefined ? null : { id: groupId } } },
  }) as unknown as ThreadListRowItem;
const heading = (id: string, section: "pinned" | "active") =>
  ({
    type: "list-group",
    key: `list-group:${section}:${id}`,
    heading: { group: { id }, section },
  }) as unknown as ThreadListRowItem;
const shelf = { type: "list-snoozed-shelf", key: "list-snoozed-shelf" } as ThreadListRowItem;
const keys = (items: ReadonlyArray<{ readonly key: string }>) => items.map((item) => item.key);

describe("chats sidebar list", () => {
  it("heads pinned threads with Pinned and the rest with Threads, before the shelves", () => {
    const items = [thread("a", true), thread("b"), shelf, thread("snoozed")];
    expect(
      keys(sidebarListItems(items, { pinned: true, threads: true }, "No threads yet")),
    ).toEqual(["group:pinned", "a", "group:threads", "b", "list-snoozed-shelf", "snoozed"]);
  });

  it("keeps a pinned thread group whole under Pinned, with its unpinned members", () => {
    const items = [
      heading("g1", "pinned"),
      thread("a", true, "g1"),
      thread("b", false, "g1"),
      heading("g2", "active"),
      thread("c", false, "g2"),
      thread("d"),
    ];
    const list = (open: boolean) =>
      keys(sidebarListItems(items, { pinned: open, threads: true }, "No threads yet"));
    expect(list(true)).toEqual([
      "group:pinned",
      "list-group:pinned:g1",
      "a",
      "b",
      "group:threads",
      "list-group:active:g2",
      "c",
      "d",
    ]);
    expect(list(false)).toEqual([
      "group:pinned",
      "group:threads",
      "list-group:active:g2",
      "c",
      "d",
    ]);
  });

  it("keeps a closed group's header, and shows Pinned only with a pinned thread", () => {
    const items = [thread("a", true), thread("b")];
    expect(
      keys(sidebarListItems(items, { pinned: false, threads: false }, "No threads yet")),
    ).toEqual(["group:pinned", "group:threads"]);
    expect(
      keys(sidebarListItems([thread("b")], { pinned: true, threads: true }, "No threads yet")),
    ).toEqual(["group:threads", "b"]);
  });

  it("gives the Threads group its empty hint only when no group or shelf has a thread", () => {
    const threadsGroup = (items: ReadonlyArray<ThreadListRowItem>) =>
      sidebarListItems(items, { pinned: true, threads: true }, "No threads yet").find(
        (item) => item.key === "group:threads",
      );
    expect(threadsGroup([])).toMatchObject({ emptyHint: "No threads yet" });
    expect(threadsGroup([thread("a", true)])).toMatchObject({ emptyHint: null });
    expect(threadsGroup([shelf, thread("snoozed")])).toMatchObject({ emptyHint: null });
  });

  it("gives the Unsent divider to the first queued send after the drafts", () => {
    const pending = (key: string, kind: "draft" | "pending", showPendingDivider: boolean) =>
      ({
        type: "list-pending",
        key,
        pendingTask: { kind },
        showPendingDivider,
      }) as unknown as ThreadListRowItem;
    const dividers = (items: ReadonlyArray<ThreadListRowItem>) =>
      sidebarListItems(items, { pinned: true, threads: true }, "No threads yet").flatMap((item) =>
        item.type === "list-pending" ? [[item.key, item.showPendingDivider]] : [],
      );
    expect(
      dividers([
        pending("draft", "draft", true),
        pending("queued-1", "pending", false),
        pending("queued-2", "pending", false),
        thread("a"),
      ]),
    ).toEqual([
      ["draft", true],
      ["queued-1", true],
      ["queued-2", false],
    ]);
    expect(dividers([pending("queued", "pending", true), thread("a")])).toEqual([["queued", true]]);
  });

  it("lists three projects, the picked one taking the last place", () => {
    const projects = ["a", "b", "c", "d", "e"].map((key) => ({ key }));
    expect(keys(previewProjects(projects, null))).toEqual(["a", "b", "c"]);
    expect(keys(previewProjects(projects, "b"))).toEqual(["a", "b", "c"]);
    expect(keys(previewProjects(projects, "e"))).toEqual(["a", "b", "e"]);
  });
});
