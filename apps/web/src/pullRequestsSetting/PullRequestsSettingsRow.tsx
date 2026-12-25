import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { T, useGT } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { updateClientSettings, useClientSettings } from "../hooks/useSettings";
import { isPullRequestsSettingShown } from "../product/productFlags";

/** Settings, General, Sidebar: "Pull requests" turns on upstream's Pull requests page and its entry points. */
export function PullRequestsSettingsRow() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  const enabled = useClientSettings((settings) => settings.pullRequestsEnabled);
  if (!isPullRequestsSettingShown()) return null;
  const setEnabled = (value: boolean) => void updateClientSettings({ pullRequestsEnabled: value });
  return (
    <SettingsRow
      {...searchableSetting("pull-requests-page")}
      description={
        <T>
          Review open pull requests across your projects from a page in the sidebar, and open pull
          request links beside the thread.
        </T>
      }
      resetAction={
        enabled !== DEFAULT_CLIENT_SETTINGS.pullRequestsEnabled ? (
          <SettingResetButton
            ariaLabel={gt`Reset Pull requests to default`}
            onClick={() => setEnabled(DEFAULT_CLIENT_SETTINGS.pullRequestsEnabled)}
          />
        ) : null
      }
      control={
        <Switch
          checked={enabled}
          onCheckedChange={(checked) => setEnabled(Boolean(checked))}
          aria-label={gt`Pull requests`}
        />
      }
    />
  );
}
