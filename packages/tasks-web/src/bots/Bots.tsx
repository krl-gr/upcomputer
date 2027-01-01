import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import {
  closestCenter,
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import { ArchiveIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useGT, useMessages } from "gt-react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { BOTS_RPC_METHODS, type Bot } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import {
  useConnectedEnvironmentIds,
  usePrimaryEnvironmentId,
} from "../../../../apps/web/src/state/environments.ts";
import { useLocalStorage } from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import {
  Collapsible,
  CollapsiblePanel,
} from "../../../../apps/web/src/components/ui/collapsible.tsx";
import {
  MenuItem,
  MenuPopup,
  MenuSeparator,
} from "../../../../apps/web/src/components/ui/menu.tsx";
import {
  SidebarRowContextMenu,
  SidebarRowContextMenuTrigger,
} from "../../../../apps/web/src/sidebarThreadRow/SidebarRowContextMenu.ts";
import { SidebarMenu, SidebarMenuItem } from "../../../../apps/web/src/components/ui/sidebar.tsx";
import { SidebarEmptyRow } from "../../../../apps/web/src/sidebarProjects/SidebarEmptyRow.tsx";
import { useSidebarProjectScope } from "../../../../apps/web/src/sidebarProjects/sidebarProjectScope.ts";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../apps/web/src/components/ui/tooltip.tsx";
import {
  SidebarSectionHeader,
  SidebarSectionHeaderAction,
} from "../../../../apps/web/src/sidebarProjects/SidebarSectionHeader.tsx";
import {
  useBotMessagePreviews,
  useBotStatusWords,
} from "../../../../apps/web/src/product/botRowLayout.ts";
import {
  SIDEBAR_BOT_FACE_SLOT,
  SIDEBAR_BOT_ROW_FACE_SLOT,
  SIDEBAR_BOT_ROW_HEIGHT,
  SIDEBAR_MENU_SCOPE,
  SIDEBAR_SECTION_GAP,
  SIDEBAR_SECTION_HEADER_GAP,
} from "../../../../apps/web/src/sidebarMetrics/sidebarMetrics.ts";
import {
  SIDEBAR_LIST_ROW,
  SIDEBAR_LIST_ROW_ACTIVE,
  SIDEBAR_LIST_ROW_REST,
  SidebarListRowEnd,
  sidebarListRowActionClassName,
  sidebarListRowExtraActionClassName,
  sidebarListRowFadingLabelClassName,
  sidebarListRowTitleClassName,
  sidebarListRowYieldingLabelClassName,
} from "../../../../apps/web/src/sidebarThreadRow/sidebarListRow.tsx";
import { CompactRelativeTime } from "../../../../apps/web/src/sidebarThreadRow/SidebarCompactThreadRow.tsx";
import { useThreadShell } from "../../../../apps/web/src/state/entities.ts";
import { cn } from "../../../../apps/web/src/lib/utils.ts";
import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import { errorToastDescription } from "../../../../apps/web/src/components/errors/ErrorDetails.tsx";
import { useEnvironmentScope } from "../../../../apps/web/src/state/session.ts";
import { threadEnvironment } from "../../../../apps/web/src/state/threads.ts";
import { useOrchestrationCommand } from "../../../../apps/web/src/state/use-orchestration-command.ts";
import { useExperimentalFeatureRpcPermission } from "../../../../apps/web/src/extensionApi.ts";
import { claimSidebarThreads } from "../../../../apps/web/src/product/sidebarThreadClaims.ts";
import { useTimelineMinimapByDay } from "../../../../apps/web/src/timelineMinimapDays/timelineMinimapDays.ts";
import { useCompactComposerChat } from "../../../../apps/web/src/composerFooter/compactComposer.ts";
import {
  SidebarCompactTooltip,
  useSidebarCompact,
} from "../../../../apps/web/src/adaptiveSidebar/adaptiveSidebar.tsx";
import {
  readTasksWebAccess,
  useTasksWebAccess,
  useTasksWebAccessRevision,
} from "../environmentApi.ts";
import { useSidebarComputerScope } from "../../../../apps/web/src/sidebarComputers/sidebarComputerSelection.ts";
import { filterIdsToComputerScope } from "../../../../apps/web/src/sidebarComputers/sidebarComputers.logic.ts";
import { useComputerName } from "../../../../apps/web/src/sidebarComputers/useSidebarComputers.ts";
import {
  TaskThreadRunCounts,
  TaskThreadRunPill,
  TaskThreadTasksButton,
  TaskThreadTasksSubmenu,
} from "../ui/TaskThreadRunCounts.tsx";
import { activeBots } from "@t3tools/tasks-client/bots/bots";
import { botPreviewText } from "@t3tools/tasks-client/bots/botPreview";
import { useArchivedBotChatNotice, useBotArchive } from "./botArchive.tsx";
import { botRowMenuEntries } from "./botMenu.ts";
import {
  BOTS_ORDER_STORAGE_KEY,
  BotsOrder,
  botOrderKey,
  moveBotInOrder,
  orderBots,
  shownBotOrder,
} from "./botOrder.ts";
import { botsInProjectScope } from "./botProjectScope.ts";
import { BotStatusLabel } from "./BotStatusLabel.tsx";
import {
  BotAvatar,
  botPage,
  errorReason,
  readBotsUnsupported,
  readShownBots,
  reorderBots,
  useBots,
  useBotSectionLists,
  useBotStatus,
  useRememberedBotChatKeys,
  useRememberedBotCount,
  type BotSectionList,
} from "./botData.tsx";
import { useCanAddReadyBots } from "./addReadyBots.ts";
import { ReadyBotsCard, useReadyBotsClosed } from "./ReadyBotsCard.tsx";
import { BOT_CHATS_STORAGE_KEY, BotChats } from "./rememberedBotChats.ts";

