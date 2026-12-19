import { trackedPress } from "../../features/observability/uiAnalytics";

/**
 * An iOS `Menu` that opens on a long press takes over its trigger's press and drops it when the
 * press opened the menu. A named trigger, a shared control with a `track`, would count the tap
 * before `Menu` decides, so its clone gets `track: null`, which stops that count, and the tap is
 * counted here instead, only when the trigger's own press runs. Other triggers are left alone.
 */
export function longPressMenuTrigger<Args extends unknown[]>(trigger: {
  readonly track?: string | null;
  readonly onPress?: ((...args: Args) => void) | null;
}): {
  readonly props: { readonly track?: null };
  readonly onPress: ((...args: Args) => void) | undefined;
} {
  const onPress = trigger.onPress ?? undefined;
  if (typeof trigger.track !== "string") return { props: {}, onPress };
  return { props: { track: null }, onPress: trackedPress("button", trigger.track, onPress) };
}
