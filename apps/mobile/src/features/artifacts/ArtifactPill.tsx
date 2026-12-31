import type { ReactNode } from "react";
import { Pressable, View, type StyleProp, type ViewStyle } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useBotChatRaisedStyle } from "../bots/chat/botChatSurface";

/** The size of the viewer's floating controls: the round menu button, and pills as tall. */
export const ARTIFACT_CONTROL_HEIGHT = 44;

const PILL = {
  height: ARTIFACT_CONTROL_HEIGHT,
  borderRadius: ARTIFACT_CONTROL_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
  paddingHorizontal: 6,
  // A guest's name may be long: it ends in dots, and the buttons after it stay on screen.
  flexShrink: 1,
} as const;

/** The surface of a control over the page: solid, since glass takes on any page and hides its text. */
export function ArtifactCapsule(props: {
  readonly style: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  const raised = useBotChatRaisedStyle();
  return <View style={[raised, props.style]}>{props.children}</View>;
}

/** A temporary state of the viewer beside its menu button, with the way out of it. */
export function ArtifactPill(props: { readonly children: ReactNode }) {
  return <ArtifactCapsule style={PILL}>{props.children}</ArtifactCapsule>;
}

export function ArtifactPillText(props: {
  readonly children: ReactNode;
  readonly muted?: boolean;
  readonly accessibilityLabel?: string;
}) {
  return (
    <Text
      numberOfLines={1}
      accessibilityLabel={props.accessibilityLabel}
      className={
        props.muted
          ? "px-2.5 text-[15px] text-foreground-muted"
          : "shrink px-2 text-[15px] tabular-nums text-foreground"
      }
    >
      {props.children}
    </Text>
  );
}

export function ArtifactPillButton(props: {
  readonly label: string;
  readonly accessibilityLabel?: string;
  /** Names the state as well: only the way out of it stands out. */
  readonly plain?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      className="h-full justify-center px-2 active:opacity-60"
    >
      <Text
        numberOfLines={1}
        className={
          props.plain
            ? "text-[15px] font-t3-medium tabular-nums text-foreground"
            : "text-[15px] font-t3-semibold text-primary-text"
        }
      >
        {props.label}
      </Text>
    </Pressable>
  );
}

export function ArtifactPillDot() {
  return <View className="size-[3px] rounded-full bg-foreground/40" />;
}
