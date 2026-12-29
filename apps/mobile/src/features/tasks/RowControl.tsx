import type { ReactNode } from "react";
import { Platform, Pressable, useWindowDimensions, type PressableProps } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon, type UpIconName } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { useScaledTextRole } from "../settings/appearance/useScaledTextRole";

/** A row holds several controls, so their labels stop growing where the row would run out. */
const LABEL_MAX_FONT_SCALE = 1.5;

/**
 * A row's small action in iOS's gray capsule style: an icon, and a label or a leading
 * badge where the desktop's button carries one. Menus wrap it as their trigger.
 */
export function RowControl({
  icon,
  label,
  leading,
  picker,
  outlined,
  wide,
  danger,
  tintClassName,
  ...props
}: Omit<PressableProps, "children"> & {
  readonly accessibilityLabel: string;
  readonly icon?: UpIconName;
  readonly label?: string;
  readonly leading?: ReactNode;
  /** A chevron after the label, for a control that opens a picker. */
  readonly picker?: boolean;
  /** The desktop's outline button, where the gray capsule would not show on the surface. */
  readonly outlined?: boolean;
  /** Lets a long label, such as a time zone, take the room it needs. */
  readonly wide?: boolean;
  /** The desktop's destructive button: its label in the danger color. */
  readonly danger?: boolean;
  readonly tintClassName?: string;
}) {
  const { fontScale } = useWindowDimensions();
  const { lineHeight } = useScaledTextRole("footnote");
  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
      {...props}
      className={cn(
        "min-h-8 min-w-8 flex-row items-center justify-center gap-1.5 rounded-full",
        outlined ? "border border-border bg-card" : "bg-subtle",
        wide && "shrink",
        label !== undefined || leading !== undefined ? "px-2.5" : "px-2",
        props.disabled ? "opacity-40" : "active:opacity-60",
      )}
    >
      {leading}
      {icon ? (
        <UpIcon name={icon} size={18} tintColorClassName={tintClassName ?? "accent-icon"} />
      ) : null}
      {label !== undefined ? (
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={LABEL_MAX_FONT_SCALE}
          // Android scales lineHeight by the full font scale, past maxFontSizeMultiplier.
          style={
            Platform.OS === "android" && fontScale > LABEL_MAX_FONT_SCALE
              ? { lineHeight: (lineHeight * LABEL_MAX_FONT_SCALE) / fontScale }
              : undefined
          }
          className={cn(
            "text-sm font-t3-medium tabular-nums",
            wide ? "shrink" : "max-w-[140px]",
            danger ? "text-danger-foreground" : "text-foreground",
          )}
        >
          {label}
        </Text>
      ) : null}
      {picker ? (
        <UpIcon name="chevron-down" size={14} tintColorClassName="accent-icon-muted" />
      ) : null}
    </Pressable>
  );
}