export { BOTS_ORDER_STORAGE_KEY, botOrderKey };
export { BotAvatar, useBots } from "./botData.tsx";

/** A bot's row with message previews: its face, then its name and the time over its last message. */
const BOT_TWO_LINE_ROW = cn(SIDEBAR_LIST_ROW, SIDEBAR_BOT_ROW_HEIGHT, "gap-3 overflow-visible");
const BOT_ROW_TEXT = "flex min-w-0 flex-1 flex-col gap-px";
const BOT_ROW_NAME = "min-w-0 flex-1 truncate text-sm font-medium text-sidebar-foreground";

/**
 * The bot lists the one Bots section merges: this computer first, then each connected one, as
 * far as the sidebar's Computers section shows them.
 */
function useBotLists() {
  const connected = useConnectedEnvironmentIds();
  const primary = usePrimaryEnvironmentId();
  const computerScope = useSidebarComputerScope();
  const environmentIds = filterIdsToComputerScope(
    [...new Set([...(primary ? [primary] : []), ...connected])],
    computerScope,
  );
  const lists = useBotSectionLists(environmentIds);
  // A loaded computer's chats are the Bots section's own claim; these cover the rest.
  const remembered = useRememberedBotChatKeys(environmentIds);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the claims registry entry while mounted
  useEffect(
    () => claimSidebarThreads("bots:remembered", remembered ? remembered.split("\n") : []),
    [remembered],
  );
  return { lists, rememberedCount: useRememberedBotCount(environmentIds) };
}

/** Each computer's bots the sidebar's Projects filter leaves, merged in the lists' order. */
function useShownBots(lists: ReadonlyArray<BotSectionList>) {
  const scope = useSidebarProjectScope();
  return lists.flatMap(({ environmentId, bots }) =>
    botsInProjectScope(environmentId, activeBots(bots), scope).map((bot) => ({
      environmentId,
      bot,
    })),
  );
}

/** This browser's part of the Bots section's order (`BOTS_ORDER_STORAGE_KEY`). */
function useBotOrder() {
  return useLocalStorage(BOTS_ORDER_STORAGE_KEY, NO_ORDER, BotsOrder);
}
const NO_ORDER: ReadonlyArray<string> = [];

/**
 * Whether the section offers the ready bots: until the person has a bot, on any computer this
 * browser has seen, archived ones too, or closes the card.
 */
