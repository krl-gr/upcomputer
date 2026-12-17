import { useGT } from "gt-react-native";
import { useEffect } from "react";
import { BackHandler, Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { type AndroidUpdateState, useAndroidUpdate } from "./android-update-store";
import { UpdateLead, UpdatePrimaryAction } from "./UpdatePromptParts";

/**
 * The required update: the app is too old for the computer it talks to, so this covers the whole
 * app until it is updated. One line of why and one button; there is no way around it.
 */
export function AndroidUpdateRequiredScreen() {
  const update = useAndroidUpdate();
  if (Platform.OS !== "android" || !update.enabled || !update.required) return null;
  return <RequiredScreen update={update} />;
}

function RequiredScreen(props: { readonly update: AndroidUpdateState }) {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const { update } = props;
  const release = update.release;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Back must leave the app here, not move the screens hidden under this one
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, []);

  return (
    <View
      accessibilityViewIsModal
      className="absolute inset-0 items-center bg-screen px-6"
      style={{ paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 16) + 8 }}
    >
      <View className="w-full max-w-[420px] flex-1">
        <View className="flex-1 justify-center pb-6">
          <UpdateLead update={update} iconSize={88} twoLineDetail />
        </View>
        <View className="gap-3">
          <UpdatePrimaryAction update={update} />
          <Text
            textRole="footnote"
            className="text-center text-foreground-muted"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {release
              ? gt`Version ${{ version: release.version }} · ${{ size: release.sizeMb }} MB`
              : " "}
          </Text>
        </View>
      </View>
    </View>
  );
}
