import { useGT } from "gt-react-native";

import { setPreviewPillsShown, usePreviewPillsShown } from "../threads/previewPills";
import {
  setPromptSuggestionsShown,
  usePromptSuggestionsShown,
} from "../threads/promptSuggestionsShown";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

/** The phone's own switches for what its composer shows; the computer's settings stay as they are. */
export function ComposerSettingsSection() {
  const gt = useGT();
  const promptSuggestions = usePromptSuggestionsShown();
  const previewPills = usePreviewPillsShown();
  return (
    <SettingsSection title={gt({ context: "settings section for the message composer" })`Composer`}>
      <SettingsSwitchRow
        label={gt`Show prompt suggestions`}
        subtitle={gt`Offer the computer's suggested next prompt in the composer on this device.`}
        value={promptSuggestions}
        onValueChange={setPromptSuggestionsShown}
      />
      <SettingsSwitchRow
        label={gt`Show browser and device buttons`}
        subtitle={gt`Show buttons above the composer that open the chat's live browser tabs and devices.`}
        value={previewPills}
        onValueChange={setPreviewPillsShown}
      />
    </SettingsSection>
  );
}