function useOffersReadyBots(lists: ReadonlyArray<BotSectionList>, createOn: EnvironmentId) {
  const [closed, setClosed] = useReadyBotsClosed();
  const [remembered] = useLocalStorage(BOT_CHATS_STORAGE_KEY, NO_BOT_CHATS, BotChats);
  const canAdd = useCanAddReadyBots(createOn);
  const hasBots =
    lists.some((list) => !list.loaded || list.bots.length > 0) ||
    Object.values(remembered).some((chats) => chats.length > 0);
  return { offers: canAdd && !closed && !hasBots, close: () => setClosed(true) };
}
const NO_BOT_CHATS: typeof BotChats.Type = {};

/** Whether a bot is the one on screen: its page or its chat. */
function useIsBotActive() {
  const params = useParams({ strict: false });
  const pageBot = useLocation({
    select: (location) => {
      if (location.pathname !== "/bots") return null;
      const search = location.search as Record<string, unknown>;
      return typeof search.environment === "string" && typeof search.bot === "string"
        ? `${search.environment}\t${search.bot}`
        : null;
    },
  });
  return (environmentId: EnvironmentId, bot: Bot) =>
    pageBot === `${environmentId}\t${bot.agent.id}` ||
    (params.threadId === bot.threadId && params.environmentId === environmentId);
}

function openBotChat(
  navigate: ReturnType<typeof useNavigate>,
  environmentId: EnvironmentId,
  bot: Bot,
) {
  void navigate({
    to: "/$environmentId/$threadId",
    params: { environmentId, threadId: bot.threadId },
  });
}

export function SidebarBots() {
  const { lists, rememberedCount } = useBotLists();
  const computerScope = useSidebarComputerScope();
  const selected = computerScope === null ? null : ([...computerScope][0] ?? null);
  if (selected !== null && !lists.some((list) => list.environmentId === selected)) {
    return <UnavailableComputerBots environmentId={selected} />;
  }
  if (lists.length > 0) return <BotsSection lists={lists} />;
  return rememberedCount === null ? null : <LoadingBotsSection rows={rememberedCount} />;
}

/**
 * The Bots section's room while its lists load, as many rows as they last had, so Threads
 * below it does not jump when they arrive.
 */
function LoadingBotsSection({ rows }: { readonly rows: number }) {
  const gt = useGT();
  const [open] = useLocalStorage(BOTS_OPEN_STORAGE_KEY, true, Schema.Boolean);
  const [twoLine] = useBotMessagePreviews();
  return (
    <div aria-hidden inert data-bots-loading="">
      <div className={SIDEBAR_SECTION_GAP}>
        <SidebarSectionHeader
          title={gt`Bots`}
          open={open}
          onToggle={() => {}}
          action={
            <SidebarSectionHeaderAction label={gt`New bot`} track="bots.create" onClick={() => {}}>
              <PlusIcon />
            </SidebarSectionHeaderAction>
          }
        />
      </div>
      {open ? (
        <div className={`${SIDEBAR_SECTION_HEADER_GAP} ${SIDEBAR_MENU_SCOPE}`}>
          <SidebarMenu>
            {rows === 0 ? (
              <SidebarEmptyRow
                label={gt`New bot`}
                track="bots.create"
                disabled
                onClick={() => {}}
              />
            ) : (
              Array.from({ length: rows }, (_, index) => (
                <SidebarMenuItem key={index}>
                  <div
                    className={cn(
                      twoLine ? BOT_TWO_LINE_ROW : SIDEBAR_LIST_ROW,
                      SIDEBAR_LIST_ROW_REST,
                    )}
                  >
                    <span className={twoLine ? SIDEBAR_BOT_ROW_FACE_SLOT : SIDEBAR_BOT_FACE_SLOT} />
                  </div>
                </SidebarMenuItem>
              ))
            )}
          </SidebarMenu>
        </div>
      ) : null}
    </div>
  );
}

const BOTS_OPEN_STORAGE_KEY = "upcomputer:bots-open";

/**
 * The Bots section of a picked computer that shows none: offline, its last known bots dimmed
 * (its info popover in the Computers section says why); connected but too old for bots, a note
 * saying so. Nothing while it still loads, or while offline with no bots seen yet.
 */
