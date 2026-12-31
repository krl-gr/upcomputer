import { useLayoutEffect, useState } from "react";
import { Platform, Switch } from "react-native";

import { DEFAULT_MOBILE_THEME_ID } from "../../lib/mobileTheme";
import { NativeSwitch } from "./NativeSwitch";
import type { ThemedSwitchProps } from "./NativeSwitch.types";
import { useControlTheme } from "./useControlTheme";

export type { ThemedSwitchProps } from "./NativeSwitch.types";

export function ThemedSwitch(props: ThemedSwitchProps) {
  if (Platform.OS === "android") {
    return <NativeSwitch {...props} />;
  }

  return <IosSwitch {...props} />;
}

/**
 * A list re-renders its rows one commit after its data changed. In the first one React Native's
 * Switch still has the old value, so it sends the native switch back, and that can land after the
 * new value. Keeping the picked value for that commit leaves nothing to send back.
 */
function IosSwitch(props: ThemedSwitchProps) {
  const { themeId } = useControlTheme();
  const [picked, setPicked] = useState<{ readonly value: boolean } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- ends the picked value once its commit reached the native switch, so a refused change shows
  useLayoutEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- The next commit must take the caller's value again.
    if (picked !== null) setPicked(null);
  }, [picked]);
  const value = picked?.value ?? props.value;
  return (
    <Switch
      {...props}
      value={value}
      onValueChange={(value) => {
        setPicked({ value });
        void props.onValueChange?.(value);
      }}
      ios_backgroundColorClassName="accent-switch-inactive-track"
      trackColorOffClassName="accent-switch-inactive-track"
      trackColorOnClassName="accent-switch-active-track"
      // The ink track is near white in dark, where the system's white thumb would vanish.
      thumbColorClassName={
        value && themeId === DEFAULT_MOBILE_THEME_ID ? "accent-switch-active-thumb" : undefined
      }
    />
  );
}
