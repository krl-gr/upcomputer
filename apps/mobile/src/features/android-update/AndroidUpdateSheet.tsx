import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { Button } from "../../components/ui/Button";
import { FitSheet } from "../../components/ui/FitSheet";
import {
  cancelAndroidUpdateDownload,
  postponeAndroidUpdate,
  useAndroidUpdate,
} from "./android-update-store";
import { UpdateLead, UpdatePrimaryAction } from "./UpdatePromptParts";

/**
 * The optional update: a bottom sheet with the new version, one button and "Later". It never
 * blocks the app; a download carries on when the sheet is swiped away.
 */
export function AndroidUpdateSheet() {
  const gt = useGT();
  const navigation = useNavigation();
  const update = useAndroidUpdate();
  const later = () => {
    postponeAndroidUpdate();
    navigation.goBack();
  };

  return (
    <FitSheet
      header={null}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-7 px-6 pt-3"
    >
      <View className="h-1 w-8 self-center rounded-full bg-foreground/20" />
      <UpdateLead update={update} iconSize={72} />
      <View className="gap-1">
        <UpdatePrimaryAction update={update} />
        {update.phase === "downloading" ? (
          <Button label={gt`Cancel`} tone="text" fullWidth onPress={cancelAndroidUpdateDownload} />
        ) : update.phase === "installing" ? (
          <View className="min-h-[48px]" />
        ) : (
          <Button label={gt`Later`} tone="text" fullWidth onPress={later} />
        )}
      </View>
    </FitSheet>
  );
}
