import type { MenuAction } from "@react-native-menu/menu";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { mSource, msg } from "gt-react-native";

import type { MessageResolver } from "../../../i18n/messages";

export interface SidebarThreadMenuInput {
  readonly branch: string | null;
  readonly pinned: boolean | null;
  readonly settlement: "settle" | "unsettle" | null;
  /** The snooze presets to offer, or "wake" for a snoozed thread; null when it can't snooze. */
  readonly snooze: ReadonlyArray<MenuAction> | "wake" | null;
  readonly regenerateTitle: "available" | "running" | null;
  /** Whether the server would read the thread as unread (`canMarkThreadUnread`). */
  readonly markUnread: boolean;
  readonly shareWithGuest: boolean;
  /** The project a filter would pick, or "all" while the list is filtered to it. */
  readonly filter: { readonly project: string } | "all" | null;
  /** The thread groups it can join and whether it is in one; null while it can't be grouped. */
  readonly threadGroups: {
    readonly grouped: boolean;
    readonly joinable: ReadonlyArray<Pick<ThreadGroup, "id" | "name">>;
  } | null;
  readonly turnIntoProject: { readonly enabled: boolean } | null;
  /** The chat may become a bot's chat (`canBecomeBotChat`); the desktop hides the item otherwise. */
  readonly turnIntoBot: boolean;
  readonly path: boolean;
  readonly archivable: boolean;
}

const inline = (id: string, subactions: MenuAction[]): MenuAction => ({
  id,
  title: "",
  displayInline: true,
  subactions,
});

/** With no group to join, the item asks for a new group's name. */
function threadGroupActions(
  { grouped, joinable }: NonNullable<SidebarThreadMenuInput["threadGroups"]>,
  resolve: MessageResolver,
): MenuAction[] {
  const title = grouped
    ? resolve(msg({ context: "submenu, moves a thread into another thread group" })`Move to group`)
    : resolve(msg({ context: "submenu, adds a thread to a thread group" })`Add to group`);
  return [
    joinable.length === 0
      ? { id: "group:new", title: `${title}…`, image: "list.bullet.indent" }
      : {
          id: "group-menu",
          title,
          image: "list.bullet.indent",
          subactions: [
            ...joinable.map((group) => ({ id: `group:join:${group.id}`, title: group.name })),
            { id: "group:new", title: resolve(msg("New group…")), image: "plus" },
          ],
        },
    ...(grouped
      ? [{ id: "group:remove", title: resolve(msg("Remove from group")), image: "minus" }]
      : []),
  ];
}

/**
 * A thread row's long-press menu: the desktop sidebar's thread menu (`threadActionMenu.logic.ts`)
 * in its order and words, except for Find in thread.
 */
export function sidebarThreadMenuActions(
  input: SidebarThreadMenuInput,
  resolve: MessageResolver = mSource,
): MenuAction[] {
  const top: MenuAction[] = [
    ...(input.branch
      ? [
          {
            id: "new-thread-on-branch",
            title: resolve(msg`New thread on ${{ branch: input.branch }}`),
            image: "square.and.pencil",
          },
        ]
      : []),
    ...(input.pinned === null
      ? []
      : [
          input.pinned
            ? { id: "unpin", title: resolve(msg("Unpin thread")), image: "pin.slash" }
            : { id: "pin", title: resolve(msg("Pin thread")), image: "pin" },
        ]),
    ...(input.settlement === null
      ? []
      : [
          input.settlement === "settle"
            ? {
                id: "settle",
                title: resolve(msg({ context: "verb, thread action" })`Settle`),
                image: "checkmark",
              }
            : {
                id: "unsettle",
                title: resolve(msg({ context: "verb, thread action" })`Un-settle`),
                image: "arrow.uturn.backward",
              },
        ]),
    ...(input.snooze === "wake"
      ? [{ id: "unsnooze", title: resolve(msg("Wake thread")), image: "clock" }]
      : input.snooze
        ? [
            {
              id: "snooze",
              title: resolve(msg({ context: "verb, thread action" })`Snooze`),
              image: "clock",
              subactions: [...input.snooze],
            },
          ]
        : []),
  ];
  const thread: MenuAction[] = [
    { id: "rename", title: resolve(msg("Rename thread")), image: "pencil" },
    ...(input.regenerateTitle
      ? [
          {
            id: "regenerate-title",
            title:
              input.regenerateTitle === "running"
                ? resolve(msg("Regenerating…"))
                : resolve(msg("Regenerate title")),
            image: "arrow.clockwise",
            attributes: { disabled: input.regenerateTitle === "running" },
          },
        ]
      : []),
    ...(input.markUnread
      ? [{ id: "mark-unread", title: resolve(msg("Mark unread")), image: "envelope.badge" }]
      : []),
    ...(input.shareWithGuest
      ? [{ id: "share-guest", title: resolve(msg("Share with guest")), image: "person.badge.plus" }]
      : []),
    ...(input.filter === null
      ? []
      : [
          input.filter === "all"
            ? { id: "show-all-projects", title: resolve(msg("Show all projects")), image: "folder" }
            : {
                id: "filter-project",
                title: resolve(msg`Filter by ${{ project: input.filter.project }}`),
                image: "folder",
              },
        ]),
    ...(input.threadGroups ? threadGroupActions(input.threadGroups, resolve) : []),
    ...(input.turnIntoProject
      ? [
          {
            id: "turn-into-project",
            title: resolve(msg("Turn into project")),
            image: "folder.badge.plus",
            attributes: { disabled: !input.turnIntoProject.enabled },
          },
        ]
      : []),
  ];
  // As the desktop: opens the bot sheet, which adopts this chat as the new bot's chat.
  const feature: MenuAction[] = input.turnIntoBot
    ? [{ id: "turn-into-bot", title: resolve(msg("Turn into bot")), image: "face.smiling" }]
    : [];
  const copy: MenuAction[] = [
    {
      id: "copy",
      title: resolve(msg({ context: "menu with things to copy" })`Copy`),
      image: "doc.on.doc",
      subactions: [
        ...(input.path ? [{ id: "copy-path", title: resolve(msg("Path")), image: "folder" }] : []),
        ...(input.branch
          ? [{ id: "copy-branch", title: resolve(msg("Branch")), image: "arrow.triangle.branch" }]
          : []),
        { id: "copy-thread", title: resolve(msg("Thread")), image: "text.bubble" },
        { id: "copy-thread-id", title: resolve(msg("Thread ID")), image: "number" },
      ],
    },
    { id: "project-settings", title: resolve(msg("Project settings")), image: "gearshape" },
  ];
  const end: MenuAction[] = [
    {
      id: "archive",
      title: resolve(msg("Archive thread")),
      image: "archivebox",
      attributes: { disabled: !input.archivable },
    },
    {
      id: "delete",
      title: resolve(msg({ context: "verb, thread action" })`Delete`),
      image: "trash",
      attributes: { destructive: true },
    },
  ];
  return [
    ...(top.length > 0 ? [inline("top", top)] : []),
    inline("thread", thread),
    ...(feature.length > 0 ? [inline("feature", feature)] : []),
    inline("copy", copy),
    inline("end", end),
  ];
}
