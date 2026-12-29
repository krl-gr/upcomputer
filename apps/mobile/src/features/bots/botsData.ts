import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { createBotLists } from "@t3tools/tasks-client/bots/botList";
import type { TasksWebAvailability } from "@t3tools/tasks-client/rpc";
import type { Bot } from "@t3tools/tasks-contracts/v1";
import { useCallback, useMemo, useSyncExternalStore } from "react";

import { scopedThreadKey } from "../../lib/scopedEntities";
import { useWorkspaceState } from "../../state/workspace";
import { readTasksAccess, readTasksClient, subscribeTasksAccess } from "../tasks/tasksRpc";
import { botChatKeys, botSectionOf, type BotSection } from "./botState";
import { savedBotLists } from "./savedBotLists";

/** Each computer's bot list, shared by the Bots section and the composer's `@` menu. */
export const botLists = createBotLists({ client: readTasksClient, onLoad: savedBotLists.save });

/** A computer's bots as last loaded, or as saved on the phone before they load; null if neither. */
export const readShownBots = (environmentId: EnvironmentId) =>
  botLists.readShown(environmentId) ?? savedBotLists.read(environmentId);

const ids = (key: string) => (key ? (key.split("\n") as Array<EnvironmentId>) : []);

/** The computers whose bots Chats shows: the chosen one, or every one, connected or away. */
export const chatsBotEnvironmentIds = (
  environments: ReadonlyArray<{ readonly environmentId: EnvironmentId }>,
  selectedEnvironmentId: EnvironmentId | null,
) =>
  selectedEnvironmentId === null
    ? environments.map((environment) => environment.environmentId)
    : [selectedEnvironmentId];

const seenConnected = new Set<EnvironmentId>();
/** Computers that went away after they had connected; their list reloads when they return. */
const awayAfterConnected = new Set<EnvironmentId>();

/**
 * Follows the connected computers' Tasks access and, where it allows, their bot lists; `key` and
 * `connectedKey` list the computers shown and the connected ones among them.
 */
export function subscribeBotLists(key: string, connectedKey: string, listener: () => void) {
  const connected = ids(connectedKey);
  for (const environmentId of ids(key)) {
    if (connected.includes(environmentId)) seenConnected.add(environmentId);
    else if (seenConnected.has(environmentId)) awayAfterConnected.add(environmentId);
  }
  const stops = new Map<EnvironmentId, () => void>();
  const follow = () => {
    for (const environmentId of connected) {
      const readable = readTasksAccess(environmentId).canReadAgents;
      const stop = stops.get(environmentId);
      if (readable && !stop) {
        stops.set(environmentId, botLists.subscribe(environmentId, listener));
        // The task stream that announces bot changes may still wait out its retry delay.
        if (awayAfterConnected.delete(environmentId)) botLists.refreshShown();
      }
      if (!readable && stop) {
        stop();
        stops.delete(environmentId);
      }
    }
  };
  follow();
  const stopAccess = subscribeTasksAccess(() => {
    follow();
    listener();
  });
  const stopSaved = savedBotLists.subscribe(listener);
  return () => {
    stopAccess();
    stopSaved();
    for (const stop of stops.values()) stop();
  };
}

/**
 * The given computers' parts of the Bots section, in their order. A computer that is away shows
 * the bots saved on the phone, so its bot chats stay out of Threads.
 */
export function useBotSections(
  environmentIds: ReadonlyArray<EnvironmentId>,
): ReadonlyArray<BotSection> {
  const { environments } = useWorkspaceState();
  const key = environmentIds.join("\n");
  const connectedKey = environmentIds
    .filter((environmentId) =>
      environments.some(
        (environment) =>
          environment.environmentId === environmentId &&
          environment.connectionState === "connected",
      ),
    )
    .join("\n");
  const subscribe = useCallback(
    (listener: () => void) => subscribeBotLists(key, connectedKey, listener),
    [key, connectedKey],
  );
  const read = () =>
    ids(key)
      .map((environmentId) => {
        const connected = ids(connectedKey).includes(environmentId);
        // Tasks access is asked only once connected, so its retries do not delay the first answer.
        const availability = connected ? readTasksAccess(environmentId).availability : "loading";
        return `${availability}\t${botLists.version(environmentId)}\t${connected}`;
      })
      .join("\n") + `\n${savedBotLists.version()}`;
  const snapshot = useSyncExternalStore(subscribe, read, read);
  return useMemo(
    () =>
      ids(key).flatMap((environmentId, index) => {
        const [availability, , connected] = snapshot.split("\n")[index]?.split("\t") ?? [];
        const section = botSectionOf(
          environmentId,
          availability as TasksWebAvailability,
          botLists.read(environmentId),
          { saved: savedBotLists.read(environmentId), connected: connected === "true" },
        );
        return section === null ? [] : [section];
      }),
    [key, snapshot],
  );
}

/** Chats without the bot chats, which the Bots section lists, as on the desktop. */
export function useWithoutBotChats(
  threads: ReadonlyArray<EnvironmentThreadShell>,
  environmentIds: ReadonlyArray<EnvironmentId>,
): ReadonlyArray<EnvironmentThreadShell> {
  const sections = useBotSections(environmentIds);
  const chats = useMemo(() => botChatKeys(sections), [sections]);
  return useMemo(
    () =>
      chats.size === 0
        ? threads
        : threads.filter((thread) => !chats.has(scopedThreadKey(thread.environmentId, thread.id))),
    [chats, threads],
  );
}

const NO_BOTS: ReadonlyArray<Bot> = [];

/** One computer's bots for the composer, kept loaded while it is open. */
export function useComposerBots(environmentId: EnvironmentId | null): ReadonlyArray<Bot> {
  const sections = useBotSections(environmentId === null ? [] : [environmentId]);
  const section = sections[0];
  return section?.state === "ready" ? section.bots : NO_BOTS;
}

/** The bot whose chat this thread is, once its computer's bot list has loaded. */
export function useThreadBot(
  environmentId: EnvironmentId | null,
  threadId: ThreadId | null,
): Bot | null {
  const bots = useComposerBots(threadId === null ? null : environmentId);
  return threadId === null ? null : (bots.find((bot) => bot.threadId === threadId) ?? null);
}
