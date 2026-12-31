import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  resolveThreadListSnoozePresets,
  type resolveThreadListSwipeActions,
  resolveThreadSwipeButtons,
  threadListMinute,
  type ThreadSwipePreferences,
} from "@t3tools/client-runtime/state/thread-list";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";
import type { SnoozePresetSetting } from "@t3tools/contracts/settings";
import { useGT, useMessages } from "gt-react-native";
import { useCallback, useMemo } from "react";

import * as Dialog from "../../components/ui/Dialog";

export function useSnoozeMenuItems(snoozePresets: ReadonlyArray<SnoozePreset>) {
  const gt = useGT();
  const snoozeMenuItems = useCallback(
    (presets: typeof snoozePresets) => [
      ...presets.map((preset) => ({
        id: `snooze:${preset.id}`,
        title: preset.label,
        subtitle: preset.whenLabel,
      })),
      { id: "snooze:custom", title: gt({ context: "custom snooze time" })`Custom…`, subtitle: "" },
    ],
    [gt],
  );
  const snoozePresetActions = useMemo(
    () => snoozeMenuItems(snoozePresets),
    [snoozeMenuItems, snoozePresets],
  );
  return { snoozeMenuItems, snoozePresetActions };
}

export function useThreadSwipeButtons(
  input: {
    readonly thread: EnvironmentThreadShell;
    readonly swipeActions: ReturnType<typeof resolveThreadListSwipeActions>;
    readonly threadSwipes: ThreadSwipePreferences | undefined;
    readonly canOperateThread: boolean;
    readonly pinningSupported: boolean;
    readonly snoozePresetSettings: ReadonlyArray<SnoozePresetSetting> | undefined;
    readonly handleMenuAction: (
      event: { nativeEvent: { event: string } },
      presets?: ReadonlyArray<SnoozePreset>,
    ) => void;
  } & ReturnType<typeof useSnoozeMenuItems>,
) {
  const gt = useGT();
  const m = useMessages();
  const {
    thread,
    swipeActions,
    threadSwipes,
    canOperateThread,
    pinningSupported,
    snoozePresetSettings,
    snoozeMenuItems,
    snoozePresetActions,
    handleMenuAction,
  } = input;
  const resolvedButtons = resolveThreadSwipeButtons(
    swipeActions,
    threadSwipes,
    thread,
    canOperateThread,
    pinningSupported,
  );
  // Archive needs the server, unlike the Settle it stands in for; Snooze still works offline.
  const offered = (id: typeof resolvedButtons.primary) =>
    id === "archive" && !canOperateThread ? null : id;
  const buttons = {
    primary: offered(resolvedButtons.primary),
    secondary: offered(resolvedButtons.secondary),
  };
  function swipeButton(id: typeof buttons.primary) {
    if (id === null) return null;
    const onPress = () => handleMenuAction({ nativeEvent: { event: id } });
    if (id === "archive")
      return {
        accessibilityLabel: gt`Archive ${{ title: thread.title }}`,
        icon: "archivebox" as const,
        label: gt({ context: "verb, thread action" })`Archive`,
        onPress,
      };
    if (id === "unsnooze")
      return {
        accessibilityLabel: gt`Wake ${{ title: thread.title }} now`,
        icon: "clock" as const,
        label: gt({ context: "verb, thread action" })`Wake`,
        onPress,
      };
    if (id === "unsettle")
      return {
        accessibilityLabel: gt`Un-settle ${{ title: thread.title }}`,
        icon: "arrow.uturn.backward" as const,
        label: gt({ context: "verb, thread action" })`Un-settle`,
        onPress,
      };
    if (id === "settle")
      return {
        accessibilityLabel: gt`Settle ${{ title: thread.title }}`,
        icon: "checkmark" as const,
        label: gt({ context: "verb, thread action" })`Settle`,
        onPress,
      };
    if (id === "snooze") {
      const title = gt`Snooze until`;
      return {
        accessibilityLabel: gt`Choose when to snooze ${{ title: thread.title }}`,
        icon: "clock" as const,
        label: gt({ context: "verb, thread action" })`Snooze`,
        menu: { actions: snoozePresetActions, onPressAction: handleMenuAction, title },
        onPress: () => {
          // A screen reader gets here without the touch that brings the row's snooze times up to date.
          const presets = resolveThreadListSnoozePresets(
            {
              secondary: swipeActions.secondary,
              now: threadListMinute(new Date().toISOString()),
              presets: snoozePresetSettings,
            },
            m,
          );
          return Dialog.choose(
            title,
            snoozeMenuItems(presets).map((item) => ({
              text: [item.title, item.subtitle].filter(Boolean).join(" · "),
              onPress: () => handleMenuAction({ nativeEvent: { event: item.id } }, presets),
            })),
          );
        },
      };
    }
    const [label, icon] =
      id === "pin"
        ? ([gt({ context: "verb, thread action" })`Pin`, "pin"] as const)
        : id === "unpin"
          ? ([gt({ context: "verb, thread action" })`Unpin`, "pin.slash"] as const)
          : id === "copy-thread"
            ? ([gt`Copy`, "text.bubble"] as const)
            : ([
                gt({ context: "short swipe button to mark a thread unread" })`Unread`,
                "envelope.badge",
              ] as const);
    const name =
      id === "copy-thread" ? gt`Copy thread` : id === "mark-unread" ? gt`Mark unread` : label;
    return {
      label,
      icon,
      accessibilityLabel: `${name}, ${thread.title}`,
      onPress,
    };
  }
  const primaryAction = swipeButton(buttons.primary ?? buttons.secondary);
  const secondaryAction = buttons.primary === null ? null : swipeButton(buttons.secondary);
  return { buttons, primaryAction, secondaryAction };
}
