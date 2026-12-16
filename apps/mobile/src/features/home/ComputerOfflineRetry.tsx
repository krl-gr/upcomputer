import { use } from "react";
import { Platform, Pressable } from "react-native";
import { useGT } from "gt-react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import { ComputerOfflineContext } from "./computerOffline";

/** Retry beside a header's "Computer offline" status; nothing otherwise. */
export function ComputerOfflineRetry(props: { readonly size: "navbar" | "pageTitle" }) {
  const offline = use(ComputerOfflineContext);
  const gt = useGT();
  const { scale } = useAndroidControlSizing();
  if (offline === null) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`Retry`}
      hitSlop={8}
      onPress={offline.retry}
      style={{ flexShrink: 0, marginLeft: (Platform.OS === "android" ? 12 : 10) * scale }}
    >
      <Text
        className="font-t3-bold text-primary-text"
        numberOfLines={1}
        style={{ fontSize: (props.size === "pageTitle" ? 20 : 16) * scale }}
      >
        {gt`Retry`}
      </Text>
    </Pressable>
  );
}
