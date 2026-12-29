import { useCallback, useMemo, useSyncExternalStore } from "react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { describeError } from "@t3tools/client-runtime/errors";
import { ThreadId, type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { msg, type useGT } from "gt-react";
import { gtFallback } from "@t3tools/client-runtime/gtFallback";
import {
  defaultBotAppearance,
  type Bot,
  type BotAppearance,
  type TaskAgentId,
} from "@t3tools/tasks-contracts/v1";
import { useThreadShell } from "../../../../apps/web/src/state/entities.ts";
import { environmentThreadShells } from "../../../../apps/web/src/state/threads.ts";
import { appAtomRegistry } from "../../../../apps/web/src/rpc/atomRegistry.ts";
import { resolveThreadLastVisitedAt } from "../../../../apps/web/src/components/Sidebar.logic.ts";
import { useUiStateStore } from "../../../../apps/web/src/uiStateStore.ts";
import { ConfigurableBotCharacter } from "../../../../apps/web/src/components/bot-character-configurable/ConfigurableBotCharacter.tsx";
import { holdClientNotice } from "../../../../apps/web/src/sidebarNotifications/clientNotices.ts";
import { allSidebarThreadsClaimKey } from "../../../../apps/web/src/product/sidebarThreadClaims.ts";
import {
  readLocalStorageValue,
  writeLocalStorageValue,
} from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import {
  readTasksWebAccess,
  readTasksWebClient,
  subscribeTasksWebAccess,
  useTasksWebAccess,
} from "../environmentApi.ts";
import { createBotLists, EMPTY_BOT_LIST } from "@t3tools/tasks-client/bots/botList";
import { isBotAgent } from "@t3tools/tasks-client/bots/bots";
import { useOmittedThreadShell } from "../ui/useOmittedThreadShell.ts";
import { BOTS_ORDER_STORAGE_KEY, BotsOrder, carriedOverBotOrder } from "./botOrder.ts";
import {
  BOT_CHATS_STORAGE_KEY,
  BotChats,
  botChatKeys,
  readRememberedBotChats,
} from "./rememberedBotChats.ts";
import {
  botChatStatus,
  botStatus,
  botTaskRunRequest,
  botTaskRunRequestStatus,
  botTaskStatus,
  type BotCharacterState,
} from "./botStatus.ts";

function rememberBotChats(environmentId: EnvironmentId, bots: ReadonlyArray<Bot>) {
  const threadIds = bots.map((bot) => bot.threadId);
  const remembered = readRememberedBotChats()[environmentId];
  if (remembered?.join("\n") === threadIds.join("\n")) return;
  writeLocalStorageValue(
    BOT_CHATS_STORAGE_KEY,
    (current) => ({ ...current, [environmentId]: threadIds }),
    {},
    BotChats,
  );
}

/** Gives a computer that keeps no order yet the one the user dragged in this browser. */
function carryOverBotOrder(environmentId: EnvironmentId, bots: ReadonlyArray<Bot>) {
  const agentIds = carriedOverBotOrder(
    environmentId,
    bots,
    readLocalStorageValue(BOTS_ORDER_STORAGE_KEY, [], BotsOrder),
  );
  if (agentIds === null) return;
  // This browser shows its own order meanwhile, so a failure waits for the list's next load.
  readTasksWebClient(environmentId)
    .bots.setOrder({ agentIds, onlyIfUnset: true })
    .catch(() => undefined);
}

/**
 * The computers whose bot list is loading, each with the chat thread ids its last loaded list
 * had (undefined when none is remembered). A computer whose Tasks access is still being checked
 * counts as loading: at startup that check comes first.
 */
function rememberedWhileLoading(
  environmentIds: ReadonlyArray<EnvironmentId>,
): Array<readonly [EnvironmentId, ReadonlyArray<string> | undefined]> {
  const loading = environmentIds.filter((environmentId) => {
    const access = readTasksWebAccess(environmentId);
    if (access.availability !== "loading" && !access.canReadAgents) return false;
    const list = botLists.read(environmentId);
    return !list.loaded && !list.failed;
  });
  if (loading.length === 0) return [];
  const remembered = readRememberedBotChats();
  return loading.map((environmentId) => [environmentId, remembered[environmentId]] as const);
}

/**
 * The scoped keys of the bot chats each computer had when its list last loaded, for those whose
 * list is loading again, so Threads does not list them until the Bots section does. A computer
 * with no remembered list claims all its threads (`allSidebarThreadsClaimKey`) until its list
 * loads, or until it turns out not to serve Tasks.
 */
export function rememberedBotChatKeys(environmentIds: ReadonlyArray<EnvironmentId>): string[] {
  return rememberedWhileLoading(environmentIds).flatMap(([environmentId, threadIds]) => {
    if (threadIds !== undefined) return botChatKeys(environmentId, threadIds);
    // Nothing remembered, as on the first start after an update: any thread may be a bot chat.
    // At startup the Tasks check often runs before the connection, so it is held through it.
    return [allSidebarThreadsClaimKey(environmentId)];
  });
}

/**
 * How many bots the loading computers had when their lists last loaded, so the Bots section
 * keeps their room meanwhile. Null when none is loading or one has nothing remembered.
 */
export function rememberedBotCount(environmentIds: ReadonlyArray<EnvironmentId>): number | null {
  const loading = rememberedWhileLoading(environmentIds);
  if (loading.length === 0) return null;
  let count = 0;
  for (const [, threadIds] of loading) {
    if (threadIds === undefined) return null;
    count += threadIds.length;
  }
  return count;
}

type GT = ReturnType<typeof useGT>;

/** A failed bot action in plain words; the raw text goes behind Details. */
export const errorText = (error: unknown, gt: GT = gtFallback) => {
  const { reason } = describeError(error);
  return reason === undefined
    ? gt`Something went wrong. Try again.`
    : `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`;
};

/** The reason inside a sentence, such as "Couldn't save Nova's settings: <reason>." */
export const errorReason = (error: unknown, gt: GT = gtFallback) =>
  describeError(error).reason ?? gt`something went wrong`;

/** The server's code for a failed bot action, which picks its title and action. */
export const errorCode = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;

/** Holds each computer's Notifications card while its list fails to load. */
const releaseNotices = new Map<EnvironmentId, () => void>();

function releaseNotice(environmentId: EnvironmentId) {
  releaseNotices.get(environmentId)?.();
  releaseNotices.delete(environmentId);
}

/**
 * One list per environment, shared by every mounted view, so a change costs one request
 * however many sidebars, headers and pages show bots.
 */
const botLists = createBotLists({
  client: readTasksWebClient,
  onLoad: (environmentId, bots) => {
    rememberBotChats(environmentId, bots);
    carryOverBotOrder(environmentId, bots);
  },
  onSettle: releaseNotice,
  onFailure: (environmentId, cause, retry) => {
    const previous = releaseNotices.get(environmentId);
    releaseNotices.set(
      environmentId,
      holdClientNotice(
        {
          id: "bots:list",
          environmentId,
          severity: "error",
          title: (computer: string) => msg`Bots didn't load on ${{ computer }}`,
          message: msg("The list shows what it had before."),
          detail: describeError(cause).detail ?? String(cause),
        },
        retry,
      ),
    );
    previous?.();
  },
});

/** Refetches every shown bot list after a write from this client. */
export const botsChanged = botLists.refreshShown;

/** Saves the order of a computer's bots there, for every client. */
export const reorderBots = botLists.reorder;

/** Whether the environment's server answered that it predates bots. */
export function readBotsUnsupported(environmentId: EnvironmentId) {
  return botLists.read(environmentId).unsupported;
}

/** The environment's bots as last shown; null before a list has loaded. */
export const readShownBots = botLists.readShown;

export const subscribeBots = botLists.subscribe;

const noBots = () => () => {};

export function useBots(environmentId: EnvironmentId) {
  const access = useTasksWebAccess(environmentId);
  const enabled = access.canReadAgents;
  // A new subscribe function would resubscribe, and the last unsubscribe closes the stream.
  const subscribe = useCallback(
    (listener: () => void) => (enabled ? subscribeBots(environmentId, listener) : noBots()),
    [environmentId, enabled],
  );
  const list = useSyncExternalStore(
    subscribe,
    () => (enabled ? botLists.read(environmentId) : EMPTY_BOT_LIST),
    () => EMPTY_BOT_LIST,
  );
  return { ...list, enabled: enabled && !list.unsupported };
}

/** One computer's part of the Bots section. */
export interface BotSectionList {
  readonly environmentId: EnvironmentId;
  readonly bots: ReadonlyArray<Bot>;
  /** False while its first load failed: `bots` is then empty, not the computer's bots. */
  readonly loaded: boolean;
}

/** Follows the given computers' Tasks access and, where it allows, their bot lists. */
function useSubscribeBotSectionLists(environmentIds: ReadonlyArray<EnvironmentId>) {
  const key = environmentIds.join("\n");
  return useCallback(
    (listener: () => void) => {
      const ids = key ? (key.split("\n") as Array<EnvironmentId>) : [];
      // Lists are read only where Tasks access allows it, which can change while subscribed.
      const stops = new Map<EnvironmentId, () => void>();
      const follow = () => {
        for (const environmentId of ids) {
          const readable = readTasksWebAccess(environmentId).canReadAgents;
          const stop = stops.get(environmentId);
          if (readable && !stop) stops.set(environmentId, subscribeBots(environmentId, listener));
          if (!readable && stop) {
            stop();
            stops.delete(environmentId);
          }
        }
      };
      follow();
      const stopAccess = subscribeTasksWebAccess(() => {
        follow();
        listener();
      });
      return () => {
        stopAccess();
        for (const stop of stops.values()) stop();
      };
    },
    [key],
  );
}

/**
 * `rememberedBotChatKeys` as a store snapshot, one key per line, so it is read again when a
 * computer's access is decided or its list loads.
 */
export function useRememberedBotChatKeys(environmentIds: ReadonlyArray<EnvironmentId>): string {
  const subscribe = useSubscribeBotSectionLists(environmentIds);
  const read = () => rememberedBotChatKeys(environmentIds).join("\n");
  return useSyncExternalStore(subscribe, read, read);
}

export function useRememberedBotCount(environmentIds: ReadonlyArray<EnvironmentId>): number | null {
  const subscribe = useSubscribeBotSectionLists(environmentIds);
  const read = () => rememberedBotCount(environmentIds);
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * The lists, in the given environments' order, that the one Bots section merges: those that
 * answered, or failed in a way worth showing. One still loading or whose server predates bots
 * adds nothing.
 */
export function useBotSectionLists(
  environmentIds: ReadonlyArray<EnvironmentId>,
): ReadonlyArray<BotSectionList> {
  const subscribe = useSubscribeBotSectionLists(environmentIds);
  const read = () =>
    environmentIds
      .flatMap((environmentId) => {
        if (!readTasksWebAccess(environmentId).canReadAgents) return [];
        const list = botLists.read(environmentId);
        return !list.unsupported && (list.loaded || list.failed)
          ? [`${environmentId}\t${botLists.version(environmentId)}`]
          : [];
      })
      .join("\n");
  const shown = useSyncExternalStore(subscribe, read, read);
  return useMemo(
    () =>
      shown
        ? shown.split("\n").map((entry) => {
            const environmentId = entry.slice(0, entry.lastIndexOf("\t")) as EnvironmentId;
            const { bots, loaded } = botLists.read(environmentId);
            return { environmentId, bots, loaded };
          })
        : [],
    [shown],
  );
}

/** Navigation to a bot's page: an existing bot, a chat to turn into one, or a new bot. */
export function botPage(
  environmentId: EnvironmentId,
  target: { readonly bot: TaskAgentId } | { readonly thread: ThreadId } | null = null,
) {
  return { to: "/bots", search: { environment: environmentId, ...target } } as never;
}

export { isBotAgent };

/**
 * The bot's shape character. Portraits are hidden for now, so every bot draws its character,
 * and a bot that never chose a look draws the one its id derives.
 */
export function BotAvatar({
  id,
  appearance,
  state,
  size,
}: {
  readonly id: string;
  readonly appearance: BotAppearance | null | undefined;
  readonly state: BotCharacterState;
  readonly size: number;
}) {
  return (
    <ConfigurableBotCharacter
      appearance={appearance ?? defaultBotAppearance(id)}
      state={state}
      // The character leaves more room around its body than a portrait does, so it is
      // drawn a fifth larger to look the same size.
      size={Math.round(size * 1.2)}
      decorative
    />
  );
}

const noRequest = () => null;

/**
 * Whether a task from the bot's chat waits for an approval or an answer. Reads only
 * the shells of the runs the bot list names, and re-renders only when the answer changes.
 */
function useBotTaskRunRequest(environmentId: EnvironmentId, bot: Bot | undefined) {
  const key = (bot?.activeTaskRunThreadIds ?? []).join("\n");
  const chatTaskAsks = bot?.chatTaskAsks;
  const atoms = useMemo(
    () =>
      (key ? key.split("\n") : []).map((threadId) =>
        environmentThreadShells.threadShellAtom(
          scopeThreadRef(environmentId, ThreadId.make(threadId)),
        ),
      ),
    [environmentId, key],
  );
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = atoms.map((atom) => appAtomRegistry.subscribe(atom, listener));
      return () => {
        for (const stop of stops) stop();
      };
    },
    [atoms],
  );
  const read = useCallback(
    () =>
      botTaskRunRequest(
        atoms.map((atom) => appAtomRegistry.get(atom)),
        chatTaskAsks,
      ),
    [atoms, chatTaskAsks],
  );
  return botTaskRunRequestStatus(useSyncExternalStore(subscribe, read, noRequest));
}

export function useBotStatus(environmentId: EnvironmentId, bot: Bot | undefined) {
  const chatRef = bot ? scopeThreadRef(environmentId, bot.threadId) : null;
  const thread = useThreadShell(chatRef);
  const localLastVisitedAt = useUiStateStore((state) =>
    chatRef ? state.threadLastVisitedAtById[scopedThreadKey(chatRef)] : undefined,
  );
  // A finished run's thread is not in the shell; only a failure reads it, for its error class.
  const background = useOmittedThreadShell(
    bot?.latestTaskRun ? scopeThreadRef(environmentId, bot.latestTaskRun.threadId) : null,
    bot?.latestTaskRun?.status === "failed",
  );
  const taskRunRequest = useBotTaskRunRequest(environmentId, bot);
  const lastVisitedAt = thread
    ? resolveThreadLastVisitedAt(thread.lastVisitedAt, localLastVisitedAt)
    : undefined;
  return botStatus(
    botChatStatus(thread ? { ...thread, lastVisitedAt } : null),
    botTaskStatus(bot?.latestTaskRun?.status, background, {
      completedAt: bot?.latestTaskRun?.completedAt,
      lastVisitedAt,
    }),
    taskRunRequest,
  );
}
