import { useNavigate } from "@tanstack/react-router";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import type { RuntimeMode } from "@t3tools/contracts/providerPolicy";
import { DEFAULT_SERVER_SETTINGS } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import { botWriteInput } from "@t3tools/tasks-client/bots/botForm";
import {
  botChatThreadId,
  botIdOfChat,
  TaskAgentId,
  type Bot,
  type BotWriteInput,
} from "@t3tools/tasks-contracts/v1";
import { getMessages } from "gt-react";

import {
  composerDraftHasUserContent,
  DraftId,
  finalizePromotedDraftThreadByRef,
  useComposerDraftStore,
} from "../../../../apps/web/src/composerDraftStore.ts";
import { readComposerShownModel } from "../../../../apps/web/src/composerFooter/composerShownModel.ts";
import { useScratchProject } from "../../../../apps/web/src/hooks/useScratchProject.ts";
import { hasExplicitComposerModelSelection } from "../../../../apps/web/src/lib/chatThreadActions.ts";
import { newDraftId, randomUUID } from "../../../../apps/web/src/lib/utils.ts";
import type { ExperimentalWebDraftThread } from "../../../../apps/web/src/product/WebFeature.ts";
import { appAtomRegistry } from "../../../../apps/web/src/rpc/atomRegistry.ts";
import { useSidebarProjectScope } from "../../../../apps/web/src/sidebarProjects/sidebarProjectScope.ts";
import { readThreadShell, waitForThreadShell } from "../../../../apps/web/src/state/entities.ts";
import { environmentServerConfigsAtom } from "../../../../apps/web/src/state/server.ts";
import { readTasksWebClient } from "../environmentApi.ts";
import { pickerProjects, taskProjectsOf } from "../ui/taskProjects.ts";
import { useSidebarProjectSnapshots } from "../ui/useWorkspaceData.ts";
import { botsChanged, type BotSectionList } from "./botData.tsx";
import { newBotProject, type NewBot } from "./newBotRows.ts";
import { chooseNewBotLook, readNewBotStart } from "./newBotStart.ts";

/*
 * A new bot is an unsent chat until the person does something with it: its first message, or the
 * first change in its settings, creates the bot. Opening and leaving one creates nothing, as with
 * a new thread. The draft's thread id names the bot, so its face and id stay the same once saved.
 */

/** The bots this client created or is creating, until their computer's list has them. */
const creations = new Map<TaskAgentId, Promise<Bot>>();

/** Whether this client has sent the bot to its computer, whose list may not have it yet. */
export const isNewBotCreated = (id: TaskAgentId) => creations.has(id);

export function saveNewBot(environmentId: EnvironmentId, input: BotWriteInput): Promise<Bot> {
  const saving = readTasksWebClient(environmentId).bots.save(input);
  creations.set(input.id, saving);
  return saving.then(
    (bot) => {
      botsChanged();
      return bot;
    },
    (cause: unknown) => {
      if (creations.get(input.id) === saving) creations.delete(input.id);
      throw cause;
    },
  );
}

/** Creates the bot from its settings. Its chat then opens as saved, with any text typed so far. */
export async function createNewBotFromSettings(environmentId: EnvironmentId, input: BotWriteInput) {
  const bot = await saveNewBot(environmentId, input);
  const chat = scopeThreadRef(environmentId, bot.threadId);
  void waitForThreadShell(chat).then((ready) => {
    if (ready) finalizePromotedDraftThreadByRef(chat);
  });
}

/** Creates the bot its first message is for, with the model and permissions its composer shows. */
export async function createNewBotForMessage(draft: ExperimentalWebDraftThread): Promise<void> {
  const id = botIdOfChat(draft.threadId);
  if (id === null) return;
  // Its settings may have created it a moment ago; saving the defaults would undo them.
  if (creations.has(id)) {
    await creations.get(id);
    return;
  }
  const m = await getMessages();
  const start = readNewBotStart(id);
  const input = botWriteInput({
    id,
    name: m(start.name),
    appearance: start.look,
    instructions: start.instructions,
    projectId: draft.projectId,
    selection: draft.modelSelection,
    runtimeMode: draft.runtimeMode,
    memoryMode: "upcomputer",
  });
  if (input !== null) await saveNewBot(draft.environmentId, input);
}

