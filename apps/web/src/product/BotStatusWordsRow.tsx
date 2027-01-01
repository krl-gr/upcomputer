import { useGT } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { useBotStatusWords } from "./botRowLayout";
import { WEB_PRODUCT } from "./productEntry";

/** Appearance: the switch for the status named on the sidebar's bot rows. */
export function BotStatusWordsRow() {
  const gt = useGT();
  const setting = useSearchableSetting()("bot-status-words");
  const [shown, setShown] = useBotStatusWords();
  // Bots come with the Tasks feature; a build without it has no bot rows.
  if (!WEB_PRODUCT.navigation.some((item) => item.id === "tasks")) return null;
  return (
    <SettingsRow
      {...setting}
      description={gt`Say what each bot in the sidebar is doing, such as Working or Completed, next to its name.`}
      resetAction={
        shown ? null : (
          <SettingResetButton
            ariaLabel={gt`Reset status words on bot rows to default`}
            onClick={() => setShown(true)}
          />
        )
      }
      control={
        <Switch
          checked={shown}
          onCheckedChange={(checked) => setShown(Boolean(checked))}
          aria-label={gt`Status words on bot rows`}
        />
      }
    />
  );
}
