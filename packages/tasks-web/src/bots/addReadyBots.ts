import { useEffect, useEffectEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { scheduledTaskDefaultModel } from "@t3tools/client-runtime/scheduled-task-model";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { botWriteInput } from "@t3tools/tasks-client/bots/botForm";
import { TaskAgentId, type Bot } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";
import { useGT, useMessages } from "gt-react";

import { errorToastDescription } from "../../../../apps/web/src/components/errors/ErrorDetails.tsx";
import { useSidebar } from "../../../../apps/web/src/components/ui/sidebar.tsx";
import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import {
  useLocalStorage,
  writeLocalStorageValue,
} from "../../../../apps/web/src/hooks/useLocalStorage.ts";
import { useScratchProject } from "../../../../apps/web/src/hooks/useScratchProject.ts";
import { newMessageId, randomUUID } from "../../../../apps/web/src/lib/utils.ts";
import {
  deriveProviderInstanceEntries,
  isProviderInstanceRunnable,
} from "../../../../apps/web/src/providerInstances.ts";
import { useSidebarProjectScope } from "../../../../apps/web/src/sidebarProjects/sidebarProjectScope.ts";
import {
  readProject,
  readThreadShell,
  useServerConfigs,
  useThreadShell,
  waitForThreadShell,
} from "../../../../apps/web/src/state/entities.ts";
import { useEnvironmentProviders } from "../../../../apps/web/src/state/environments.ts";
import { threadEnvironment } from "../../../../apps/web/src/state/threads.ts";
import { useOrchestrationCommand } from "../../../../apps/web/src/state/use-orchestration-command.ts";
import { readTasksWebClient } from "../environmentApi.ts";
import { pickerProjects, taskProjectsOf } from "../ui/taskProjects.ts";
import { useSidebarProjectSnapshots } from "../ui/useWorkspaceData.ts";
import { botsChanged, errorReason } from "./botData.tsx";
import { READY_BOT_STARTER, type ReadyBot } from "./readyBots.ts";

/*
 * Ready bots added from the sidebar's card are saved at once, but none has a message yet. Each
 * gets its first one when its chat first opens here, so adding six costs no six answers.
 */
const WAITING_STORAGE_KEY = "upcomputer:ready-bots-waiting";
const WaitingBots = Schema.Array(Schema.String);
const NONE: typeof WaitingBots.Type = [];

function setWaiting(change: (waiting: typeof WaitingBots.Type) => typeof WaitingBots.Type) {
  // With storage full or blocked, the note still holds until a reload.
  writeLocalStorageValue(WAITING_STORAGE_KEY, change, NONE, WaitingBots, { keepRejected: true });
}

const starting = new Set<string>();

/**
 * Sends an added bot's first message once its chat is open and its agent can answer. It goes
 * straight to the server: the composer drops a message it is not ready for without a word. The
 * bot waits until the server has the message, so one that failed goes out at the next open.
 */
export function useStartReadyBot(environmentId: EnvironmentId, bot: Bot | undefined) {
  const gt = useGT();
  const m = useMessages();
  const [waiting] = useLocalStorage(WAITING_STORAGE_KEY, NONE, WaitingBots);
  const thread = useThreadShell(bot ? scopeThreadRef(environmentId, bot.threadId) : null);
  const providers = useEnvironmentProviders().get(environmentId);
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const start = async (added: Bot): Promise<void> => {
    const { id, name } = added.agent;
    const chat = readThreadShell(scopeThreadRef(environmentId, added.threadId));
    // Also true when a try that seemed to fail did reach the server.
    if (chat === null || chat.latestUserMessageAt !== null || starting.has(id)) return;
    starting.add(id);
    const result = await startTurn({
      environmentId,
      input: {
        threadId: added.threadId,
        message: {
          messageId: newMessageId(),
          role: "user",
          text: m(READY_BOT_STARTER),
          attachments: [],
        },
        runtimeMode: chat.runtimeMode,
        interactionMode: chat.interactionMode,
        waitForSession: true,
      },
    });
    starting.delete(id);
    if (result._tag === "Success") {
      setWaiting((ids) => ids.filter((other) => other !== id));
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    const error = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title: gt`Couldn't start ${{ name }}`,
      description: errorToastDescription(
        error,
        undefined,
        gt`Couldn't start ${{ name }}: ${{ reason: errorReason(error, gt) }}. Try again.`,
      ),
      actionProps: { children: gt`Retry`, onClick: () => void start(added) },
    });
  };
  const opened = bot?.agent.id;
  const canAnswer =
    thread !== null &&
    deriveProviderInstanceEntries(providers ?? []).some(
      (entry) =>
        entry.instanceId === thread.modelSelection.instanceId && isProviderInstanceRunnable(entry),
    );
  const starts =
    opened !== undefined &&
    waiting.includes(opened) &&
    canAnswer &&
    thread.latestUserMessageAt === null
      ? opened
      : null;
  const startOpened = useEffectEvent((id: string) => {
    if (bot?.agent.id === id) void start(bot);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opening the chat is what sends the added bot's first message to the server
  useEffect(() => {
    if (starts !== null) startOpened(starts);
  }, [starts]);
}

/** What the computer's new bots start on without a composer to choose it: the default model. */
function useDefaultBotModel(environmentId: EnvironmentId) {
  const config = useServerConfigs().get(environmentId);
  const providers = useEnvironmentProviders().get(environmentId);
  if (config === undefined || providers === undefined) return null;
  const { settings, managedPolicy } = config;
  const ready = deriveProviderInstanceEntries(providers)
    .filter(isProviderInstanceRunnable)
    .map((entry) => entry.snapshot);
  return {
    settings,
    selectionFor: (project: Parameters<typeof scheduledTaskDefaultModel>[1]) =>
      scheduledTaskDefaultModel({ settings, providers: ready, managedPolicy }, project),
  };
}

/** Whether an agent on the computer can answer, which a bot added without a composer needs. */
export function useCanAddReadyBots(environmentId: EnvironmentId): boolean {
  const model = useDefaultBotModel(environmentId);
  return model !== null && model.selectionFor(null) !== null;
}

/**
 * Finds the project the added bots work in: the first one the sidebar's Projects filter shows, so
 * they do not vanish from a filtered list, else the first of all, else a new one.
 */
function useReadyBotProject(environmentId: EnvironmentId) {
  const { openScratchProject } = useScratchProject();
  // The bots' own computer, even when the sidebar shows another one.
  const snapshots = useSidebarProjectSnapshots(false);
  const scope = useSidebarProjectScope();
  return async () => {
    const options = pickerProjects(
      taskProjectsOf(snapshots).filter((project) => project.environmentId === environmentId),
    );
    const scoped = options.find((project) =>
      scope?.some((ref) => ref.environmentId === environmentId && ref.projectId === project.id),
    );
    return (scoped ?? options[0] ?? (await openScratchProject(environmentId)))?.id ?? null;
  };
}

/** Saves the ready bots in order, then opens the first one's chat, which starts it. */
export function useAddReadyBots(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const findProject = useReadyBotProject(environmentId);
  const model = useDefaultBotModel(environmentId);
  const { isMobile, setOpenMobile } = useSidebar();
  // Each bot keeps one id across retries, so a save whose answer was lost is repaired, not doubled.
  const add = async (
    ready: ReadonlyArray<{ readonly bot: ReadyBot; readonly id: TaskAgentId }>,
    opens = true,
  ): Promise<void> => {
    const projectId = await findProject();
    if (projectId === null || model === null) return;
    const selection = model.selectionFor(readProject({ environmentId, projectId })) ?? undefined;
    const { defaultRuntimeMode } = resolveProjectSettings(model.settings, projectId).settings;
    let first: Bot | undefined;
    for (const [index, { bot, id }] of ready.entries()) {
      const { name, look, instructions } = bot;
      const input = botWriteInput({
        id,
        name: m(name),
        appearance: { ...look, accessory: "none" },
        instructions,
        projectId,
        selection,
        runtimeMode: defaultRuntimeMode,
        memoryMode: "upcomputer",
      });
      if (input === null) return;
      // One by one, so the list keeps the card's order.
      const saved = await readTasksWebClient(environmentId)
        .bots.save(input)
        .catch((cause: unknown) => {
          const left = ready.slice(index);
          // A retry leaves the person in the chat that opened already.
          const retryOpens = opens && index === 0;
          toastManager.add({
            type: "error",
            title: gt`Couldn't add every bot`,
            description: errorToastDescription(
              cause,
              undefined,
              gt`Couldn't add ${{ names: left.map((entry) => m(entry.bot.name)).join(", ") }}: ${{ reason: errorReason(cause, gt) }}. Try again.`,
            ),
            actionProps: { children: gt`Retry`, onClick: () => void add(left, retryOpens) },
          });
          return null;
        });
      if (saved === null) break;
      first ??= saved;
      setWaiting((ids) => [...ids, saved.agent.id]);
      botsChanged();
    }
    if (first === undefined || !opens) return;
    const { threadId } = first;
    if (!(await waitForThreadShell(scopeThreadRef(environmentId, threadId)))) return;
    if (isMobile) setOpenMobile(false);
    await navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  };
  return (ready: ReadonlyArray<ReadyBot>) =>
    add(ready.map((bot) => ({ bot, id: TaskAgentId.make(`bot:${randomUUID()}`) })));
}
