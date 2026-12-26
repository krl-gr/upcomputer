import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { use, useMemo } from "react";
import { Platform, type ViewStyle } from "react-native";

import type { ScaledTextRole } from "../../settings/appearance/useScaledTextRole";
import { useBotChatChrome } from "./botChatChrome";
import { BotChatPanelContext } from "./botChatPanelContext";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useBotChatRaisedStyle } from "./botChatSurface";
import { useTaskDropState } from "./botChatTaskDrag";
import { BOT_CHAT_COMPOSER_RADIUS } from "./floatingControlLayout";

/** Drawn inside, so nothing moves. */
const ring = (width: number, color: string): ViewStyle["boxShadow"] => [
  { inset: true, offsetX: 0, offsetY: 0, blurRadius: 0, spreadDistance: width, color },
];

/**
 * A row of 44pt controls in a 60pt pill: 8pt around it on iOS, 7dp and the 1dp edge of the
 * raised surface on Android. The ring a dragged task brings is there from the start on iOS, unseen:
 * a clipped view that gets its first shadow moves its children to a new parent, and the message
 * field would lose the keyboard as the task lifts.
 */
const ROOMY_SURFACE: ViewStyle =
  Platform.OS === "android"
    ? { borderRadius: BOT_CHAT_COMPOSER_RADIUS, paddingVertical: 7, paddingHorizontal: 7 }
    : {
        borderRadius: BOT_CHAT_COMPOSER_RADIUS,
        paddingVertical: 8,
        paddingHorizontal: 8,
        boxShadow: ring(1, "transparent"),
      };

/**
 * A phone bot chat's composer floats over the messages: one tall pill, 40pt circles, larger
 * text; glass on iOS, the raised surface on Android. Elsewhere `floats` is false and the look is
 * the composer's own; a chat inside the bot chat's side panel shows none (`hidden`).
 */
export function useRoomyBotComposer(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  text: ScaledTextRole,
) {
  const chrome = useBotChatChrome(environmentId, threadId);
  const floats = chrome !== null;
  const drop = useTaskDropState(chrome?.threadKey ?? "");
  const primary = useAppearancePreferences().themeVariables["--color-primary"];
  // A chat shown in the bot chat's side panel, such as a side chat: the bot's composer covers
  // its own, which would only float up over the panel with the keyboard.
  const hidden = use(BotChatPanelContext) !== null;
  const raisedStyle = useBotChatRaisedStyle();
  const { fontSize, lineHeight } = text;
  const roomyText = useMemo(
    () => ({ fontSize: Math.round(fontSize * 1.125), lineHeight: Math.round(lineHeight * 1.125) }),
    [fontSize, lineHeight],
  );
  if (!floats) {
    return {
      floats,
      hidden,
      text,
      controlSize: undefined,
      raisedStyle: undefined,
      surfaceStyle: null,
    };
  }
  return {
    floats,
    hidden: false,
    text: roomyText,
    controlSize: "roomy" as const,
    raisedStyle: Platform.OS === "android" ? raisedStyle : undefined,
    surfaceStyle: drop === null ? ROOMY_SURFACE : { ...ROOMY_SURFACE, ...dropLook(drop, primary) },
  };
}

/**
 * The composer while a task is dragged in the chat: a hairline ring marks where it can go, and
 * over it the desktop's drop state, a full ring and a tint.
 */
function dropLook(drop: "ready" | "over", primary: string): ViewStyle {
  return drop === "over"
    ? {
        backgroundColor: themeColorWithAlpha(primary, 0.12),
        boxShadow: ring(2, primary),
      }
    : { boxShadow: ring(1, themeColorWithAlpha(primary, 0.55)) };
}
