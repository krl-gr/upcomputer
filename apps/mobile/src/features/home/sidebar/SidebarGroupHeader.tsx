import { useGT } from "gt-react-native";
import { Platform, Pressable, View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon, type UpIconName } from "../../../components/up-icons/UpIcon";
import { cn } from "../../../lib/cn";
import { trackedPress } from "../../observability/uiAnalytics";

export interface SidebarGroupAction {
  readonly icon: UpIconName;
  readonly label: string;
  readonly onPress: () => void;
  /** A code-shaped name that tap analytics reports for the button. */
  readonly track: string;
}

/**
 * A desktop sidebar group's header as an accordion: its name, the pick a closed group still
 * applies ("Projects · Acme"), the chevron, and its button, a bare glyph with a finger-sized target.
 */
export function SidebarGroupHeader(props: {
  readonly title: string;
  readonly open: boolean;
  readonly pick?: string | null;
  readonly action?: SidebarGroupAction;
  readonly onToggle: () => void;
}) {
  const gt = useGT();
  const title = !props.open && props.pick ? `${props.title} · ${props.pick}` : props.title;
  return (
    <View className="min-h-[52px] flex-row items-center gap-2 pl-5 pr-3 pt-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: props.open }}
        accessibilityLabel={title}
        accessibilityHint={props.open ? gt`Hides the group` : gt`Shows the group`}
        onPress={props.onToggle}
        hitSlop={8}
        className={cn(
          "min-w-0 flex-1 flex-row items-center gap-1.5 py-2",
          Platform.OS !== "android" && "active:opacity-60",
        )}
      >
        <Text
          className="shrink text-base font-t3-medium text-foreground-tertiary"
          numberOfLines={1}
        >
          {title}
        </Text>
        <UpIcon
          name={props.open ? "chevron-down" : "chevron-right"}
          size={17}
          tintColorClassName="accent-icon-muted"
        />
      </Pressable>
      {props.action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={props.action.label}
          onPress={trackedPress("button", props.action.track, props.action.onPress)}
          hitSlop={6}
          android_ripple={{ borderless: true, radius: 22 }}
          className={cn(
            Platform.OS === "android" ? "size-12" : "size-11 active:opacity-60",
            "items-center justify-center",
          )}
        >
          <UpIcon name={props.action.icon} size={21} tintColorClassName="accent-icon" />
        </Pressable>
      ) : null}
    </View>
  );
}
