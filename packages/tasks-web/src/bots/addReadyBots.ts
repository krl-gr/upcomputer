import { useNavigate } from "@tanstack/react-router";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { scheduledTaskDefaultModel } from "@t3tools/client-runtime/scheduled-task-model";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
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
import { randomUUID } from "../../../../apps/web/src/lib/utils.ts";
import { appAtomRegistry } from "../../../../apps/web/src/rpc/atomRegistry.ts";
import {
  readProject,
  useServerConfigs,
  waitForThreadShell,
} from "../../../../apps/web/src/state/entities.ts";
import { useEnvironmentProviders } from "../../../../apps/web/src/state/environments.ts";
import { environmentThreadShells } from "../../../../apps/web/src/state/threads.ts";
import { waitForAtomValue } from "../../../../apps/web/src/state/waitForAtomValue.ts";
import { errorReason } from "./botData.tsx";
import { saveNewBot, useNewBotProject } from "./newBot.ts";
import type { ReadyBot } from "./readyBots.ts";

/*
 * Ready bots added from the sidebar's card are saved at once, but none has a message yet. Each
 * says its first one when its chat first opens here, so adding six costs no six answers.
 */
const WAITING_STORAGE_KEY = "upcomputer:ready-bots-waiting";
const WaitingBots = Schema.Array(Schema.String);
const NONE: typeof WaitingBots.Type = [];
// With storage full or blocked, the note still holds until a reload.
const KEEP = { keepRejected: true };

/** Whether the added bot's first message is still to send. */
export function useReadyBotWaits(id: TaskAgentId): boolean {
  const [waiting] = useLocalStorage(WAITING_STORAGE_KEY, NONE, WaitingBots);
  return waiting.includes(id);
}

const starting = new Set<TaskAgentId>();

/**
 * Sends the added bot's first message. The bot waits until its chat has one, so a message that
 * never left is sent when the chat next opens.
 */
export async function startReadyBot(
  chat: ScopedThreadRef,
  id: TaskAgentId,
  send: () => void,
): Promise<void> {
  if (starting.has(id)) return;
  starting.add(id);
  send();
  const sent = await waitForAtomValue({
    registry: appAtomRegistry,
    atom: environmentThreadShells.threadShellAtom(chat),
    predicate: (thread) => thread !== null && thread.latestUserMessageAt !== null,
    timeoutMs: 15_000,
  });
  starting.delete(id);
  if (!sent) return;
  writeLocalStorageValue(
    WAITING_STORAGE_KEY,
    (waiting) => waiting.filter((other) => other !== id),
    NONE,
    WaitingBots,
    KEEP,
  );
}

/** What the computer's new bots start on without a composer to choose it: the default model. */
function useDefaultBotModel(environmentId: EnvironmentId) {
  const config = useServerConfigs().get(environmentId);
  const providers = useEnvironmentProviders().get(environmentId);
  if (config === undefined || providers === undefined) return null;
  const { settings, managedPolicy } = config;
  return {
    settings,
    selectionFor: (project: Parameters<typeof scheduledTaskDefaultModel>[1]) =>
      scheduledTaskDefaultModel({ settings, providers, managedPolicy }, project),
  };
}

/** Whether an agent on the computer can answer, which a bot added without a composer needs. */
export function useCanAddReadyBots(environmentId: EnvironmentId): boolean {
  const model = useDefaultBotModel(environmentId);
  return model !== null && model.selectionFor(null) !== null;
}

/** Saves the ready bots in order, then opens the first one's chat, which starts it. */
export function useAddReadyBots(environmentId: EnvironmentId) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const findProject = useNewBotProject(environmentId);
  const model = useDefaultBotModel(environmentId);
  const { isMobile, setOpenMobile } = useSidebar();
  const add = async (ready: ReadonlyArray<ReadyBot>, opens = true): Promise<void> => {
    const project = await findProject();
    if (project === null || model === null) return;
    const { projectId } = project;
    const selection = model.selectionFor(readProject(project)) ?? undefined;
    const { defaultRuntimeMode } = resolveProjectSettings(model.settings, projectId).settings;
    let first: Bot | undefined;
    for (const [index, { name, look, instructions }] of ready.entries()) {
      const input = botWriteInput({
        id: TaskAgentId.make(`bot:${randomUUID()}`),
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
      const saved = await saveNewBot(environmentId, input).catch((cause: unknown) => {
        const left = ready.slice(index);
        // A retry leaves the person in the chat that opened already.
        const retryOpens = opens && index === 0;
        toastManager.add({
          type: "error",
          title: gt`Couldn't add every bot`,
          description: errorToastDescription(
            cause,
            undefined,
            gt`Couldn't add ${{ names: left.map((bot) => m(bot.name)).join(", ") }}: ${{ reason: errorReason(cause, gt) }}. Try again.`,
          ),
          actionProps: { children: gt`Retry`, onClick: () => void add(left, retryOpens) },
        });
        return null;
      });
      if (saved === null) break;
      first ??= saved;
      writeLocalStorageValue(
        WAITING_STORAGE_KEY,
        (waiting) => [...waiting, saved.agent.id],
        NONE,
        WaitingBots,
        KEEP,
      );
    }
    if (first === undefined || !opens) return;
    const { threadId } = first;
    if (!(await waitForThreadShell(scopeThreadRef(environmentId, threadId)))) return;
    if (isMobile) setOpenMobile(false);
    await navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
  };
  return (ready: ReadonlyArray<ReadyBot>) => add(ready);
}
