import { useAtomValue } from "@effect/atom-react";
import {
  botMessagePreviewsAtom,
  botStatusWordsAtom,
  saveMobilePreferences,
  usageLimitsShowUsedAtom,
} from "../../state/preferences";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";
import { useGT } from "gt-react-native";
import { Platform } from "react-native";
import { AndroidNavigationAppearanceSection } from "./appearance/sections/AndroidNavigationAppearanceSection";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SettingsRow } from "./components/SettingsRow";
import { SettingsScreen } from "./components/SettingsScreen";
import { SettingsSection } from "./components/SettingsSection";
import { CodeAppearanceSection } from "./appearance/sections/CodeAppearanceSection";
import { TerminalAppearanceSection } from "./appearance/sections/TerminalAppearanceSection";
import { TextAppearanceSection } from "./appearance/sections/TextAppearanceSection";
import { ThemeAppearanceSection } from "./appearance/sections/ThemeAppearanceSection";
import { ToolCallsAppearanceSection } from "./appearance/sections/ToolCallsAppearanceSection";

export function SettingsAppearanceRouteScreen() {
  const gt = useGT();
  const insets = useSafeAreaInsets();
  const showUsed = useAtomValue(usageLimitsShowUsedAtom);
  const botMessagePreviews = useAtomValue(botMessagePreviewsAtom);
  const botStatusWords = useAtomValue(botStatusWordsAtom);
  const savePreferences = useAtomCommand(saveMobilePreferences);

  return (
    <SettingsScreen title={gt`Appearance`}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-4"
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 18) + 18,
        }}
      >
        <ThemeAppearanceSection />
        {Platform.OS === "android" ? <AndroidNavigationAppearanceSection /> : null}
        <TextAppearanceSection />
        <TerminalAppearanceSection />
        <CodeAppearanceSection />
        <ToolCallsAppearanceSection />
        <SettingsSection>
          <SettingsSwitchRow
            label={gt`Show usage consumed`}
            subtitle={gt`Fill usage limit bars from 0% to 100% used instead of draining the remaining allowance.`}
            disabled={showUsed === null}
            value={showUsed === true}
            onValueChange={(value) => void savePreferences({ usageLimitsShowUsed: value })}
          />
          <SettingsRow icon="text.alignleft" label={gt`Thread rows`} target="SettingsThreadRows" />
          <SettingsSwitchRow
            label={gt`Bot message previews`}
            subtitle={gt`Give each bot in Chats a second line with its last message and task runs.`}
            disabled={botMessagePreviews === null}
            value={botMessagePreviews === true}
            onValueChange={(value) => void savePreferences({ botMessagePreviews: value })}
          />
          <SettingsSwitchRow
            label={gt`Status words on bot rows`}
            subtitle={gt`Say what each bot in Chats is doing, such as Working or Completed, next to its name.`}
            disabled={botStatusWords === null}
            value={botStatusWords === true}
            onValueChange={(value) => void savePreferences({ botStatusWords: value })}
          />
        </SettingsSection>
      </ScrollView>
    </SettingsScreen>
  );
}
