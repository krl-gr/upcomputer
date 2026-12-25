import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { Navigate, useCanGoBack, useLocation, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, ArrowLeftIcon, BanIcon, DicesIcon, InfoIcon, XIcon } from "lucide-react";
import { n as gtN, part, plural, useGT, useMessages } from "gt-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { describeError } from "@t3tools/client-runtime/errors";
import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import { DEFAULT_RUNTIME_MODE, type RuntimeMode } from "@t3tools/contracts/providerPolicy";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  BOTS_RPC_METHODS,
  botChatThreadId,
  botMemoryContext,
  TaskAgentId,
  type Bot,
  type BotAppearance,
  type BotMemory,
  type BotMemoryMode,
  defaultBotAppearance,
} from "@t3tools/tasks-contracts/v1";
import {
  useServerConfigs,
  useThreadShell,
  waitForThreadShell,
} from "../../../../apps/web/src/state/entities.ts";
import {
  useEnvironmentProviders,
  usePrimaryEnvironmentId,
} from "../../../../apps/web/src/state/environments.ts";
import { usePrimarySettings } from "../../../../apps/web/src/hooks/useSettings.ts";
import {
  deriveProviderInstanceEntries,
  getDefaultProviderInstanceModel,
  resolveDefaultProviderModelSelection,
} from "../../../../apps/web/src/providerInstances.ts";
import { getAppModelOptionsForInstance } from "../../../../apps/web/src/modelSelection.ts";
import { ProviderModelPicker } from "../../../../apps/web/src/components/chat/ProviderModelPicker.tsx";
import { TraitsPicker } from "../../../../apps/web/src/components/chat/TraitsPicker.tsx";
import {
  runtimeModeConfig,
  runtimeModeOptions,
} from "../../../../apps/web/src/components/chat/runtimeModeConfig.ts";
import { ProjectFavicon } from "../../../../apps/web/src/components/ProjectFavicon.tsx";
import { WorkspacePageContainer } from "../../../../apps/web/src/components/WorkspacePageContainer.tsx";
import {
  scrollToSettingsTarget,
  SettingsRow,
  SettingsSection,
} from "../../../../apps/web/src/components/settings/settingsLayout.tsx";
import {
  ErrorDetails,
  errorToastDescription,
} from "../../../../apps/web/src/components/errors/ErrorDetails.tsx";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../../../apps/web/src/components/ui/alert-dialog.tsx";
import { Button } from "../../../../apps/web/src/components/ui/button.tsx";
import { Input } from "../../../../apps/web/src/components/ui/input.tsx";
import { Textarea } from "../../../../apps/web/src/components/ui/textarea.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../../apps/web/src/components/ui/select.tsx";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "../../../../apps/web/src/components/ui/tooltip.tsx";
import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import {
  BotAccessoryIcon,
  ConfigurableBotCharacter,
  botAppearanceCatalog,
} from "../../../../apps/web/src/components/bot-character-configurable/ConfigurableBotCharacter.tsx";
import { useExperimentalFeatureRpcPermission } from "../../../../apps/web/src/extensionApi.ts";
import { formatRelativeTimeLabel } from "@t3tools/client-runtime/relative-time";
import { ensureLocalApi } from "../../../../apps/web/src/localApi.ts";
import { cn, randomUUID } from "../../../../apps/web/src/lib/utils.ts";
import { readTasksWebClient } from "../environmentApi.ts";
import type { TasksWebProject } from "../ui/shared.ts";
import { pickerProjectFor, pickerProjects, taskProjectsOf } from "../ui/taskProjects.ts";
import { useSidebarProjectSnapshots } from "../ui/useWorkspaceData.ts";
import { WorkspaceViewLayout } from "../ui/WorkspaceViewLayout.tsx";
import {
  botProjectSaveEnded,
  botProjectSent,
  botProjectSynced,
  type BotProjectSync,
  botWriteInput,
  DEFAULT_BOT_INSTRUCTIONS,
  randomBotAppearance,
} from "@t3tools/tasks-client/bots/botForm";
import { isBotArchived } from "@t3tools/tasks-client/bots/bots";
import { useBotArchive } from "./botArchive.tsx";
import { useAutosave } from "./botAutosave.ts";
import {
  BOT_MODEL_SECTION,
  botsChanged,
  errorCode,
  errorReason,
  errorText,
  useBots,
  useBotStatus,
} from "./botData.tsx";
import { type BotCharacterState } from "./botStatus.ts";
import {
  createNewBotFromSettings,
  isNewBotCreated,
  readNewBotSettings,
  useIsNewBotChat,
} from "./newBot.ts";
import { readNewBotStart } from "./newBotStart.ts";

const NO_SERVER_PROVIDERS: ReadonlyArray<ServerProvider> = [];

const readSearchString = (search: Record<string, unknown>, key: string) => {
  const value = search[key];
  return typeof value === "string" && value.length > 0 ? value : null;
};

