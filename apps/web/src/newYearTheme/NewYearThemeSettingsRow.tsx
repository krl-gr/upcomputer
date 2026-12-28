import { DEFAULT_CLIENT_SETTINGS, type NewYearTheme } from "@t3tools/contracts/settings";
import { msg, T, useGT, useMessages, type Msg } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { useClientSettings } from "../hooks/useSettings";
import { setNewYearTheme } from "./newYearTheme";

const LABELS: Record<NewYearTheme, string | Msg> = {
  off: msg({ context: "New Year theme" })`Off`,
  dusk: msg({ context: "New Year theme" })`Dusk`,
  "night-train": msg({ context: "New Year theme" })`Night Train`,
};
const OPTIONS = ["off", "dusk", "night-train"] as const;

/** Settings, Appearance: the same choice as the sidebar's `NewYearThemeCard`. */
export function NewYearThemeSettingsRow() {
  const gt = useGT();
  const m = useMessages();
  const searchableSetting = useSearchableSetting();
  const theme = useClientSettings((settings) => settings.newYearTheme);
  return (
    <SettingsRow
      {...searchableSetting("new-year-theme")}
      description={
        <T>
          A winter scene behind the app, in light and dark. Your own theme comes back when you turn
          it off.
        </T>
      }
      resetAction={
        theme !== DEFAULT_CLIENT_SETTINGS.newYearTheme ? (
          <SettingResetButton
            ariaLabel={gt`Reset New Year theme to default`}
            onClick={() => setNewYearTheme(DEFAULT_CLIENT_SETTINGS.newYearTheme)}
          />
        ) : null
      }
      control={
        <div className="w-full sm:w-40">
          <Select
            value={theme}
            onValueChange={(value) => {
              if (value !== null) setNewYearTheme(value);
            }}
          >
            <SelectTrigger size="sm" className="w-full min-w-0" aria-label={gt`New Year theme`}>
              <SelectValue>{m(LABELS[theme])}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {OPTIONS.map((value) => (
                <SelectItem key={value} value={value}>
                  {m(LABELS[value])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      }
    />
  );
}
