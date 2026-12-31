import { lazy, Suspense, useCallback, useSyncExternalStore } from "react";
import {
  BotIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  ListTodoIcon,
  MessageSquareTextIcon,
  RepeatIcon,
  SquareCheckIcon,
  UserIcon,
} from "lucide-react";
import { msg } from "gt-react";

// The pure host module, not the web extension API: the product entry imports
// this file while the connection runtime is still initializing, so nothing here
// may reach web state at module load. The UI below loads on first render.
import {
  defineExperimentalWebFeature,
  type ExperimentalWebArchiveSectionProps,
  type ExperimentalWebEmptyChatProps,
  type ExperimentalWebNotificationCardProps,
  type ExperimentalWebThreadAccessoryProps,
  type ExperimentalWebThreadRowAccessoryProps,
} from "../../../apps/web/src/product/WebFeature.ts";
import { TasksWebRpcGroup } from "@t3tools/tasks-client/rpc";
import { RememberedBotChatsHold } from "./bots/rememberedBotChats.ts";
import { TASK_TAB_FAMILY, taskTabTitles } from "./ui/taskTabTitles.ts";

const LazyNavigationRunCounts = lazy(() =>
  import("./ui/TaskNavigationRunCounts.tsx").then((module) => ({
    default: module.TaskNavigationRunCounts,
  })),
);
const LazyTaskReminderNotifications = lazy(() =>
  import("./planner/reminders/TaskReminderNotifications.tsx").then((module) => ({
    default: module.TaskReminderNotifications,
  })),
);
const LazyThreadRunCounts = lazy(() =>
  import("./ui/TaskThreadRunCounts.tsx").then((module) => ({
    default: module.TaskThreadRunCounts,
  })),
);
const LazyThreadSeen = lazy(() =>
  import("./ui/TaskThreadRunCounts.tsx").then((module) => ({
    default: module.TaskThreadSeen,
  })),
);
// The thread menu asks synchronously, so its bot module loads with the Bots section, which
// every sidebar shows. Until then the menu simply has no bot entry.
let botMenu: typeof import("./bots/botMenu.ts") | undefined;
const LazySidebarBots = lazy(() =>
  Promise.all([import("./bots/Bots.tsx"), import("./bots/botMenu.ts")]).then(([bots, menu]) => {
    botMenu = menu;
    return { default: bots.SidebarBots };
  }),
);
// The composer's `@` asks synchronously too; an open composer loads this module and the list.
let botRecipients: typeof import("./bots/botRecipients.ts") | undefined;
function subscribeBotRecipients(
  environmentId: ExperimentalWebThreadAccessoryProps["environmentId"],
  onChange: () => void,
) {
  if (botRecipients !== undefined) {
    return botRecipients.subscribeBotRecipients(environmentId, onChange);
  }
  let stop: (() => void) | undefined;
  let stopped = false;
  void import("./bots/botRecipients.ts").then((module) => {
    botRecipients = module;
    if (stopped) return;
    stop = module.subscribeBotRecipients(environmentId, onChange);
    onChange();
  });
  return () => {
    stopped = true;
    stop?.();
  };
}
/**
 * A bot's own chat, once the Bots section has loaded. It stays in its bot's working project,
 * so other features leave out moving it.
 */
export const isBotChatThread = (thread: ExperimentalWebThreadAccessoryProps) =>
  botMenu?.isBotChat(thread) ?? false;
const noSubscription = () => () => {};
/** The bot whose own chat `thread` is, by name, kept current; null for other chats and without one. */
export function useBotChatName(thread: ExperimentalWebThreadAccessoryProps | null) {
  const environmentId = thread?.environmentId;
  const subscribe = useCallback(
    (onChange: () => void) =>
      environmentId === undefined
        ? noSubscription()
        : subscribeBotRecipients(environmentId, onChange),
    [environmentId],
  );
  return useSyncExternalStore(subscribe, () =>
    thread === null ? null : (botRecipients?.readBotChatName(thread) ?? null),
  );
}
const LazyBotHeader = lazy(() =>
  import("./bots/Bots.tsx").then((module) => ({ default: module.BotHeader })),
);

const LazyBotEmptyChat = lazy(() =>
  import("./bots/BotEmptyChat.tsx").then((module) => ({ default: module.BotEmptyChat })),
);

/** A bot's chat before its first message. Every other chat keeps the host's empty state. */
function BotEmptyChatSlot(props: ExperimentalWebEmptyChatProps) {
  return (
    <Suspense fallback={null}>
      <LazyBotEmptyChat {...props} />
    </Suspense>
  );
}

const LazyBotMentionNotificationCard = lazy(() =>
  import("./bots/BotMentionNotificationCard.tsx").then((module) => ({
    default: module.BotMentionNotificationCard,
  })),
);

function BotMentionNotificationCardSlot(props: ExperimentalWebNotificationCardProps) {
  return (
    <Suspense fallback={null}>
      <LazyBotMentionNotificationCard {...props} />
    </Suspense>
  );
}

const LazyArchivedBots = lazy(() =>
  import("./bots/botArchive.tsx").then((module) => ({ default: module.ArchivedBotsSection })),
);

/** Archived bots in Settings, Archive, and the page's empty state. */
function ArchivedBots(props: ExperimentalWebArchiveSectionProps) {
  return (
    <Suspense fallback={null}>
      <LazyArchivedBots {...props} />
    </Suspense>
  );
}

function SidebarBots() {
  return (
    <Suspense fallback={<RememberedBotChatsHold />}>
      <LazySidebarBots />
    </Suspense>
  );
}

function NavigationRunCounts() {
  return (
    <Suspense fallback={null}>
      <LazyNavigationRunCounts />
    </Suspense>
  );
}

