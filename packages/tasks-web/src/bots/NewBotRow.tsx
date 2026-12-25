import { SettingsIcon, XIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";

import {
  MenuItem,
  MenuPopup,
  MenuSeparator,
} from "../../../../apps/web/src/components/ui/menu.tsx";
import { SidebarMenuItem } from "../../../../apps/web/src/components/ui/sidebar.tsx";
import { SidebarCompactTooltip } from "../../../../apps/web/src/adaptiveSidebar/adaptiveSidebar.tsx";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import { SIDEBAR_BOT_FACE_SLOT } from "../../../../apps/web/src/sidebarMetrics/sidebarMetrics.ts";
import {
  SidebarRowContextMenu,
  SidebarRowContextMenuTrigger,
} from "../../../../apps/web/src/sidebarThreadRow/SidebarRowContextMenu.ts";
import {
  SIDEBAR_LIST_ROW,
  SIDEBAR_LIST_ROW_ACTIVE,
  SIDEBAR_LIST_ROW_REST,
  SidebarListRowEnd,
  sidebarListRowActionClassName,
  sidebarListRowTitleClassName,
} from "../../../../apps/web/src/sidebarThreadRow/sidebarListRow.tsx";
import {
  DRAFT_STATUS_LABEL,
  ThreadStatusLabel,
} from "../../../../apps/web/src/sidebarThreadRow/ThreadStatusLabel.tsx";
import { BotAvatar } from "./botData.tsx";
import type { NewBot } from "./newBotRows.ts";
import { useNewBotStart } from "./newBotStart.ts";

/**
 * A new bot's row before its first message, as the bot's own row will look: face, name and
 * settings. Left with something written, it says "Draft" as an unsent thread does.
 */
export function NewBotRow({
  bot,
  active,
  onOpen,
  onSettings,
  onDiscard,
}: {
  readonly bot: NewBot;
  readonly active: boolean;
  readonly onOpen: () => void;
  readonly onSettings: () => void;
  readonly onDiscard: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const start = useNewBotStart(bot.botId);
  const name = m(start.name);
  return (
    <SidebarMenuItem data-new-bot="">
      <SidebarRowContextMenu>
        <SidebarCompactTooltip label={name}>
          <SidebarRowContextMenuTrigger
            render={
              <div
                role="button"
                tabIndex={0}
                aria-current={active ? "page" : undefined}
                data-sidebar-list-row=""
                className={cn(
                  SIDEBAR_LIST_ROW,
                  active ? SIDEBAR_LIST_ROW_ACTIVE : SIDEBAR_LIST_ROW_REST,
                )}
                onClick={(event) => {
                  if ((event.target as Element).closest("button") === null) onOpen();
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onOpen();
                }}
              >
                <span className={SIDEBAR_BOT_FACE_SLOT}>
                  <BotAvatar id={bot.botId} appearance={start.look} state="idle" size={20} />
                </span>
                {bot.written && !active ? <ThreadStatusLabel status={DRAFT_STATUS_LABEL} /> : null}
                <span className={sidebarListRowTitleClassName(active)}>{name}</span>
                <SidebarListRowEnd
                  pinned={false}
                  action={
                    <button
                      type="button"
                      aria-label={gt`Settings for ${{ name }}`}
                      className={sidebarListRowActionClassName(false)}
                      onClick={onSettings}
                    >
                      <SettingsIcon />
                    </button>
                  }
                >
                  {null}
                </SidebarListRowEnd>
              </div>
            }
          />
        </SidebarCompactTooltip>
        <MenuPopup align="start" sideOffset={2}>
          <MenuItem onClick={onSettings}>
            <SettingsIcon />
            {gt`Settings`}
          </MenuItem>
          {bot.written ? (
            <>
              <MenuSeparator />
              <MenuItem onClick={onDiscard}>
                <XIcon />
                {gt`Discard draft`}
              </MenuItem>
            </>
          ) : null}
        </MenuPopup>
      </SidebarRowContextMenu>
    </SidebarMenuItem>
  );
}
