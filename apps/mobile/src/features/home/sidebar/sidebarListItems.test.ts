import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import type { ThreadListRowItem } from "../../threads/threadList";
import { previewProjects, sidebarListItems, sidebarListItemsAreEqual } from "./sidebarListItems";

const thread = (key: string, pinned = false, groupId?: string) =>
  ({
    type: "list-thread",
    key,
    item: { pinned, thread: { group: groupId ? { id: groupId } : null } },
  }) as unknown as ThreadListRowItem;
function group(
  section: "pinned" | "active" | "snoozed",
  id: string,
  collapsed = false,
): Extract<ThreadListRowItem, { type: "list-group" }> {
  const key = `group:${section}:${id}`;
  return {
    type: "list-group",
    key: `list-${key}`,
    sharedWakeLabelText: undefined,
    heading: {
      key,
      section,
      group: { id, name: id },
      collapsed,
      active: false,
      count: 2,
      partial: false,
      dot: null,
      pullRequestCount: 0,
      sharedWakeAt: null,
      environmentIds: [EnvironmentId.make("local")],
      threadKeys: [`local:${id}1`, `local:${id}2`],
    },
  };
}
const shelf = { type: "list-snoozed-shelf", key: "list-snoozed-shelf" } as ThreadListRowItem;
const keys = (items: ReadonlyArray<{ readonly key: string }>) => items.map((item) => item.key);

describe("chats sidebar list", () => {
  it("keeps pinned headings with all their members and leaves shelf groups in place", () => {
    const items = [
      group("pinned", "p"),
      thread("p1", true, "p"),
      thread("p2", false, "p"),
      group("active", "a"),
      thread("a1", false, "a"),
      thread("a2", false, "a"),
      shelf,
      group("snoozed", "p", true),
    ];
    const rows = (pinned: boolean, threads: boolean) =>
      keys(sidebarListItems(items, { pinned, threads }, "Empty"));
    expect(rows(true, false)).toEqual([
      "group:pinned",
      "list-group:pinned:p",
      "p1",
      "p2",
      "group:threads",
      "list-snoozed-shelf",
      "list-group:snoozed:p",
    ]);
    expect(rows(false, true)).toEqual([
      "group:pinned",
      "group:threads",
      "list-group:active:a",
      "a1",
      "a2",
      "list-snoozed-shelf",
      "list-group:snoozed:p",
    ]);
  });

  it("keeps collapsed groups without visible threads and compares their heading data", () => {
    const row = group("pinned", "p", true);
    const items = sidebarListItems([row], { pinned: true, threads: true }, "Empty");
    expect(keys(items)).toEqual(["group:pinned", row.key, "group:threads"]);
    expect(items[2]).toMatchObject({ emptyHint: null });
    expect(sidebarListItemsAreEqual(row, group("pinned", "p", true))).toBe(true);
    expect(sidebarListItemsAreEqual(row, group("pinned", "p"))).toBe(false);
    expect(
      sidebarListItemsAreEqual(row, { ...row, heading: { ...row.heading, dot: "failed" } }),
    ).toBe(false);
  });

  it("heads pinned threads with Pinned and the rest with Threads, before the shelves", () => {
    const items = [thread("a", true), thread("b"), shelf, thread("snoozed")];
    expect(
      keys(sidebarListItems(items, { pinned: true, threads: true }, "No threads yet")),
    ).toEqual(["group:pinned", "a", "group:threads", "b", "list-snoozed-shelf", "snoozed"]);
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
