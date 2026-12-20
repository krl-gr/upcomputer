import { useGT } from "gt-react-native";
import { Platform, Pressable } from "react-native";

import { UpIcon } from "../../../components/up-icons/UpIcon";
import { BOT_CHAT_TOP_CONTROL_HEIGHT } from "./botChatChrome";
import { ChromeCapsule } from "./ChromeCapsule";

const SIZE = Platform.OS === "android" ? BOT_CHAT_TOP_CONTROL_HEIGHT : 44;
const ROUND_SHAPE = {
  width: SIZE,
  height: SIZE,
  borderRadius: SIZE / 2,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * Back to the list, in the top left corner of a phone bot chat's Chat tab: a chevron on the
 * iPhone, an arrow on Android, each the platform's own Back. A panel tab has none: the edge
 * swipe and Android's Back take it to the Chat tab.
 */
export function BotChatBackButton(props: { readonly onPress: () => void }) {
  const gt = useGT();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`Back to the list`}
      onPress={props.onPress}
      hitSlop={4}
      className="active:opacity-60"
    >
      <ChromeCapsule style={ROUND_SHAPE} fallbackClassName="bg-subtle" isInteractive>
        <UpIcon
          name={Platform.OS === "android" ? "arrow-left" : "chevron-left"}
          size={Platform.OS === "android" ? 22 : 20}
          tintColorClassName="accent-icon"
        />
      </ChromeCapsule>
    </Pressable>
  );
}
