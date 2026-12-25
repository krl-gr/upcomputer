import { XIcon } from "lucide-react";
import { useRef, useState } from "react";
import { part, plural, useGT, useMessages } from "gt-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Schema from "effect/Schema";

import { CheckboxMark } from "../../../../apps/web/src/components/ui/checkbox.tsx";
import {
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "../../../../apps/web/src/components/ui/popover.tsx";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../apps/web/src/components/ui/tooltip.tsx";
import { useLocalStorage } from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import {
  SIDEBAR_ACTION_BUTTON,
  SIDEBAR_BOT_FACE_SLOT,
  SIDEBAR_ICON_GAP,
  SIDEBAR_ROW_HEIGHT,
  SIDEBAR_ROW_TEXT,
} from "../../../../apps/web/src/sidebarMetrics/sidebarMetrics.ts";
import { SidebarCompactTooltip } from "../../../../apps/web/src/adaptiveSidebar/adaptiveSidebar.tsx";
import { useAddReadyBots } from "./addReadyBots.ts";
import { BotAvatar } from "./botData.tsx";
import { READY_BOTS, READY_BOTS_TICKED, type ReadyBot } from "./readyBots.ts";

const CLOSED_STORAGE_KEY = "upcomputer:ready-bots-closed";

/** Whether the person closed the card, which this browser remembers. */
export function useReadyBotsClosed() {
  return useLocalStorage(CLOSED_STORAGE_KEY, false, Schema.Boolean);
}

/**
 * The ready bots as a checklist, in an empty Bots section. Its faces and names stand where the
 * bots' own rows will, so adding them moves nothing sideways. The compact sidebar has no room for
 * names: there it is a tile of faces that opens the same card beside it.
 */
export function ReadyBotsCard({
  environmentId,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const add = useAddReadyBots(environmentId);
  const [ticked, setTicked] = useState(READY_BOTS_TICKED);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState(false);
  const tile = useRef<HTMLLIElement>(null);
  const checklist = {
    ticked,
    adding,
    onToggle: (id: string) =>
      setTicked(ticked.includes(id) ? ticked.filter((other) => other !== id) : [...ticked, id]),
    onAdd: () => {
      setAdding(true);
      void add(READY_BOTS.filter((bot) => ticked.includes(bot.id))).finally(() => setAdding(false));
    },
    onClose: () => {
      // To the New bot row below. Lost focus would go to Search.
      tile.current?.nextElementSibling?.querySelector("button")?.focus();
      onClose();
    },
  };
  return (
    <>
      <li
        data-ready-bots-card=""
        className="rounded-xl border border-sidebar-border bg-sidebar-row-hover/45 [[data-sidebar-compact=true]_&]:hidden"
      >
        <ReadyBotsChecklist {...checklist} />
      </li>
      <li ref={tile} className="hidden justify-center [[data-sidebar-compact=true]_&]:flex">
        <Popover open={open} onOpenChange={setOpen}>
          <SidebarCompactTooltip label={gt`Ready bots`} disabled={open}>
            <PopoverTrigger
              data-ready-bots-tile=""
              className="relative size-15 cursor-pointer rounded-[0.875rem] border border-sidebar-border bg-sidebar-row-hover/45 outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-sidebar-row-hover"
            >
              {READY_BOTS.slice(0, TILE_PLACES.length).map((bot, index) => (
                <span key={bot.id} className={cn("absolute", TILE_PLACES[index])}>
                  <ReadyBotFace bot={bot} size={20} />
                </span>
              ))}
            </PopoverTrigger>
          </SidebarCompactTooltip>
          <PopoverPopup side="right" align="start" sideOffset={14} padding="none" width="sm">
            <ReadyBotsChecklist {...checklist} />
          </PopoverPopup>
        </Popover>
      </li>
    </>
  );
}

const TILE_PLACES = ["top-1.5 left-[1.125rem]", "bottom-1.5 left-1.5", "right-1.5 bottom-1.5"];

function ReadyBotFace({ bot, size }: { readonly bot: ReadyBot; readonly size: number }) {
  return (
    <BotAvatar
      id={bot.id}
      appearance={{ ...bot.look, accessory: "none" }}
      state="idle"
      size={size}
    />
  );
}

/** Button's small size. Its variants are outlined or blue; this one inverts the theme. */
const ADD_BUTTON =
  "relative inline-flex h-8 cursor-pointer items-center justify-center rounded-[var(--control-radius)] px-2.5 text-base font-medium whitespace-nowrap outline-none transition-[background-color,scale] active:scale-[0.97] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-background focus-visible:ring-offset-1 focus-visible:ring-offset-ring disabled:pointer-events-none sm:h-7 sm:text-sm";
const ADD_BUTTON_ON = "bg-foreground text-background hover:bg-foreground/85 disabled:opacity-64";
const ADD_BUTTON_OFF = "border border-foreground/16 text-foreground/64";

function ReadyBotsChecklist({
  ticked,
  adding,
  onToggle,
  onAdd,
  onClose,
}: {
  readonly ticked: ReadonlyArray<string>;
  readonly adding: boolean;
  readonly onToggle: (id: string) => void;
  readonly onAdd: () => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const count = ticked.length;
  return (
    <div className="grid w-full p-[3px]">
      <div className={cn("flex items-center gap-1 ps-1 pe-1", SIDEBAR_ROW_HEIGHT)}>
        <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-medium text-sidebar-foreground">
          {gt`Pick bots to start with`}
        </span>
        <button
          type="button"
          aria-label={gt`Close ready bots`}
          data-track="ready_bots.close"
          className={SIDEBAR_ACTION_BUTTON}
          onClick={onClose}
        >
          <XIcon />
        </button>
      </div>
      <div role="group" aria-label={gt`Ready bots`} className="grid gap-px">
        {READY_BOTS.map((bot) => {
          const checked = ticked.includes(bot.id);
          return (
            <Tooltip key={bot.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-description={m(bot.line)}
                    data-ready-bot={bot.id}
                    disabled={adding}
                    className={cn(
                      "group/ready-bot flex w-full cursor-pointer items-center rounded-lg px-1 text-left text-sm outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                      SIDEBAR_ROW_HEIGHT,
                      SIDEBAR_ICON_GAP,
                    )}
                    onClick={() => onToggle(bot.id)}
                  />
                }
              >
                <span className={SIDEBAR_BOT_FACE_SLOT}>
                  <ReadyBotFace bot={bot} size={20} />
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    SIDEBAR_ROW_TEXT,
                    "group-hover/ready-bot:text-foreground",
                  )}
                >
                  {m(bot.name)}
                </span>
                {/* The tick inverts the theme, as the button below does. */}
                <span className="flex size-5 items-center justify-center [--primary-foreground:var(--background)] [--primary:var(--contrast-foreground)]">
                  <CheckboxMark checked={checked} variant={checked ? "default" : "contrast"} />
                </span>
              </TooltipTrigger>
              <TooltipPopup side="right" sideOffset={16}>
                {m(bot.line)}
              </TooltipPopup>
            </Tooltip>
          );
        })}
      </div>
      <div className="grid p-1 pt-2">
        <button
          type="button"
          disabled={count === 0 || adding}
          data-track={`ready_bots.add_${count}`}
          className={cn(ADD_BUTTON, count === 0 ? ADD_BUTTON_OFF : ADD_BUTTON_ON)}
          onClick={onAdd}
        >
          {count === 0
            ? gt`Add bots`
            : gt`${plural({ count }, { one: part`Add ${{ count }} bot`, other: part`Add ${{ count }} bots` })}`}
        </button>
      </div>
    </div>
  );
}