/** The computer's new bot chat to open: the untouched one it already has, else a fresh one. */
function prepareNewBotChat(
  project: ScopedProjectRef,
  lists: ReadonlyArray<BotSectionList>,
): DraftId {
  const { environmentId, projectId } = project;
  const store = useComposerDraftStore.getState();
  const key = `new-bot:${environmentId}`;
  const stored = store.getDraftSessionByLogicalProjectKey(key);
  const storedId = stored === null ? null : botIdOfChat(stored.threadId);
  const untouched =
    stored !== null &&
    storedId !== null &&
    !creations.has(storedId) &&
    readThreadShell(scopeThreadRef(environmentId, stored.threadId)) === null &&
    !composerDraftHasUserContent(store.getComposerDraft(stored.draftId))
      ? stored
      : null;
  const settings =
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.settings ??
    DEFAULT_SERVER_SETTINGS;
  const draftId = untouched?.draftId ?? newDraftId();
  const botId = (untouched && storedId) ?? TaskAgentId.make(`bot:${randomUUID()}`);
  chooseNewBotLook(botId, lists, isNewBotCreated);
  store.setLogicalProjectDraftThreadId(key, project, draftId, {
    threadId: botChatThreadId(botId),
    // The bot lives on the computer it was opened on, not on whichever one has room.
    environmentSelection: "manual",
    envMode: "local",
    runtimeMode: resolveProjectSettings(settings, projectId).settings.defaultRuntimeMode,
  });
  return draftId;
}

/** Finds the project a new bot on the computer starts in, making one when there is none. */
export function useNewBotProject(environmentId: EnvironmentId) {
  const { openScratchProject } = useScratchProject();
  // The bot's own computer, even when the sidebar shows another one.
  const snapshots = useSidebarProjectSnapshots(false);
  const scope = useSidebarProjectScope();
  return async () => {
    const options = pickerProjects(
      taskProjectsOf(snapshots).filter((project) => project.environmentId === environmentId),
    );
    const project = newBotProject(options, scope) ?? (await openScratchProject(environmentId));
    return project ? scopeProjectRef(environmentId, ProjectId.make(project.id)) : null;
  };
}

/** Opens the computer's new bot chat, ready to type in. `lists` are the bots it should not look like. */
export function useOpenNewBot(environmentId: EnvironmentId, lists: ReadonlyArray<BotSectionList>) {
  const navigate = useNavigate();
  const findProject = useNewBotProject(environmentId);
  return async () => {
    const project = await findProject();
    if (project === null) return;
    await navigate({
      to: "/draft/$draftId",
      params: { draftId: prepareNewBotChat(project, lists) },
    });
  };
}

const NO_NEW_BOTS: ReadonlyArray<NewBot> = [];

/** The new bots' chats, oldest first. One whose bot exists by now stays until its chat opens. */
export function useNewBots(): ReadonlyArray<NewBot> {
  // Text compares equal while nothing shown changed, so typing re-renders no list.
  const rows = useComposerDraftStore((store) =>
    Object.entries(store.draftThreadsByThreadKey)
      .flatMap(([draftId, session]) => {
        if (botIdOfChat(session.threadId) === null) return [];
        const written = composerDraftHasUserContent(store.draftsByThreadKey[draftId]);
        return [
          [
            session.createdAt,
            draftId,
            session.environmentId,
            session.projectId,
            session.threadId,
            written,
          ].join("\t"),
        ];
      })
      .toSorted()
      .join("\n"),
  );
  if (rows === "") return NO_NEW_BOTS;
  return rows.split("\n").map((row) => {
    const [, draftId, environmentId, projectId, thread, written] = row.split("\t");
    const threadId = ThreadId.make(thread!);
    return {
      draftId: DraftId.make(draftId!),
      environmentId: EnvironmentId.make(environmentId!),
      projectId: ProjectId.make(projectId!),
      threadId,
      botId: botIdOfChat(threadId)!,
      written: written === "true",
    };
  });
}

/** Whether the chat is a new bot's, not sent to yet. */
export function useIsNewBotChat(environmentId: EnvironmentId, threadId: ThreadId): boolean {
  return useComposerDraftStore(
    (store) =>
      botIdOfChat(threadId) !== null &&
      store.getDraftSessionByRef(scopeThreadRef(environmentId, threadId)) !== null,
  );
}

/** What a new bot's settings start from: its chat's project and what its composer shows. */
export function readNewBotSettings(environmentId: EnvironmentId, botId: TaskAgentId) {
  const store = useComposerDraftStore.getState();
  const chat = scopeThreadRef(environmentId, botChatThreadId(botId));
  const session = store.getDraftSessionByRef(chat);
  if (session === null) return null;
  const draft = store.getComposerDraft(chat);
  const shown = readComposerShownModel(environmentId, session.threadId);
  const settings =
    appAtomRegistry.get(environmentServerConfigsAtom).get(environmentId)?.settings ??
    DEFAULT_SERVER_SETTINGS;
  const runtimeMode: RuntimeMode = draft?.runtimeMode ?? session.runtimeMode;
  return {
    projectId: session.projectId,
    runtimeMode,
    modelSelection:
      draft?.activeProvider && hasExplicitComposerModelSelection(draft)
        ? draft.modelSelectionByProvider[draft.activeProvider]
        : shown?.kind === "model"
          ? shown.selection
          : undefined,
    // Opened without its chat, as after a reload here.
    defaultModelSelection:
      resolveProjectSettings(settings, session.projectId).settings.defaultModelSelection ??
      undefined,
  };
}
