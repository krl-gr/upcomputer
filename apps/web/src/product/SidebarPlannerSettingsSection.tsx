import { useGT, useMessages } from "gt-react";

import {
  SettingResetButton,
  SettingsRow,
  SettingsSection,
} from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import { Switch } from "../components/ui/switch";
import { PLANNER_NAVIGATION, usePlannerShownInSidebar } from "./sidebarPlannerVisibility";

/** Appearance: the switch for the Planner's row in the sidebar. Its page and panel stay either way. */
export function SidebarPlannerSettingsSection() {
  const gt = useGT();
  const m = useMessages();
  const section = useSearchableSetting()("sidebar-planner");
  const [shown, setShown] = usePlannerShownInSidebar();
  if (PLANNER_NAVIGATION === undefined) return null;
  return (
    <SettingsSection id={section.id} title={section.title}>
      <SettingsRow
        title={m(PLANNER_NAVIGATION.label)}
        description={gt`Show the Planner above Tasks in the left sidebar. When it is off, open the Planner from the side panel.`}
        resetAction={
          shown ? (
            <SettingResetButton
              ariaLabel={gt`Reset Planner in the sidebar to default`}
              onClick={() => setShown(false)}
            />
          ) : null
        }
        control={
          <Switch
            checked={shown}
            onCheckedChange={(checked) => setShown(Boolean(checked))}
            aria-label={gt`Show Planner in the sidebar`}
          />
        }
      />
    </SettingsSection>
  );
}
