import { threadListRowsAreEqual, type ThreadListRowItem } from "../../threads/threadList";

/** The header of the desktop sidebar's Pinned or Threads group, as a row of the chats list. */
export interface SidebarGroupHeaderItem {
  readonly type: "sidebar-group";
  readonly key: string;
  readonly group: "pinned" | "threads";
  readonly open: boolean;
  /** Shown under the open Threads group when no group or shelf has a thread. */
  readonly emptyHint: string | null;
}

export type SidebarListItem = ThreadListRowItem | SidebarGroupHeaderItem;

const isShelf = (item: ThreadListRowItem) =>
  item.type === "list-working-shelf" ||
  item.type === "list-snoozed-shelf" ||
  item.type === "list-settled-shelf";

/**
 * The thread list in the desktop sidebar's groups: Pinned (only with a pinned thread), then
 * Threads, each closing to its header. The shelves after them keep their own headers.
 */
export function sidebarListItems(
  rows: ReadonlyArray<ThreadListRowItem>,
  open: { readonly pinned: boolean; readonly threads: boolean },
  emptyHint: string,
): ReadonlyArray<SidebarListItem> {
  const items = unsentDividerAfterDrafts(rows);
  const shelvesAt = items.findIndex(isShelf);
  const active = shelvesAt < 0 ? items : items.slice(0, shelvesAt);
  const shelves = shelvesAt < 0 ? [] : items.slice(shelvesAt);
  const pinned = active.filter((item) => item.type === "list-thread" && item.item.pinned);
  const threads = active.filter((item) => !(item.type === "list-thread" && item.item.pinned));
  return [
    ...(pinned.length > 0
      ? [
          {
            type: "sidebar-group",
            key: "group:pinned",
            group: "pinned",
            open: open.pinned,
            emptyHint: null,
          } as const,
          ...(open.pinned ? pinned : []),
        ]
      : []),
    {
      type: "sidebar-group",
      key: "group:threads",
      group: "threads",
      open: open.threads,
      emptyHint: items.length === 0 ? emptyHint : null,
    } as const,
    ...(open.threads ? threads : []),
    ...shelves,
  ];
}

/**
 * Draft rows here are plain thread rows without the "Unsent" divider, and drafts sort before
 * queued sends, so the divider the first pending row carries moves to the first queued send.
 */
function unsentDividerAfterDrafts(
  items: ReadonlyArray<ThreadListRowItem>,
): ReadonlyArray<ThreadListRowItem> {
  const queuedAt = items.findIndex(
    (item) => item.type === "list-pending" && item.pendingTask.kind !== "draft",
  );
  const queued = items[queuedAt];
  const previous = items[queuedAt - 1];
  if (
    queued?.type !== "list-pending" ||
    queued.showPendingDivider ||
    previous?.type !== "list-pending" ||
    previous.pendingTask.kind !== "draft"
  ) {
    return items;
  }
  return items.map((item, index) =>
    index === queuedAt ? { ...queued, showPendingDivider: true } : item,
  );
}

export function sidebarListItemsAreEqual(previous: SidebarListItem, item: SidebarListItem) {
  if (item.type === "sidebar-group")
    return (
      previous.type === "sidebar-group" &&
      previous.key === item.key &&
      previous.open === item.open &&
      previous.emptyHint === item.emptyHint
    );
  return previous.type !== "sidebar-group" && threadListRowsAreEqual(previous, item);
}

/** As on the desktop: three projects, the picked one taking the last place, then More. */
const SIDEBAR_PROJECT_PREVIEW_COUNT = 3;

/** The projects the Projects group lists before its More row. */
export function previewProjects<T extends { readonly key: string }>(
  projects: ReadonlyArray<T>,
  selectedKey: string | null,
): ReadonlyArray<T> {
  const first = projects.slice(0, SIDEBAR_PROJECT_PREVIEW_COUNT);
  const picked = projects.find((project) => project.key === selectedKey);
  if (!picked || first.includes(picked)) return first;
  return [...first.slice(0, SIDEBAR_PROJECT_PREVIEW_COUNT - 1), picked];
}