function UnavailableComputerBots({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const connected = useConnectedEnvironmentIds().includes(environmentId);
  const access = useTasksWebAccess(environmentId);
  useTasksWebAccessRevision();
  const name = useComputerName(environmentId);
  const [order] = useBotOrder();
  const [twoLine] = useBotMessagePreviews();
  const unsupported =
    connected && (readBotsUnsupported(environmentId) || access.availability === "unavailable");
  if (connected && !unsupported) return null;
  const bots = connected ? [] : (readShownBots(environmentId) ?? []);
  const lastBots = orderBots(
    activeBots(bots).map((bot) => ({ environmentId, bot })),
    shownBotOrder(order, [{ environmentId, bots, loaded: true }]),
  ).map(({ bot }) => bot);
  if (!connected && lastBots.length === 0) return null;
  return (
    <div className={SIDEBAR_SECTION_GAP} data-computer-bots={connected ? "unsupported" : "offline"}>
      <SidebarSectionHeader title={gt`Bots`} open onToggle={() => {}} />
      <div className={`${SIDEBAR_SECTION_HEADER_GAP} ${SIDEBAR_MENU_SCOPE}`}>
        {connected ? (
          <p className="px-3 pt-1 text-xs text-sidebar-muted-foreground [[data-sidebar-compact=true]_&]:hidden">
            {name
              ? gt`Bots need a newer Up.computer on ${{ name }}.`
              : gt`Bots need a newer Up.computer on this computer.`}
          </p>
        ) : (
          <div className="opacity-55" aria-disabled>
            <SidebarMenu>
              {lastBots.map((bot) => (
                <SidebarMenuItem key={bot.agent.id}>
                  <div
                    {...(twoLine
                      ? { "data-sidebar-list-row": "", "data-bot-two-line": "" }
                      : undefined)}
                    className={
                      twoLine ? BOT_TWO_LINE_ROW : cn(SIDEBAR_LIST_ROW, "text-sidebar-foreground")
                    }
                  >
                    <span className={twoLine ? SIDEBAR_BOT_ROW_FACE_SLOT : SIDEBAR_BOT_FACE_SLOT}>
                      <BotAvatar
                        id={bot.agent.id}
                        appearance={bot.appearance}
                        state="idle"
                        size={20}
                      />
                    </span>
                    {twoLine ? (
                      <span className={BOT_ROW_TEXT}>
                        <span className={BOT_ROW_NAME}>{bot.agent.name}</span>
                        <BotLastMessageLine bot={bot} active={false} />
                      </span>
                    ) : (
                      <span className={sidebarListRowTitleClassName(false)}>{bot.agent.name}</span>
                    )}
                  </div>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </div>
        )}
      </div>
    </div>
  );
}

// useSensor memoizes on its options' identity; fresh ones rebuild the DndContext.
const DRAG_SENSOR_OPTIONS = { activationConstraint: { distance: 6 } };
const DRAG_MODIFIERS = [restrictToVerticalAxis, restrictToParentElement];

/** The one Bots section over the computers' lists, in the order the user dragged. */
export function BotsSection({ lists }: { readonly lists: ReadonlyArray<BotSectionList> }) {
  const gt = useGT();
  const [order, setOrder] = useBotOrder();
  const shown = orderBots(useShownBots(lists), shownBotOrder(order, lists));
  const sensors = useSensors(useSensor(PointerSensor, DRAG_SENSOR_OPTIONS));
  const handleDragEnd = (event: DragEndEvent) => {
    if (event.over === null) return;
    const move = moveBotInOrder({
      order,
      lists,
      activeKey: String(event.active.id),
      overKey: String(event.over.id),
    });
    if (move === null) return;
    setOrder(move.order);
    if (move.computer === null) return;
    reorderBots(move.computer.environmentId, move.computer.agentIds).catch((error: unknown) => {
      toastManager.add({
        type: "error",
        title: gt`Couldn't save the order of bots`,
        description: errorToastDescription(error),
      });
    });
  };
  // New bots go to the first computer shown: this one in All computers.
  const createOn = lists[0]!.environmentId;
  const canWrite = useExperimentalFeatureRpcPermission(createOn, BOTS_RPC_METHODS.save);
  const navigate = useNavigate();
  const isActive = useIsBotActive();
  const readyBots = useOffersReadyBots(lists, createOn);
  const [open, setOpen] = useLocalStorage(BOTS_OPEN_STORAGE_KEY, true, Schema.Boolean);
  const botArchive = useBotArchive();
  // Each bot's chat belongs here, so Threads leaves it out, even while the Projects filter
  // hides its bot or the bot is archived; a removed bot's chat returns there with the next list.
  const chatKeys = lists
    .flatMap(({ environmentId, bots }) =>
      bots.map((bot) => scopedThreadKey(scopeThreadRef(environmentId, bot.threadId))),
    )
    .join("\n");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the claims registry entry while mounted
  useEffect(() => claimSidebarThreads("bots", chatKeys ? chatKeys.split("\n") : []), [chatKeys]);
  const create = () => {
    if (canWrite) void navigate(botPage(createOn));
  };
  return (
    <Collapsible open={open}>
      <div className={SIDEBAR_SECTION_GAP}>
        <SidebarSectionHeader
          title={gt`Bots`}
          open={open}
          onToggle={() => setOpen(!open)}
          action={
            <SidebarSectionHeaderAction label={gt`New bot`} track="bots.create" onClick={create}>
              <PlusIcon />
            </SidebarSectionHeaderAction>
          }
        />
      </div>
      {/* Each bot's run pill rises above its compact target, over the panel's top edge. */}
      <CollapsiblePanel className="[[data-sidebar-compact=true]_&]:overflow-visible">
        <div className={`${SIDEBAR_SECTION_HEADER_GAP} ${SIDEBAR_MENU_SCOPE}`}>
          <SidebarMenu>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={DRAG_MODIFIERS}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={shown.map(({ environmentId, bot }) => botOrderKey(environmentId, bot))}
                strategy={verticalListSortingStrategy}
              >
                {shown.map(({ environmentId, bot }) => (
                  <SortableBotItem
                    key={botOrderKey(environmentId, bot)}
                    id={botOrderKey(environmentId, bot)}
                    environmentId={environmentId}
                  >
                    <BotRow
                      environmentId={environmentId}
                      bot={bot}
                      active={isActive(environmentId, bot)}
                      onOpen={() => openBotChat(navigate, environmentId, bot)}
                      onSettings={() => {
                        void navigate(botPage(environmentId, { bot: bot.agent.id }));
                      }}
                      onArchive={() => botArchive.archive(environmentId, bot)}
                    />
                  </SortableBotItem>
                ))}
              </SortableContext>
            </DndContext>
            {/* The section always shows; the Projects filter only picks its rows. */}
            {shown.length > 0 ? null : lists.some((list) => activeBots(list.bots).length > 0) ? (
              <li className="px-3 py-1 text-xs text-sidebar-muted-foreground [[data-sidebar-compact=true]_&]:hidden">
                {gt`No bots in this project`}
              </li>
            ) : (
              <>
                {canWrite && readyBots.offers ? (
                  <ReadyBotsCard environmentId={createOn} onClose={readyBots.close} />
                ) : null}
                <SidebarEmptyRow
                  label={gt`New bot`}
                  track="bots.create"
                  disabled={!canWrite}
                  onClick={create}
                />
              </>
            )}
          </SidebarMenu>
        </div>
      </CollapsiblePanel>
      {botArchive.dialog}
    </Collapsible>
  );
}

/** Whether the row's bot is lifted under the pointer, which keeps its tooltips closed. */
const BotDragging = createContext(false);

/**
 * A Bots row the pointer drags, in both the full sidebar and its icon column. The rename
 * field keeps the pointer for selecting text. Its row is a stable child, so a pointer move
 * re-renders only this item.
 */
function SortableBotItem(props: {
  readonly id: string;
  readonly environmentId: EnvironmentId;
  readonly children: ReactNode;
}) {
  const canMove = useExperimentalFeatureRpcPermission(
    props.environmentId,
    BOTS_RPC_METHODS.setOrder,
  );
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: props.id,
    disabled: { draggable: !canMove },
  });
  // dnd-kit's sensor swallows the click that ends a drag, so a drop never opens the bot.
  return (
    <SidebarMenuItem
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(isDragging && "relative z-20")}
      data-dragging={isDragging || undefined}
      onPointerDown={(event) => {
        if ((event.target as Element).closest("input") === null) listeners?.onPointerDown?.(event);
      }}
    >
      <BotDragging.Provider value={isDragging}>{props.children}</BotDragging.Provider>
    </SidebarMenuItem>
  );
}

/** The message and time of a two-line row. The selected row's fill takes contrast from the usual grey. */
const botRowMetaClassName = (active: boolean) =>
  active ? "text-sidebar-foreground/70" : "text-secondary-label";

/** The last message in one line; nothing where the bot's computer does not send it. */
function BotLastMessageLine({ bot, active }: { readonly bot: Bot; readonly active: boolean }) {
  const gt = useGT();
  const { lastMessage } = bot;
  if (lastMessage === undefined) return null;
  const message =
    lastMessage === null
      ? gt`No messages yet`
      : botPreviewText(lastMessage.text) ||
        gt({ context: "a message that is only files or images" })`Attachment`;
  return (
    <span className={cn("truncate text-xs", botRowMetaClassName(active))} data-bot-last-message="">
      {lastMessage?.role === "user"
        ? gt({ context: "the last message of a chat, written by the reader" })`You: ${{ message }}`
        : message}
    </span>
  );
}

/** When the bot's chat last had a message. */
function BotRowTime(props: { readonly environmentId: EnvironmentId; readonly bot: Bot }) {
  const chat = useThreadShell(scopeThreadRef(props.environmentId, props.bot.threadId));
  const at = props.bot.lastMessage?.at ?? chat?.latestUserMessageAt;
  return at ? <CompactRelativeTime timestamp={at} /> : null;
}

/**
 * A bot's sidebar row from the compact thread row's parts. A chat with tasks but no run counts
 * offers its tasks menu from an icon next to settings. Right-click offers tasks, settings and
 * Archive, which the compact sidebar has no buttons for.
 */
export function BotRow({
  environmentId,
  bot,
  active,
  onOpen,
  onSettings,
  onArchive,
}: {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
  readonly active: boolean;
  readonly onOpen: () => void;
  readonly onSettings: () => void;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const status = useBotStatus(environmentId, bot);
  const detail = m(status.detail);
  const dragging = useContext(BotDragging);
  const [twoLine] = useBotMessagePreviews();
  const [statusWords] = useBotStatusWords();
  const compact = useSidebarCompact();
  const canRename = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope) && !compact;
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const [renaming, setRenaming] = useState<string | null>(null);
  const [tasksMenuOpen, setTasksMenuOpen] = useState(false);
  useTasksWebAccessRevision();
  const canArchive = useExperimentalFeatureRpcPermission(
    environmentId,
    BOTS_RPC_METHODS.setArchived,
  );
  const menuEntries = botRowMenuEntries(readTasksWebAccess(environmentId).canReadTasks, canArchive);
  const renameDone = useRef(false);
  const commitRename = (title: string) => {
    renameDone.current = true;
    setRenaming(null);
    const trimmed = title.trim();
    if (trimmed.length === 0) {
      toastManager.add({ type: "warning", title: gt`Bot name cannot be empty` });
      return;
    }
    if (trimmed === bot.agent.name) return;
    void updateThreadMetadata({
      environmentId,
      input: { threadId: bot.threadId, title: trimmed },
    }).then((result) => {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: gt`Couldn't save the bot`,
          description: errorToastDescription(
            error,
            undefined,
            gt`Couldn't save ${{ name: bot.agent.name }}'s settings: ${{ reason: errorReason(error, gt) }}. Try again.`,
          ),
          actionProps: { children: gt`Retry`, onClick: () => commitRename(trimmed) },
        });
      }
    });
  };
  const isRowEvent = (event: ReactMouseEvent | ReactKeyboardEvent) =>
    (event.target as Element).closest("button, input") === null;
  const showsStatusWord = statusWords && status.label !== null;
  // A long status word gives way before the bot's name does.
  const nameRoom = showsStatusWord && "min-w-10";
  const nameClassName = cn(
    twoLine
      ? BOT_ROW_NAME
      : sidebarListRowTitleClassName(active || (statusWords && status.state === "attention")),
    nameRoom,
  );
  const name =
    renaming !== null ? (
      <input
        autoFocus
        value={renaming}
        aria-label={gt`Bot name`}
        onChange={(event) => setRenaming(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter") {
            event.preventDefault();
            commitRename(renaming);
          } else if (event.key === "Escape") {
            event.preventDefault();
            renameDone.current = true;
            setRenaming(null);
          }
        }}
        onBlur={() => {
          if (!renameDone.current) commitRename(renaming);
        }}
        className={cn(
          "min-w-0 flex-1 rounded-sm border border-input bg-card px-1 text-sm text-card-foreground outline-none focus:border-foreground",
          nameRoom,
        )}
      />
    ) : detail ? (
      <Tooltip disabled={dragging}>
        <TooltipTrigger render={<span className={nameClassName} />}>
          {bot.agent.name}
        </TooltipTrigger>
        <TooltipPopup side="top">{detail}</TooltipPopup>
      </Tooltip>
    ) : (
      <span className={nameClassName}>{bot.agent.name}</span>
    );
  // The face shows the status as a picture, such as a question mark; this says it.
  const spokenStatus = detail ?? (status.label && m(status.label.label));
  const nameAndStatus = (
    <>
      {name}
      {spokenStatus ? <span className="sr-only">{spokenStatus}</span> : null}
    </>
  );
  const tasksButton = (
    <TaskThreadTasksButton
      environmentId={environmentId}
      threadId={bot.threadId}
      label={gt`Tasks for ${{ name: bot.agent.name }}`}
      className={sidebarListRowExtraActionClassName(tasksMenuOpen)}
      onOpenChange={setTasksMenuOpen}
    />
  );
  const settingsButton = (
    <button
      type="button"
      aria-label={gt`Settings for ${{ name: bot.agent.name }}`}
      className={sidebarListRowActionClassName(tasksMenuOpen)}
      onClick={onSettings}
    >
      <SettingsIcon />
    </button>
  );
  return (
    <>
      <SidebarRowContextMenu disabled={renaming !== null}>
        <SidebarCompactTooltip
          label={detail ? `${bot.agent.name}: ${detail}` : bot.agent.name}
          disabled={dragging}
        >
          <SidebarRowContextMenuTrigger
            render={
              <div
                role="button"
                tabIndex={0}
                aria-current={active ? "page" : undefined}
                data-sidebar-list-row=""
                data-bot-two-line={twoLine ? "" : undefined}
                className={cn(
                  twoLine ? BOT_TWO_LINE_ROW : SIDEBAR_LIST_ROW,
                  active ? SIDEBAR_LIST_ROW_ACTIVE : SIDEBAR_LIST_ROW_REST,
                  // Lifted under the pointer, as a dragged thread row is.
                  "group-data-[dragging]/menu-item:bg-sidebar group-data-[dragging]/menu-item:bg-linear-to-b group-data-[dragging]/menu-item:from-sidebar-row-active group-data-[dragging]/menu-item:to-sidebar-row-active group-data-[dragging]/menu-item:opacity-100 group-data-[dragging]/menu-item:shadow-lg",
                )}
                onClick={(event) => {
                  if (isRowEvent(event)) onOpen();
                }}
                onDoubleClick={(event) => {
                  if (!canRename || renaming !== null || !isRowEvent(event)) return;
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  renameDone.current = false;
                  setRenaming(bot.agent.name);
                }}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onOpen();
                }}
              >
                {/* Switching styles moves nothing: each layout's slot keeps its size. */}
                <span className={twoLine ? SIDEBAR_BOT_ROW_FACE_SLOT : SIDEBAR_BOT_FACE_SLOT}>
                  <BotAvatar
                    id={bot.agent.id}
                    appearance={bot.appearance}
                    state={status.state}
                    size={20}
                  />
                </span>
                {twoLine ? (
                  <span className={BOT_ROW_TEXT}>
                    <span className="flex h-5 items-center gap-2">
                      {nameAndStatus}
                      <span
                        className={cn(
                          "relative flex h-5 min-w-5 items-center justify-end gap-1",
                          !showsStatusWord && "shrink-0",
                        )}
                      >
                        {bot.chatHasTasks ? tasksButton : null}
                        <span
                          className={cn(
                            "flex min-w-5 items-center justify-end text-xs tabular-nums",
                            botRowMetaClassName(active),
                            sidebarListRowFadingLabelClassName(tasksMenuOpen),
                          )}
                        >
                          {showsStatusWord ? (
                            <BotStatusLabel
                              status={status}
                              className={sidebarListRowYieldingLabelClassName(tasksMenuOpen)}
                            />
                          ) : (
                            <BotRowTime environmentId={environmentId} bot={bot} />
                          )}
                        </span>
                        {settingsButton}
                      </span>
                    </span>
                    <span className="flex h-4 items-center justify-end gap-2 text-xs font-medium empty:hidden">
                      {bot.lastMessage === undefined ? null : (
                        <span className="flex min-w-0 flex-1 flex-col font-normal">
                          <BotLastMessageLine bot={bot} active={active} />
                        </span>
                      )}
                      <TaskThreadRunCounts
                        environmentId={environmentId}
                        threadId={bot.threadId}
                        fallback={null}
                      />
                    </span>
                  </span>
                ) : (
                  <>
                    {nameAndStatus}
                    <SidebarListRowEnd
                      pinned={tasksMenuOpen}
                      shrinks={showsStatusWord}
                      action={settingsButton}
                    >
                      {showsStatusWord ? <BotStatusLabel status={status} /> : null}
                      <TaskThreadRunCounts
                        environmentId={environmentId}
                        threadId={bot.threadId}
                        fallback={bot.chatHasTasks ? tasksButton : null}
                      />
                    </SidebarListRowEnd>
                  </>
                )}
              </div>
            }
          />
        </SidebarCompactTooltip>
        {/* A sibling of the row: clicks in the portaled menu do not bubble to the row. */}
        <MenuPopup align="start" sideOffset={2}>
          {menuEntries.map((entry) =>
            entry === "settings" ? (
              <MenuItem key={entry} onClick={onSettings}>
                <SettingsIcon />
                {gt`Settings`}
              </MenuItem>
            ) : entry === "archive" ? (
              <Fragment key={entry}>
                <MenuSeparator />
                <MenuItem data-bot-archive="" onClick={onArchive}>
                  <ArchiveIcon />
                  {gt({ context: "verb, archives a bot" })`Archive`}
                </MenuItem>
              </Fragment>
            ) : (
              <TaskThreadTasksSubmenu
                key={entry}
                environmentId={environmentId}
                threadId={bot.threadId}
              />
            ),
          )}
        </MenuPopup>
      </SidebarRowContextMenu>
      <TaskThreadRunPill
        environmentId={environmentId}
        threadId={bot.threadId}
        name={bot.agent.name}
      />
    </>
  );
}

/**
 * The chat header accessory. A bot chat has no header: the marker hides the
 * header's content (`ChatHeader`), and the bar floats over the chat with only
 * the window controls (`ChatView`). Its composer rests as the compact row. Other chats are left as they are; the
 * thread's action menu offers turning one into a bot.
 */
export function BotHeader({
  environmentId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const { bots, loaded, enabled } = useBots(environmentId);
  const bot = enabled && loaded ? bots.find((item) => item.threadId === threadId) : undefined;
  const isBotChat = bot !== undefined;
  useArchivedBotChatNotice(environmentId, bot);
  const chatKey = isBotChat ? scopedThreadKey(scopeThreadRef(environmentId, threadId)) : null;
  // A bot chat runs for days: its minimap shows one tick per day.
  useTimelineMinimapByDay(chatKey);
  useCompactComposerChat(chatKey);
  if (!isBotChat) return null;
  return <span hidden data-chat-header-hidden />;
}
