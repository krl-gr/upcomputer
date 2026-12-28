import { T, useGT } from "gt-react";
import { SnowflakeIcon, XIcon } from "lucide-react";
import { useRef } from "react";

import { Switch } from "../components/ui/switch";
import { Toggle, ToggleGroup } from "../components/ui/toggle-group";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import {
  updateClientSettings,
  useClientSettings,
  useClientSettingsHydrated,
} from "../hooks/useSettings";
import { cn } from "../lib/utils";
import {
  SIDEBAR_ACTION_BUTTON,
  SIDEBAR_CARD,
  SIDEBAR_CARD_TITLE,
  SIDEBAR_ROW_HEIGHT,
} from "../sidebarMetrics/sidebarMetrics";
import { setNewYearTheme } from "./newYearTheme";

/**
 * Above the sidebar's footer buttons: turns the New Year theme on and picks its scene. Closing the
 * card hides it for good and leaves the theme as it is; Settings, Appearance has the same choice.
 */
export function NewYearThemeCard() {
  const gt = useGT();
  const hydrated = useClientSettingsHydrated();
  const theme = useClientSettings((settings) => settings.newYearTheme);
  const dismissed = useClientSettings((settings) => settings.newYearCardDismissed);
  const card = useRef<HTMLElement>(null);
  if (!hydrated || dismissed) return null;

  const dismiss = () => {
    // To Settings, where the choice still is. Lost focus would go to Search.
    card.current
      ?.closest('[data-sidebar="footer"]')
      ?.querySelector<HTMLElement>('[data-track="sidebar.settings"]')
      ?.focus();
    void updateClientSettings({ newYearCardDismissed: true });
  };

  return (
    <section
      ref={card}
      aria-label={gt`New Year theme`}
      data-new-year-card={theme}
      className={cn(
        SIDEBAR_CARD,
        "grid shrink-0 grid-cols-1 p-0.75 transition-[opacity,translate] duration-180 ease-drawer starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none",
      )}
    >
      <div className={cn("flex items-center gap-2 px-1", SIDEBAR_ROW_HEIGHT)}>
        <SnowflakeIcon
          aria-hidden
          className="size-4 shrink-0 text-sidebar-muted-foreground @max-[13rem]:hidden"
        />
        <span className={SIDEBAR_CARD_TITLE}>
          <span className="@max-[13rem]:hidden">{gt`New Year theme`}</span>
          <span className="@min-[13rem]:hidden">
            {gt({ context: "New Year theme, short for a narrow sidebar" })`New Year`}
          </span>
        </span>
        <Switch
          size="sm"
          checked={theme !== "off"}
          aria-label={gt`New Year theme`}
          data-track="new_year_theme.toggle"
          onCheckedChange={(on) => setNewYearTheme(on ? "dusk" : "off")}
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={gt`Hide New Year theme card`}
                data-track="new_year_theme.dismiss"
                className={SIDEBAR_ACTION_BUTTON}
                onClick={dismiss}
              />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipPopup side="right" sideOffset={16}>
            <T>Later in Settings, Appearance</T>
          </TooltipPopup>
        </Tooltip>
      </div>
      {theme === "off" ? null : (
        <div className="p-1">
          <ToggleGroup
            aria-label={gt`New Year scene`}
            className="w-full @max-[13rem]:flex-col"
            value={[theme]}
            onValueChange={([next]) => {
              // Pressing the scene in use keeps it.
              if (next === "dusk" || next === "night-train") setNewYearTheme(next);
            }}
          >
            <Toggle value="dusk" className="min-w-0 flex-1" data-track="new_year_theme.dusk">
              <span className="truncate">{gt({ context: "New Year theme" })`Dusk`}</span>
            </Toggle>
            <Toggle
              value="night-train"
              className="min-w-0 flex-1"
              data-track="new_year_theme.night_train"
            >
              <span className="truncate">{gt({ context: "New Year theme" })`Night Train`}</span>
            </Toggle>
          </ToggleGroup>
        </div>
      )}
    </section>
  );
}
