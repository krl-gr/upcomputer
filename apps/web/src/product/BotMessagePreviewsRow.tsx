import { useGT } from "gt-react";

import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { useBotMessagePreviews } from "./botRowLayout";
import { WEB_PRODUCT } from "./productEntry";

/** Appearance: the switch for two-line bot rows in the sidebar. */
export function BotMessagePreviewsRow() {
  const gt = useGT();
  const setting = useSearchableSetting()("bot-message-previews");
  const [shown, setShown] = useBotMessagePreviews();
  // Bots come with the Tasks feature; a build without it has no bot rows.
  if (!WEB_PRODUCT.navigation.some((item) => item.id === "tasks")) return null;
  return (
    <SettingsRow
      {...setting}
      description={gt`Give each bot in the sidebar a second line with its last message and task runs.`}
      resetAction={
        shown ? (
          <SettingResetButton
            ariaLabel={gt`Reset bot message previews to default`}
            onClick={() => setShown(false)}
          />
        ) : null
      }
      control={
        <Switch
          checked={shown}
          onCheckedChange={(checked) => setShown(Boolean(checked))}
          aria-label={gt`Bot message previews`}
        />
      }
    />
  );
}
