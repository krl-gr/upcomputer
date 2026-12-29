import type { MenuAction } from "@react-native-menu/menu";
import type { ThreadGroupDestination } from "@t3tools/client-runtime/state/thread-groups";
import { mSource, msg } from "gt-react-native";

import type { MessageResolver } from "../../../i18n/messages";

export interface SidebarThreadGroupMenuInput {
  readonly destinations: ReadonlyArray<ThreadGroupDestination>;
  /** Null where the section has no pins to change. */
  readonly pinned: boolean | null;
  readonly canPin: boolean;
  /** The snooze presets to offer, or "wake" for a snoozed group. */
  readonly snooze: ReadonlyArray<MenuAction> | "wake";
  readonly canSnooze: boolean;
  /** Null on machines without settled threads, where the group is archived instead. */
  readonly settled: boolean | null;
  readonly canSettle: boolean;
  readonly canEdit: boolean;
}

const NEW_THREAD_PREFIX = "new-thread:";

/** The destination a New thread choice names, or undefined for any other choice. */
export function newThreadDestination(
  event: string,
  destinations: ReadonlyArray<ThreadGroupDestination>,
) {
  if (event === "new-thread") return destinations[0];
  return event.startsWith(NEW_THREAD_PREFIX)
    ? destinations[Number(event.slice(NEW_THREAD_PREFIX.length))]
    : undefined;
}

export function sidebarThreadGroupMenuActions(
  input: SidebarThreadGroupMenuInput,
  resolve: MessageResolver = mSource,
): MenuAction[] {
  const { destinations } = input;
  return [
    { id: "open", title: resolve(msg("Open group")), image: "folder" },
    {
      id: "new-thread",
      title: resolve(msg("New thread in group")),
      image: "square.and.pencil",
      attributes: { disabled: destinations.length === 0 },
      ...(destinations.length > 1
        ? {
            subactions: destinations.map((destination, index) => ({
              id: `${NEW_THREAD_PREFIX}${index}`,
              title: destination.projectLabel,
              ...(destination.environmentLabel === null
                ? {}
                : { subtitle: destination.environmentLabel }),
            })),
          }
        : {}),
    },
    ...(input.pinned === null
      ? []
      : [
          {
            id: input.pinned ? "unpin" : "pin",
            title: input.pinned ? resolve(msg("Unpin group")) : resolve(msg("Pin group")),
            image: input.pinned ? "pin.slash" : "pin",
            attributes: { disabled: !input.canPin },
          },
        ]),
    input.snooze === "wake"
      ? {
          id: "wake",
          title: resolve(msg("Wake group")),
          image: "clock",
          attributes: { disabled: !input.canSnooze },
        }
      : {
          id: "snooze",
          title: resolve(msg("Snooze group")),
          image: "clock",
          attributes: { disabled: !input.canSnooze },
          // Native submenus do not inherit the parent's disabled state.
          subactions: input.snooze.map((action) => ({
            ...action,
            attributes: { disabled: !input.canSnooze },
          })),
        },
    input.settled === null
      ? {
          id: "archive",
          title: resolve(msg("Archive group")),
          image: "archivebox",
          attributes: { disabled: !input.canEdit },
        }
      : {
          id: "settle",
          title: input.settled ? resolve(msg("Reopen group")) : resolve(msg("Settle group")),
          image: input.settled ? "arrow.uturn.backward" : "checkmark",
          attributes: { disabled: !input.canSettle },
        },
    {
      id: "edit",
      title: resolve(msg("Edit group")),
      image: "pencil",
      attributes: { disabled: !input.canEdit },
    },
    {
      id: "ungroup",
      title: resolve(msg("Ungroup threads")),
      image: "list.bullet.indent",
      attributes: { disabled: !input.canEdit, destructive: true },
    },
  ];
}
