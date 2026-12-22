import { useGT } from "gt-react-native";

import {
  setPromptSuggestionsShown,
  usePromptSuggestionsShown,
} from "../threads/promptSuggestionsShown";
import { SettingsSection } from "./components/SettingsSection";
import { SettingsSwitchRow } from "./components/SettingsSwitchRow";

/** The phone's own switch for the suggested next prompt; the computer's setting stays as it is. */
export function PromptSuggestionsSection() {
  const gt = useGT();
  const shown = usePromptSuggestionsShown();
  return (
    <SettingsSection title={gt({ context: "settings section for the message composer" })`Composer`}>
      <SettingsSwitchRow
        label={gt`Show prompt suggestions`}
        subtitle={gt`Offer the computer's suggested next prompt in the composer on this phone.`}
        value={shown}
        onValueChange={setPromptSuggestionsShown}
      />
    </SettingsSection>
  );
}
