import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { T, useGT } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { updateClientSettings, useClientSettings } from "../hooks/useSettings";
import { isSubagentsSettingShown } from "./subagentsShown";

/** Settings, General, Sidebar: "Subagents" turns on upstream's subagents panel and rows. */
export function SubagentsSettingsRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const enabled = useClientSettings((settings) => settings.subagentsEnabled);
  if (!isSubagentsSettingShown()) return null;
  const setEnabled = (value: boolean) => void updateClientSettings({ subagentsEnabled: value });
  return (
    <SettingsRow
      {...searchableSetting("subagents-ui")}
      description={
        <T>
          Show the subagents a chat starts in the timeline, the side panel, and the sidebar.
          Subagents work the same when this is off.
        </T>
      }
      resetAction={
        enabled !== DEFAULT_CLIENT_SETTINGS.subagentsEnabled ? (
          <SettingResetButton
            ariaLabel={gt`Reset Subagents to default`}
            onClick={() => setEnabled(DEFAULT_CLIENT_SETTINGS.subagentsEnabled)}
          />
        ) : null
      }
      control={
        <Switch
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(Boolean(checked))}
          aria-label={gt`Subagents`}
        />
      }
    />
  );
}