/**
 * `/bots`: one bot's page. `bot` opens a bot, saved or new, and `thread` turns that chat
 * into a bot (or opens its bot).
 */
export default function BotRoute() {
  const search = useLocation({ select: (location) => location.search as Record<string, unknown> });
  const primary = usePrimaryEnvironmentId();
  const environment = readSearchString(search, "environment");
  const environmentId = environment ? EnvironmentId.make(environment) : primary;
  if (!environmentId) return null;
  return (
    <BotRouteContent
      environmentId={environmentId}
      botId={readSearchString(search, "bot")}
      threadId={readSearchString(search, "thread")}
    />
  );
}

function BotRouteContent({
  environmentId,
  botId,
  threadId,
}: {
  readonly environmentId: EnvironmentId;
  readonly botId: string | null;
  readonly threadId: string | null;
}) {
  const gt = useGT();
  const { bots, loaded, failed } = useBots(environmentId);
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const bot = bots.find((item) =>
    botId ? item.agent.id === botId : threadId !== null && item.threadId === threadId,
  );
  const newBotId = botId === null ? null : TaskAgentId.make(botId);
  const isNewBotChat = useIsNewBotChat(
    environmentId,
    newBotId === null ? NO_THREAD : botChatThreadId(newBotId),
  );
  const back = () => {
    if (canGoBack) window.history.back();
    else void navigate({ to: "/" });
  };
  if (bot) {
    return <BotForm key={bot.agent.id} environmentId={environmentId} bot={bot} onBack={back} />;
  }
  // The same key as the saved bot's form: the first change creates the bot under the open page.
  if (newBotId !== null && (isNewBotChat || isNewBotCreated(newBotId))) {
    return (
      <BotForm key={newBotId} environmentId={environmentId} newBotId={newBotId} onBack={back} />
    );
  }
  if (botId) {
    return (
      <WorkspaceViewLayout title={gt`Bot`} onNavigateBack={back} navigateOnEscape={false}>
        <p className="py-6 text-sm text-muted-foreground">
          {failed ? gt`Couldn't load bots.` : loaded ? gt`This bot no longer exists.` : ""}
        </p>
      </WorkspaceViewLayout>
    );
  }
  // A chat may already be a bot; wait for the list before offering to convert it.
  if (threadId === null) return <Navigate to="/" replace />;
  if (!loaded) return null;
  return (
    <BotForm
      key={threadId}
      environmentId={environmentId}
      threadId={ThreadId.make(threadId)}
      onBack={back}
    />
  );
}

const NO_THREAD = ThreadId.make("none");