function ThreadRowRunCounts(props: ExperimentalWebThreadRowAccessoryProps) {
  return (
    <Suspense fallback={props.fallback}>
      <LazyThreadRunCounts {...props} />
    </Suspense>
  );
}

/** Task reminders as toasts and system notifications, wherever the app is. */
function TaskReminders() {
  return (
    <Suspense fallback={null}>
      <LazyTaskReminderNotifications />
    </Suspense>
  );
}

/**
 * The open chat's run counts after its title; nothing while it has none. Being mounted only
 * for the open chat, it also marks the chat's finished runs seen when the person leaves.
 */
function ChatHeaderRunCounts(props: ExperimentalWebThreadAccessoryProps) {
  return (
    <Suspense fallback={null}>
      <LazyThreadRunCounts {...props} fallback={null} />
      <LazyThreadSeen {...props} />
      <LazyBotHeader {...props} />
    </Suspense>
  );
}

/**
 * Trusted build-time registration for the bundled first-party Tasks UI. Each
 * environment shows it once its server answers the Tasks RPC group.
 */
export const TASKS_WEB_FEATURE = defineExperimentalWebFeature({
  id: "upcomputer.tasks.web",
  version: 1,
  rpcGroups: [TasksWebRpcGroup],
  threadRowAccessory: ThreadRowRunCounts,
  chatHeaderAccessory: ChatHeaderRunCounts,
  emptyChat: BotEmptyChatSlot,
  threadActions: (thread) => botMenu?.botThreadActions(thread) ?? [],
  composerRecipients: (context) => botRecipients?.botComposerRecipients(context) ?? [],
  subscribeComposerRecipients: subscribeBotRecipients,
  notificationCard: {
    kinds: ["bot_mention"],
    component: BotMentionNotificationCardSlot,
  },
  sidebarSection: SidebarBots,
  archiveSection: ArchivedBots,
  coordinator: TaskReminders,
  settings: [
    {
      id: "instructions",
      label: msg("Instructions"),
      path: "/settings/instructions",
      order: 40,
      icon: MessageSquareTextIcon,
      load: () => import("./settings/InstructionsSettingsPage.tsx"),
    },
  ],
  rightPanelSurfaces: [
    // The id stays "tasks" so open tabs, hidden choices and the K shortcut carry over.
    {
      id: "tasks",
      label: msg("Planner"),
      description: msg("Your tasks and routines, with the week on top."),
      shortcut: "K",
      icon: CalendarDaysIcon,
      load: () => import("./ui/TasksPanel.tsx"),
    },
    // One entry per list, each without the planner's header. Letters free of core's.
    {
      id: "tasks.mine",
      label: msg("My tasks"),
      description: msg("Your own tasks, with the week on top."),
      shortcut: "Y",
      icon: UserIcon,
      load: () =>
        import("./ui/TasksPanel.tsx").then((module) => ({ default: module.MyTasksPanel })),
    },
    {
      id: "tasks.workers",
      label: msg("Tasks"),
      description: msg("The tasks your workers do."),
      shortcut: "W",
      icon: BotIcon,
      load: () =>
        import("./ui/TasksPanel.tsx").then((module) => ({ default: module.WorkerTasksPanel })),
    },
    {
      id: "tasks.automations",
      label: msg("Automations"),
      description: msg("Work your workers start on a schedule."),
      // A is core's Subagents.
      shortcut: "U",
      icon: CalendarClockIcon,
      load: () =>
        import("./ui/TasksPanel.tsx").then((module) => ({
          default: module.AutomationsEntryPanel,
        })),
    },
    {
      id: "tasks.routines",
      label: msg("My routines"),
      description: msg("Your own repeating habits and chores, with the week on top."),
      shortcut: "R",
      icon: RepeatIcon,
      load: () =>
        import("./ui/TasksPanel.tsx").then((module) => ({ default: module.RoutinesPanel })),
    },
  ],
  // A task as a tab of its own, opened from Tasks.
  rightPanelTabFamilies: [
    {
      id: TASK_TAB_FAMILY,
      label: msg("Task"),
      title: taskTabTitles.read,
      subscribeTitles: taskTabTitles.subscribe,
      icon: SquareCheckIcon,
      menuActions: (key, chat) =>
        import("./ui/taskTabMenu.ts").then((module) => module.taskTabMenuActions(key, chat)),
      load: () =>
        import("./ui/TasksPanel.tsx").then((module) => ({ default: module.TaskTabPanel })),
    },
  ],
  routes: [
    { id: "planner", path: "/planner", load: () => import("./ui/PlannerRoute.tsx") },
    { id: "tasks", path: "/tasks", load: () => import("./ui/TasksRoute.tsx") },
    { id: "workers", path: "/workers", load: () => import("./ui/AgentsRoute.tsx") },
    { id: "agents", path: "/agents", load: () => import("./ui/AgentsRedirectRoute.tsx") },
    { id: "bots", path: "/bots", load: () => import("./bots/BotPage.tsx") },
    // Automations are a section of Tasks; old links redirect there.
    { id: "automations", path: "/automations", load: () => import("./ui/AutomationsRoute.tsx") },
  ],
  navigation: [
    {
      id: "planner",
      label: msg("Planner"),
      path: "/planner",
      order: 19,
      icon: CalendarDaysIcon,
    },
    {
      id: "tasks",
      label: msg("Tasks"),
      path: "/tasks",
      order: 20,
      icon: ListTodoIcon,
      accessory: NavigationRunCounts,
    },
    {
      id: "agents",
      label: msg("Workers"),
      path: "/workers",
      order: 30,
      icon: BotIcon,
      placement: "footer",
    },
  ],
});
