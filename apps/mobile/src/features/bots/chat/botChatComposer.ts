import { useMemo } from "react";
import type { ViewStyle } from "react-native";

import type { ScaledTextRole } from "../../settings/appearance/useScaledTextRole";
import { useBotChatRaisedStyle } from "./botChatSurface";

/** A row of 44dp controls, 7dp around it and the 1dp edge: a 60dp pill. */
const ROOMY_SURFACE: ViewStyle = {
  borderRadius: 30,
  paddingVertical: 7,
  paddingHorizontal: 7,
};

/**
 * The composer of a bot chat on an Android phone, where it floats over the messages: one tall
 * pill on the raised surface, its paperclip and Send in 40dp circles, and larger text. `roomy` is
 * false everywhere else, which keeps the composer's own look.
 */
export function useRoomyBotComposer(roomy: boolean, text: ScaledTextRole) {
  const raisedStyle = useBotChatRaisedStyle();
  const { fontSize, lineHeight } = text;
  const roomyText = useMemo(
    () => ({ fontSize: Math.round(fontSize * 1.125), lineHeight: Math.round(lineHeight * 1.125) }),
    [fontSize, lineHeight],
  );
  if (!roomy) return { text, controlSize: undefined, raisedStyle: undefined, surfaceStyle: null };
  return {
    text: roomyText,
    controlSize: "roomy" as const,
    raisedStyle,
    surfaceStyle: ROOMY_SURFACE,
  };
}