function BotForm({
  environmentId,
  bot,
  newBotId,
  threadId,
  onBack,
}: {
  readonly environmentId: EnvironmentId;
  readonly bot?: Bot;
  /** A new bot with no message yet: its first change here creates it. */
  readonly newBotId?: TaskAgentId;
  /** A chat to turn into a bot. */
  readonly threadId?: ThreadId;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  // The bot's own computer, even when the sidebar shows another one.
  const snapshots = useSidebarProjectSnapshots(false);
  const projects = useMemo(
    () => taskProjectsOf(snapshots).filter((project) => project.environmentId === environmentId),
    [environmentId, snapshots],
  );
  const projectOptions = pickerProjects(projects);
  const source = useThreadShell(threadId ? scopeThreadRef(environmentId, threadId) : null);
  const status = useBotStatus(environmentId, bot);
  const navigate = useNavigate();
  const client = readTasksWebClient(environmentId).bots;
  const [id] = useState(
    () => bot?.agent.id ?? newBotId ?? TaskAgentId.make(`bot:${threadId ?? randomUUID()}`),
  );
  const [chatSettings] = useState(() =>
    newBotId === undefined ? null : readNewBotSettings(environmentId, newBotId),
  );
  const [start] = useState(() => (newBotId === undefined ? null : readNewBotStart(newBotId)));
  const [name, setName] = useState(
    bot?.agent.name ?? source?.title ?? (start ? m(start.name) : gt`New bot`),
  );
  // A rename made elsewhere, such as in the chat or by an agent, shows here unless the field
  // holds typing not saved yet. Left stale, the next save of another field would undo it.
  const [savedName, setSavedName] = useState(bot?.agent.name);
  if (bot && bot.agent.name !== savedName) {
    setSavedName(bot.agent.name);
    if (name === savedName) setName(bot.agent.name);
  }
  const [appearance, setAppearance] = useState<BotAppearance>(
    () => bot?.appearance ?? start?.look ?? defaultBotAppearance(id),
  );
  const [instructions, setInstructions] = useState(
    bot?.agent.config.instructions ?? start?.instructions ?? DEFAULT_BOT_INSTRUCTIONS,
  );
  const initialProject =
    bot?.projectId ?? source?.projectId ?? chatSettings?.projectId ?? projectOptions[0]?.id ?? null;
  const [projectId, setProjectId] = useState<ProjectId | null>(initialProject);
  // The chat's workspace actions move the bot too; left stale, the next save moves the chat back.
  const [projectSync, setProjectSync] = useState<BotProjectSync>({
    saved: bot?.projectId,
    sent: [],
    saving: false,
  });
  // Each loaded bot list brings new bot objects.
  const [syncedBot, setSyncedBot] = useState(bot);
  if (bot && bot !== syncedBot) {
    setSyncedBot(bot);
    const next = botProjectSynced(projectSync, bot.projectId, projectId);
    setProjectSync(next.sync);
    if (next.picked !== projectId) setProjectId(next.picked);
  }
  const selectedProject = projects.find((project) => project.id === projectId);
  const selectedProjectOption = selectedProject
    ? pickerProjectFor(projectOptions, selectedProject)
    : undefined;
  const [selectedOverride, setSelection] = useState<ModelSelection | undefined>(
    bot?.agent.config.modelSelection ??
      source?.modelSelection ??
      chatSettings?.modelSelection ??
      projectOptions.find((project) => project.id === initialProject)?.defaultModelSelection ??
      chatSettings?.defaultModelSelection,
  );
  const [memoryMode, setMemoryMode] = useState<BotMemoryMode>(bot?.memoryMode ?? "upcomputer");
  // A switch made elsewhere, such as by an agent, shows here; left stale, the next save undoes it.
  const [savedMemoryMode, setSavedMemoryMode] = useState(bot?.memoryMode);
  if (bot && bot.memoryMode !== savedMemoryMode) {
    setSavedMemoryMode(bot.memoryMode);
    if (bot.memoryMode !== undefined) setMemoryMode(bot.memoryMode);
  }
  // A chat turned into a bot keeps its permissions; a new bot gets a new thread's.
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>(
    bot?.agent.config.runtimeMode ??
      source?.runtimeMode ??
      chatSettings?.runtimeMode ??
      DEFAULT_RUNTIME_MODE,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Why the chat could not become a bot, shown in a dialog.
  const [adoptRefusal, setAdoptRefusal] = useState<string | null>(null);
  const [removal, setRemoval] = useState<number | null>(null);
  const canWrite = useExperimentalFeatureRpcPermission(environmentId, BOTS_RPC_METHODS.save);
  const botArchive = useBotArchive();
  const archived = bot !== undefined && isBotArchived(bot);
  const providersByEnvironment = useEnvironmentProviders();
  const configs = useServerConfigs();
  const settings = usePrimarySettings();
  const serverProviders = providersByEnvironment.get(environmentId) ?? NO_SERVER_PROVIDERS;
  const providers = useMemo(
    () => deriveProviderInstanceEntries(serverProviders),
    [serverProviders],
  );
  const fallbackInstance = providers.find((entry) => entry.enabled)?.instanceId;
  const fallbackModel = fallbackInstance
    ? getDefaultProviderInstanceModel(serverProviders, fallbackInstance)
    : null;
  const selection =
    selectedOverride ??
    resolveDefaultProviderModelSelection(serverProviders, null) ??
    (fallbackInstance && fallbackModel
      ? { instanceId: fallbackInstance, model: fallbackModel }
      : undefined);
  const selectedProvider = selection
    ? providers.find((entry) => entry.instanceId === selection.instanceId)
    : undefined;
  const models = useMemo(
    () =>
      new Map(
        providers.map((entry) => [
          entry.instanceId,
          getAppModelOptionsForInstance(settings, entry),
        ]),
      ),
    [providers, settings],
  );
  const editable = canWrite && !busy;
  const PermissionIcon = runtimeModeConfig[runtimeMode].icon;
  const draft = botWriteInput(
    {
      id,
      ...(threadId ? { threadId } : {}),
      name,
      appearance,
      instructions,
      projectId,
      selection,
      runtimeMode,
      memoryMode,
    },
    bot?.agent,
  );
  // Opening a new bot's settings creates nothing. Models load late, so only the person's own
  // changes count, not every difference in `draft`.
  const changes = JSON.stringify([
    name,
    appearance,
    instructions,
    projectId,
    selectedOverride,
    runtimeMode,
  ]);
  const [untouched] = useState(changes);
  const [creating, setCreating] = useState(false);
  const saves =
    bot !== undefined || (newBotId !== undefined && (creating || changes !== untouched));
  // The failure toast's Retry runs after render, once `autosave` exists.
  const retrySave = useRef(() => {});
  // A bot saves as it changes; a chat being turned into one waits for Create.
  const autosave = useAutosave(saves ? draft : null, async (input) => {
    try {
      setProjectSync((sync) => botProjectSent(sync, input.projectId));
      setCreating(true);
      await (bot ? client.save(input) : createNewBotFromSettings(environmentId, input));
      setProjectSync((sync) => botProjectSaveEnded(sync, input.projectId, true));
      setError(null);
      botsChanged();
    } catch (cause) {
      setProjectSync((sync) => botProjectSaveEnded(sync, input.projectId, false));
      setError(cause);
      toastManager.add({
        type: "error",
        title: gt`Couldn't save the bot`,
        description: errorToastDescription(
          cause,
          undefined,
          gt`Couldn't save ${{ name: input.name }}'s settings: ${{ reason: errorReason(cause, gt) }}. Try again.`,
        ),
        actionProps: { children: gt`Retry`, onClick: () => retrySave.current() },
      });
      throw cause;
    }
  });
  useEffect(() => {
    retrySave.current = () => autosave.schedule(0);
  }, [autosave]);
  const textKey = JSON.stringify([name, instructions]);
  const choiceKey = JSON.stringify([appearance, selection, runtimeMode, projectId, memoryMode]);
  // Text saves after a pause in typing or when the field loses focus; a pick saves at once.
  useEffect(() => {
    autosave.schedule(800);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- The key is the change that schedules a save.
  }, [autosave, textKey]);
  useEffect(() => {
    autosave.schedule(0);
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- The key is the change that schedules a save.
  }, [autosave, choiceKey]);
  const saveNow = () => autosave.schedule(0);

  const section = useLocation({ select: (location) => location.hash });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls once the page is on screen
  useEffect(() => {
    if (section === BOT_MODEL_SECTION) scrollToSettingsTarget(section);
  }, [section]);

  const act = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await run();
      botsChanged();
    } catch (cause) {
      if (errorCode(cause) === "bot_chat_unavailable") setAdoptRefusal(errorText(cause, gt));
      else setError(cause);
    } finally {
      setBusy(false);
    }
  };
  const create = () => {
    if (!draft) return;
    void act(async () => {
      const saved = await client.save(draft);
      const ready = await waitForThreadShell(scopeThreadRef(environmentId, saved.threadId));
      if (!ready) {
        throw new Error(
          gt`The bot was saved, but its chat has not reached this client. Reconnect and open it from Bots.`,
        );
      }
      await navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: saved.threadId },
      });
    });
  };
  const restoreNotices = (configs.get(environmentId)?.backgroundNotices ?? []).filter(
    (notice) => notice.id === `bots:restore:${id}` || notice.id === `bots:name:${id}`,
  );
  const remove = () => {
    if (!bot) return;
    // A save that lands after removal would recreate the bot.
    const saving = autosave.stop();
    void act(async () => {
      await saving;
      await client.remove({ agentId: id }).catch((cause: unknown) => {
        autosave.resume();
        throw cause;
      });
      await navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId, threadId: bot.threadId },
      });
    });
  };

  return (
    <WorkspaceViewLayout
      title={bot ? bot.agent.name : threadId ? gt`Turn into bot` : gt`New bot`}
      onNavigateBack={onBack}
      navigateOnEscape={false}
      inset={false}
      leadingAction={{
        ariaLabel: gt`Back`,
        track: "bots.back",
        icon: <ArrowLeftIcon className="size-4" />,
        onClick: onBack,
      }}
      action={
        bot || newBotId !== undefined
          ? undefined
          : {
              ariaLabel: gt`Create bot`,
              track: "bots.create_save",
              label: busy ? gt`Creating…` : gt`Create bot`,
              hideIcon: true,
              disabled: !editable || draft === null,
              onClick: create,
            }
      }
    >
      <WorkspacePageContainer>
        <BotError error={error} className="px-3 sm:px-4" />
        {bot && archived ? (
          <SettingsSection title={gt`Archived`} hideTitle data-bot-archived-notice="">
            <SettingsRow
              title={
                <span className="inline-flex items-center gap-2">
                  <ArchiveIcon className="size-3.5 text-muted-foreground" />
                  {gt`This bot is archived`}
                </span>
              }
              description={gt`It is hidden from Bots and starts no new work. Its chat, memory and tasks stay as they are.`}
              control={
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!editable}
                  onClick={() => botArchive.unarchive(environmentId, bot)}
                >
                  {gt`Unarchive`}
                </Button>
              }
            />
          </SettingsSection>
        ) : null}
        {bot && restoreNotices.length > 0 ? (
          <SettingsSection title={gt`Problems`} hideTitle>
            {restoreNotices.map((notice) => (
              <SettingsRow
                key={notice.id}
                title={notice.title}
                description={notice.message}
                control={
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!editable || draft === null}
                    onClick={() => {
                      if (draft) void act(() => client.save(draft));
                    }}
                  >
                    {gt`Save again`}
                  </Button>
                }
              >
                <div className="pb-2">
                  <ErrorDetails detail={notice.detail} />
                </div>
              </SettingsRow>
            ))}
          </SettingsSection>
        ) : null}
        <SettingsSection title={gt`Appearance`}>
          <div className="relative flex flex-col items-center gap-2 px-3 pt-6 pb-4 sm:px-4">
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost-muted"
                    className="absolute top-3 right-3"
                    aria-label={gt`Randomize appearance`}
                    data-track="bots.randomize_appearance"
                    disabled={!editable}
                    onClick={() => setAppearance(randomBotAppearance())}
                  >
                    <DicesIcon />
                  </Button>
                }
              />
              <TooltipPopup side="top">{gt`Randomize appearance`}</TooltipPopup>
            </Tooltip>
            <CharacterPreview appearance={appearance} state={status.state} />
            <div className="w-full max-w-sm text-lg font-semibold [&_input]:text-center">
              <Input
                unstyled
                aria-label={gt`Name`}
                placeholder={gt`Name`}
                value={name}
                disabled={!editable}
                aria-invalid={name.trim() === ""}
                onChange={(event) => setName(event.target.value)}
                onBlur={saveNow}
              />
            </div>
          </div>
          <AppearancePicker
            appearance={appearance}
            disabled={!editable}
            onAppearanceChange={setAppearance}
          />
        </SettingsSection>

        <SettingsSection title={gt`Instructions`} hideTitle>
          <SettingsRow title={gt`Instructions`}>
            <div className="pt-1 pb-2 text-sm text-foreground [&_textarea]:resize-none [&_textarea]:px-0">
              <Textarea
                unstyled
                aria-label={gt`Instructions`}
                placeholder={gt`What the bot does and how`}
                value={instructions}
                disabled={!editable}
                aria-invalid={instructions.trim() === ""}
                onChange={(event) => setInstructions(event.target.value)}
                onBlur={saveNow}
              />
            </div>
          </SettingsRow>
        </SettingsSection>

        <SettingsSection id={BOT_MODEL_SECTION} title={gt`Model`} hideTitle>
          <SettingsRow
            title={gt`Model`}
            control={
              selection ? (
                <div className="flex items-center gap-1">
                  <ProviderModelPicker
                    environmentId={environmentId}
                    activeInstanceId={selection.instanceId}
                    model={selection.model}
                    lockedProvider={null}
                    instanceEntries={providers}
                    modelOptionsByInstance={models}
                    disabled={!editable}
                    onInstanceModelChange={(instanceId, model) =>
                      setSelection({ instanceId, model })
                    }
                  />
                  {selectedProvider ? (
                    <TraitsPicker
                      provider={selectedProvider.driverKind}
                      instanceId={selection.instanceId}
                      models={selectedProvider.models}
                      model={selection.model}
                      modelOptions={selection.options}
                      onPromptEdit={setInstructions}
                      onModelOptionsChange={(options) =>
                        setSelection({
                          instanceId: selection.instanceId,
                          model: selection.model,
                          ...(options ? { options } : {}),
                        })
                      }
                      allowPromptInjectedEffort={false}
                    />
                  ) : null}
                </div>
              ) : (
                <span className="text-sm text-muted-foreground">
                  {gt`Configure a provider first`}
                </span>
              )
            }
          />
          <SettingsRow
            title={gt`Permissions`}
            description={gt`For the bot's chat and its background tasks.`}
            control={
              <Select
                value={runtimeMode}
                disabled={!editable}
                onValueChange={(value) => {
                  if (value) setRuntimeMode(value);
                }}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={gt`Permissions`}
                  data-track="bots.runtime_mode"
                >
                  <PermissionIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  <SelectValue>{m(runtimeModeConfig[runtimeMode].label)}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {runtimeModeOptions.map((mode) => {
                    const option = runtimeModeConfig[mode];
                    const Icon = option.icon;
                    return (
                      <SelectItem key={mode} value={mode} className="min-w-64">
                        <div className="grid gap-0.5">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                            {m(option.label)}
                          </span>
                          <span className="text-xs leading-4 text-muted-foreground">
                            {option.description}
                          </span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectPopup>
              </Select>
            }
          />
        </SettingsSection>

        <SettingsSection id={PROJECTS_SECTION_ID} title={gt`Project`} hideTitle>
          <SettingsRow
            title={gt`Project`}
            description={gt`Where the bot works. Its chat moves with it, and its memory stays the same.`}
            control={
              <Select
                value={selectedProjectOption?.id ?? projectId ?? ""}
                disabled={!editable || projects.length === 0}
                onValueChange={(value) => {
                  const next = projectOptions.find((project) => project.id === value);
                  if (next && next !== selectedProjectOption) setProjectId(next.id);
                }}
              >
                <SelectTrigger
                  aria-label={gt`Project`}
                  data-track="bots.project"
                  className="min-w-48"
                >
                  <SelectValue>
                    {selectedProject ? (
                      <ProjectLabel project={selectedProject} />
                    ) : (
                      gt`Choose a project`
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  {projectOptions.map((project) => (
                    <SelectItem key={project.id} value={project.id}>
                      <ProjectLabel project={project} />
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
        </SettingsSection>

        {bot ? (
          <>
            <MemorySections
              bot={bot}
              environmentId={environmentId}
              memoryMode={memoryMode}
              editable={editable}
              onMemoryModeChange={setMemoryMode}
            />
            <SettingsSection
              title={gt({
                context: "settings section that archives or removes a bot",
              })`Archive and remove`}
              data-bot-archive-section=""
            >
              {archived ? (
                <SettingsRow
                  title={gt`Unarchive bot`}
                  description={gt`Brings it back to Bots as it was. Its waiting tasks start again.`}
                  control={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!editable}
                      onClick={() => botArchive.unarchive(environmentId, bot)}
                    >
                      {gt`Unarchive`}
                    </Button>
                  }
                />
              ) : (
                <SettingsRow
                  title={gt`Archive bot`}
                  description={gt`Hides it from Bots, bot pickers and @. Its chat, memory and tasks stay, and you can bring it back from Settings, Archive.`}
                  control={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!editable}
                      onClick={() => botArchive.archive(environmentId, bot)}
                    >
                      {gt({ context: "button that archives a bot" })`Archive`}
                    </Button>
                  }
                />
              )}
              <SettingsRow
                title={gt`Remove bot`}
                description={gt`Deletes its memory. Its chat returns to Threads.`}
                control={
                  <Button
                    variant="destructive-outline"
                    size="sm"
                    disabled={!editable}
                    onClick={() => {
                      void client.memory({ agentId: id }).then(
                        (entries) => setRemoval(entries.length),
                        (cause: unknown) => setError(cause),
                      );
                    }}
                  >
                    {gt({ context: "button that removes a bot" })`Remove`}
                  </Button>
                }
              />
            </SettingsSection>
          </>
        ) : null}
      </WorkspacePageContainer>
      {botArchive.dialog}
      <AlertDialog
        open={removal !== null}
        onOpenChange={(open) => {
          if (!open) setRemoval(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{gt`Delete bot and its memory?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {gt`${{ name: bot?.agent.name ?? "" }} is a bot. Deleting it also deletes its ${plural({ count: removal ?? 0 }, { one: part`${gtN} memory`, other: part`${gtN} memories` })}, and its chat becomes a normal chat.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                setRemoval(null);
                remove();
              }}
            >
              {gt`Delete`}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
      <AlertDialog
        open={adoptRefusal !== null}
        onOpenChange={(open) => {
          if (!open) setAdoptRefusal(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{gt`Can't use this chat`}</AlertDialogTitle>
            <AlertDialogDescription>{adoptRefusal}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>{gt`OK`}</AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </WorkspaceViewLayout>
  );
}

const PROJECTS_SECTION_ID = "bot-projects";

/** A failed bot action: plain words, with the raw error behind Details. */
function BotError({ error, className }: { readonly error: unknown; readonly className: string }) {
  const gt = useGT();
  if (error === null) return null;
  return (
    <div role="alert" className={cn("grid gap-1", className)}>
      <p className="text-sm text-destructive">{errorText(error, gt)}</p>
      <ErrorDetails detail={describeError(error).detail} />
    </div>
  );
}

function InfoTip({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        delay={200}
        render={
          <Button size="icon-micro" variant="ghost-muted" aria-label={label}>
            <InfoIcon className="size-3.5" />
          </Button>
        }
      />
      <TooltipPopup side="top">{children}</TooltipPopup>
    </Tooltip>
  );
}

function ProjectLabel({ project }: { readonly project: TasksWebProject }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ProjectFavicon project={project.favicon} className="size-4 shrink-0" />
      <span className="truncate">{project.name}</span>
    </span>
  );
}

/** The shape character, framed like the portrait button so switching styles does not move the row. */
function CharacterPreview({
  appearance,
  state,
}: {
  readonly appearance: BotAppearance;
  readonly state: BotCharacterState;
}) {
  return (
    <span className="flex size-30 shrink-0 items-center justify-center">
      <ConfigurableBotCharacter appearance={appearance} state={state} size={120} decorative />
    </span>
  );
}

/** A picture option, styled like the project icon picker's tiles. */
function Tile({
  label,
  track,
  selected,
  disabled,
  round = false,
  onSelect,
  children,
}: {
  readonly label: string;
  readonly track: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly round?: boolean;
  readonly onSelect: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            data-track={track}
            aria-pressed={selected}
            disabled={disabled}
            className={cn(
              "flex items-center justify-center border border-transparent outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40",
              round ? "size-8 rounded-full" : "size-12 rounded-md hover:bg-accent",
              selected && (round ? "border-foreground/64" : "border-border bg-accent"),
            )}
            onClick={onSelect}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

function AppearancePicker({
  appearance,
  disabled,
  onAppearanceChange,
}: {
  readonly appearance: BotAppearance;
  readonly disabled: boolean;
  readonly onAppearanceChange: (appearance: BotAppearance) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <>
      <SettingsRow title={gt`Shape`}>
        <div role="group" aria-label={gt`Shape`} className="flex flex-wrap gap-1 pt-2 pb-2">
          {botAppearanceCatalog.shapes.map((shape) => (
            <Tile
              key={shape.id}
              label={m(shape.label)}
              track="bots.shape"
              selected={appearance.shape === shape.id}
              disabled={disabled}
              onSelect={() => onAppearanceChange({ ...appearance, shape: shape.id })}
            >
              <ConfigurableBotCharacter
                appearance={{ ...appearance, shape: shape.id, accessory: "none" }}
                state="idle"
                size={32}
                decorative
              />
            </Tile>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow title={gt`Color`}>
        <div role="group" aria-label={gt`Color`} className="flex flex-wrap gap-1.5 pt-2 pb-2">
          {botAppearanceCatalog.colors.map((color) => (
            <Tile
              key={color.id}
              label={m(color.label)}
              track="bots.color"
              round
              selected={appearance.color === color.id}
              disabled={disabled}
              onSelect={() => onAppearanceChange({ ...appearance, color: color.id })}
            >
              <span
                className="size-6 rounded-full"
                // Illustration colors from the character catalog, not theme tokens.
                style={{ background: `linear-gradient(135deg, ${color.fill}, ${color.shade})` }}
              />
            </Tile>
          ))}
        </div>
      </SettingsRow>
      <SettingsRow title={gt`Accessories`}>
        <div role="group" aria-label={gt`Accessories`} className="flex flex-wrap gap-1 pt-2 pb-2">
          {botAppearanceCatalog.accessories.map((accessory) => (
            <Tile
              key={accessory.id}
              label={m(accessory.label)}
              track="bots.accessory"
              selected={appearance.accessory === accessory.id}
              disabled={disabled}
              onSelect={() => onAppearanceChange({ ...appearance, accessory: accessory.id })}
            >
              {accessory.id === "none" ? (
                <BanIcon className="size-6 text-muted-foreground" />
              ) : (
                <BotAccessoryIcon accessory={accessory.id} size={36} />
              )}
            </Tile>
          ))}
        </div>
      </SettingsRow>
    </>
  );
}

function MemorySections({
  bot,
  environmentId,
  memoryMode,
  editable,
  onMemoryModeChange,
}: {
  readonly bot: Bot;
  readonly environmentId: EnvironmentId;
  readonly memoryMode: BotMemoryMode;
  readonly editable: boolean;
  readonly onMemoryModeChange: (mode: BotMemoryMode) => void;
}) {
  const gt = useGT();
  const modes: Record<BotMemoryMode, { label: string; description: string }> = {
    upcomputer: {
      label: gt`Up.computer memory`,
      description: gt`Up.computer saves facts and gives them to the bot in every chat.`,
    },
    agent: {
      label: gt`Managed by the agent`,
      description: gt`For agents with a memory of their own. Up.computer doesn't save or send facts.`,
    },
  };
  const managed = memoryMode === "agent";
  const client = readTasksWebClient(environmentId).bots;
  const canWrite = useExperimentalFeatureRpcPermission(environmentId, BOTS_RPC_METHODS.remember);
  const thread = useThreadShell(scopeThreadRef(environmentId, bot.threadId));
  // Null until the first read returns, so the empty line does not flash before it.
  const [entries, setEntries] = useState<ReadonlyArray<BotMemory> | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let disposed = false;
    client.memory({ agentId: bot.agent.id }).then(
      (memory) => {
        if (!disposed) setEntries(memory);
      },
      (cause: unknown) => {
        if (!disposed) setError(cause);
      },
    );
    return () => {
      disposed = true;
    };
  }, [
    client,
    bot.agent.id,
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- Run changes refresh facts saved through MCP while this page stays open.
    thread?.latestRun?.runId,
    thread?.latestRun?.status,
  ]);
  const mutate = async (run: () => Promise<unknown>) => {
    setError(null);
    try {
      await run();
      setEntries(await client.memory({ agentId: bot.agent.id }));
    } catch (cause) {
      setError(cause);
    }
  };
  // The same selection the server makes for the bot's chat, so the marks match its context.
  const context = botMemoryContext(entries ?? []);
  const inContext = new Set(context.selected.map((entry) => entry.id));
  return (
    <SettingsSection
      title={gt`Memory`}
      titleAction={
        <InfoTip label={gt`About memory`}>
          {gt`Up to 200 facts the bot saves in its chat. The chat's context holds what fits the budget, your facts first, and the bot reads the rest when needed. The bot cannot change or forget facts you edited.`}
        </InfoTip>
      }
    >
      <SettingsRow
        title={gt`Who keeps memory`}
        description={modes[memoryMode].description}
        control={
          <Select
            value={memoryMode}
            disabled={!editable}
            onValueChange={(value) => {
              if (value) onMemoryModeChange(value);
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Who keeps memory`}>
              <SelectValue>{modes[memoryMode].label}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {(["upcomputer", "agent"] as const).map((mode) => (
                <SelectItem key={mode} value={mode} className="min-w-64">
                  <div className="grid gap-0.5">
                    <span className="font-medium">{modes[mode].label}</span>
                    <span className="text-xs leading-4 text-muted-foreground">
                      {modes[mode].description}
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      {managed ? (
        context.entries.length > 0 ? (
          <p className="px-3 pt-3 pb-1 text-xs text-muted-foreground sm:px-4">
            {gt`The agent manages its own memory. Facts saved before stay here, and the bot gets them again if you switch back to Up.computer memory.`}
          </p>
        ) : null
      ) : context.selected.length < context.entries.length ? (
        <p className="px-3 pt-3 pb-1 text-xs text-muted-foreground sm:px-4">
          {gt`${{ outside: context.entries.length - context.selected.length }} of ${plural({ count: context.entries.length }, { one: part`${gtN} fact`, other: part`${gtN} facts` })} ${plural({ outside: context.entries.length - context.selected.length }, { one: "doesn't fit the chat's context. The bot can still look it up.", other: "don't fit the chat's context. The bot can still look them up." })}`}
        </p>
      ) : null}
      {context.entries.map((entry) => (
        <MemoryEntry
          key={`${entry.id}:${entry.updatedAt}`}
          entry={entry}
          inContext={!managed && inContext.has(entry.id)}
          disabled={!canWrite}
          onSave={(value) => {
            void mutate(() => client.remember({ ...entry, text: value }));
          }}
          onDelete={() => {
            const text = entry.text.length > 200 ? `${entry.text.slice(0, 199)}…` : entry.text;
            void ensureLocalApi()
              .dialogs.confirm(gt`Delete this memory?\n${{ text }}`, {
                variant: "destructive",
              })
              .then((confirmed) => {
                if (confirmed)
                  void mutate(() => client.forget({ agentId: bot.agent.id, id: entry.id }));
              });
          }}
        />
      ))}
      {entries?.length === 0 && !managed ? (
        <p className="px-3 py-3 text-sm text-muted-foreground sm:px-4">
          {gt`No memories yet. Say “Remember: …” in the chat.`}
        </p>
      ) : null}
      <BotError error={error} className="px-3 py-3 sm:px-4" />
    </SettingsSection>
  );
}

/** Enter or leaving the field saves; Shift+Enter starts a new line; Escape cancels. */
function handleMemoryKey(
  event: ReactKeyboardEvent<HTMLTextAreaElement>,
  onSave: () => void,
  onCancel: () => void,
) {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  } else if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    onSave();
  }
}

/** One fact: click the text to edit it in place; delete shows on hover. */
function MemoryEntry({
  entry,
  inContext,
  disabled,
  onSave,
  onDelete,
}: {
  readonly entry: BotMemory;
  /** Facts past the context budget reach the bot only when it looks them up. */
  readonly inContext: boolean;
  readonly disabled: boolean;
  readonly onSave: (text: string) => void;
  readonly onDelete: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const [text, setText] = useState<string | null>(null);
  // Saving or cancelling removes the field, which can blur it once more.
  const open = useRef(false);
  const editing = text !== null;
  const edit = () => {
    open.current = true;
    setText(entry.text);
  };
  const close = (save: boolean) => {
    if (!open.current) return;
    open.current = false;
    const value = text?.trim() ?? "";
    setText(null);
    if (save && value !== "" && value !== entry.text) onSave(value);
  };
  return (
    <div
      className={cn(
        "group/memory flex items-start gap-3 px-3 py-2.5 sm:px-4",
        editing && "bg-muted/40",
      )}
    >
      <div className="grid min-w-0 flex-1 gap-0.5">
        {editing ? (
          <div className="text-sm text-foreground [&_textarea]:min-h-0 [&_textarea]:resize-none [&_textarea]:p-0">
            <Textarea
              unstyled
              aria-label={gt`Memory text`}
              autoFocus
              maxLength={2000}
              value={text}
              onChange={(event) => setText(event.target.value)}
              onBlur={() => close(true)}
              onKeyDown={(event) =>
                handleMemoryKey(
                  event,
                  () => close(true),
                  () => close(false),
                )
              }
            />
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "cursor-text whitespace-pre-wrap break-words text-left text-sm outline-none",
              !inContext && "text-muted-foreground",
            )}
            onClick={edit}
          >
            {entry.text}
          </button>
        )}
        <p className="truncate text-xs text-muted-foreground">
          {editing
            ? gt`Enter to save · Esc to cancel`
            : formatRelativeTimeLabel(entry.updatedAt, m)}
        </p>
      </div>
      {editing ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Delete memory`}
                disabled={disabled}
                className="opacity-0 group-focus-within/memory:opacity-100 group-any-hover/memory:opacity-100 pointer-coarse:opacity-100"
                onClick={onDelete}
              >
                <XIcon />
              </Button>
            }
          />
          <TooltipPopup side="top">{gt`Delete memory`}</TooltipPopup>
        </Tooltip>
      )}
    </div>
  );
}
