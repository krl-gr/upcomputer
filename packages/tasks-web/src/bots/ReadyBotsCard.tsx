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
  SIDEBAR_CARD,
  SIDEBAR_CARD_BUTTON,
  SIDEBAR_CARD_BUTTON_ON,
  SIDEBAR_CARD_TITLE,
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
 * The ready bots an empty Bots section offers: one row, so the first chat below stays in view,
 * that opens the checklist beside it. The compact sidebar has a tile of faces instead.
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
  const [open, setOpen] = useState<"row" | "tile" | null>(null);
  const tile = useRef<HTMLLIElement>(null);
  const close = () => {
    // To the New bot row below. Lost focus would go to Search.
    tile.current?.nextElementSibling?.querySelector("button")?.focus();
    onClose();
  };
  const openFrom = (from: "row" | "tile") => ({
    open: open === from,
    onOpenChange: (next: boolean) => setOpen(next ? from : null),
  });
  // The row's Close stands between the row and the checklist, which must not cover it.
  const checklist = (
    <PopoverPopup
      side="right"
      align="start"
      sideOffset={open === "row" ? 48 : 14}
      padding="none"
      width="sm"
    >
      <ReadyBotsChecklist
        ticked={ticked}
        adding={adding}
        onToggle={(id) =>
          setTicked(ticked.includes(id) ? ticked.filter((other) => other !== id) : [...ticked, id])
        }
        onAdd={() => {
          setAdding(true);
          void add(READY_BOTS.filter((bot) => ticked.includes(bot.id))).finally(() =>
            setAdding(false),
          );
        }}
        onClose={close}
      />
    </PopoverPopup>
  );
  return (
    <>
      <li
        data-ready-bots-card=""
        className={cn(
          SIDEBAR_CARD,
          "flex items-center gap-1 p-[3px] pe-2 [[data-sidebar-compact=true]_&]:hidden",
        )}
      >
        <Popover {...openFrom("row")}>
          <PopoverTrigger
            data-ready-bots-row=""
            data-track="ready_bots.open"
            className={cn(
              "flex min-w-0 flex-1 cursor-pointer items-center rounded-lg px-1 text-left outline-none hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-popup-open:bg-sidebar-row-hover",
              SIDEBAR_ROW_HEIGHT,
              SIDEBAR_ICON_GAP,
            )}
          >
            <span className="flex shrink-0 -space-x-1">
              {READY_BOTS.slice(0, 3).map((bot) => (
                <span key={bot.id} className={SIDEBAR_BOT_FACE_SLOT}>
                  <ReadyBotFace bot={bot} size={20} />
                </span>
              ))}
            </span>
            <span className={SIDEBAR_CARD_TITLE}>{gt`Pick bots to start with`}</span>
          </PopoverTrigger>
          {checklist}
        </Popover>
        <CloseReadyBots onClose={close} />
      </li>
      <li ref={tile} className="hidden justify-center [[data-sidebar-compact=true]_&]:flex">
        <Popover {...openFrom("tile")}>
          <SidebarCompactTooltip label={gt`Ready bots`} disabled={open === "tile"}>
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
          {checklist}
        </Popover>
      </li>
    </>
  );
}

function CloseReadyBots({ onClose }: { readonly onClose: () => void }) {
  const gt = useGT();
  return (
    <button
      type="button"
      aria-label={gt`Close ready bots`}
      data-track="ready_bots.close"
      className={SIDEBAR_ACTION_BUTTON}
      onClick={onClose}
    >
      <XIcon />
    </button>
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
        <span className={SIDEBAR_CARD_TITLE}>{gt`Pick bots to start with`}</span>
        <CloseReadyBots onClose={onClose} />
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
          className={cn(SIDEBAR_CARD_BUTTON, count === 0 ? ADD_BUTTON_OFF : SIDEBAR_CARD_BUTTON_ON)}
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
