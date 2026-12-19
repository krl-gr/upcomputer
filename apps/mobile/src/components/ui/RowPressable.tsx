import type { ComponentProps, ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";

import { cn } from "../../lib/cn";
import { useHoverGesture } from "../../lib/useHoverGesture";
import { trackedPress } from "../../features/observability/uiAnalytics";

// iPhones do not emit pointer hover events; skipping Gesture.Hover() avoids mounting a native
// gesture recognizer and overlay View on every touch list row.
const SUPPORTS_POINTER_HOVER = Platform.OS !== "ios" || Platform.isPad;

function HoverableRowPressable({
  children,
  className,
  interactionClassName = "bg-row-hover",
  interactionOpacity = 1,
  ...props
}: Omit<ComponentProps<typeof Pressable>, "children"> & {
  readonly children: ReactNode;
  readonly interactionClassName?: string;
  readonly interactionOpacity?: number;
}) {
  const { hovered, hoverGesture } = useHoverGesture(props.disabled ?? false);
  return (
    <GestureDetector gesture={hoverGesture}>
      <Pressable {...props} className={cn("relative overflow-hidden", className)}>
        {() => (
          <>
            <View
              pointerEvents="none"
              className={cn("absolute inset-0", interactionClassName)}
              style={{ opacity: props.disabled || !hovered ? 0 : interactionOpacity }}
            />
            {children}
          </>
        )}
      </Pressable>
    </GestureDetector>
  );
}

export function RowPressable({
  children,
  className,
  interactionClassName = "bg-row-hover",
  interactionOpacity = 1,
  track,
  onPress,
  ...rest
}: Omit<ComponentProps<typeof Pressable>, "children"> & {
  readonly children: ReactNode;
  readonly interactionClassName?: string;
  readonly interactionOpacity?: number;
  /** A code-shaped name, such as `thread.open`, that tap analytics reports for this row. */
  readonly track?: string;
}) {
  const props = { ...rest, onPress: trackedPress("button", track, onPress ?? undefined) };
  if (!SUPPORTS_POINTER_HOVER) {
    return (
      <Pressable {...props} className={cn("relative overflow-hidden", className)}>
        {children}
      </Pressable>
    );
  }
  return (
    <HoverableRowPressable
      {...props}
      className={className}
      interactionClassName={interactionClassName}
      interactionOpacity={interactionOpacity}
    >
      {children}
    </HoverableRowPressable>
  );
}
