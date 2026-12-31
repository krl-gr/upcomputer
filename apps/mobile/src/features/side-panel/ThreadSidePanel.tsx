import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { NavigationContext, StackActions } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import { use, useEffect, useEffectEvent, useLayoutEffect, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { upSymbol } from "../../components/up-icons/upSymbol";
import { ListRow } from "../../components/ui/ListRow";
import { GlassCapsule } from "./GlassBarButton";
import { Menu } from "../../components/ui/Menu";
import {
  NativeColumnLayoutMetricsContext,
  useNativeColumnLayoutMetrics,
} from "../../native/native-layout-metrics";
import { useSideChats } from "../../state/entities";
import { BrowserPreviewScreen } from "../browser/BrowserPreviewRouteScreen";
import { ThreadFileNavigatorPane } from "../files/thread-file-navigator-pane";
import { InspectorCloseContext } from "../layout/inspector-bar-store";
import { InspectorPanes } from "../layout/inspector-host";
import { InspectorSheetContext } from "../layout/workspace-inspector-sheet";
import { SelectsDetailOverPageContext } from "../layout/workspace/useSelectWorkspaceDetail";
import { ReviewSheet } from "../review/ReviewSheet";
import {
  BOT_CHAT_FADE_SHARE,
  BotChatBottomFade,
  BotChatTopFade,
} from "../bots/chat/BotChatEdgeFade";
import {
  publishBotChatTabActions,
  publishBotChatTabs,
  setBotChatPanelOpen,
  type BotChatTabs,
} from "../bots/chat/botChatChrome";
import { BotChatPanelCard } from "../bots/chat/BotChatPanelCard";
import { BotChatPanelContext, BotChatTabActionsContext } from "../bots/chat/botChatPanelContext";
import { ContentUnderBarsContext } from "../bots/chat/contentUnderBars";
import { ArtifactRouteScreen } from "../artifacts/ArtifactRouteScreen";
import { ArtifactsView } from "../artifacts/ArtifactsView";
import { PlannerView } from "../tasks/planner/PlannerView";
import { TaskRouteScreen } from "../tasks/TaskRouteScreen";
import { TasksScreen } from "../tasks/TasksScreen";
import { useTasksAccess } from "../tasks/tasksRpc";
import { pushThread, useTaskTabSource } from "../tasks/taskSourceThread";
import { TaskTabContext, TaskTabsContext } from "../tasks/taskTabs";
import { ThreadTerminalRouteScreen } from "../terminal/ThreadTerminalRouteScreen";
import { ThreadMergeBackContext } from "../threads/ThreadGitControls";
import { ThreadPullRequestsSheet } from "../threads/ThreadPullRequestsSheet";
import { LimitsPanelView } from "../usage/LimitsPanelView";
import { useThreadBot } from "../bots/botsData";
import { readSavedTabs, saveTabs } from "./savedSidePanelTabs";
import {
  createSidePanelBarStore,
  SidePanelBarSlot,
  SidePanelHeaderRow,
  SidePanelRailRow,
} from "./sidePanelBar";
import { useSidePanelRail } from "./sidePanelRail";
import { sidePanelNavigation } from "./sidePanelNavigation";
import { isSidePanelTabDeleted } from "./sidePanelTabDeleted";
import { SplitPanelLayer } from "./SplitPanelLayer";
import { useSidePanelEntries, type SurfaceEntry } from "./useSidePanelEntries";
import {
  closeOtherSidePanelTabs,
  closeSidePanelTab,
  isSidePanelBackOnChat,
  isSurfaceTabId,
  moveSidePanelTab,
  openSidePanelArtifactTab,
  openSidePanelSurface,
  openSidePanelTaskTab,
  openSidePanelTaskTabsBehind,
  setSidePanelTabArtifact,
  setSidePanelTabTitle,
  setSidePanelTerminal,
  showSidePanelTab,
  settleSidePanelBeside,
  shownSidePanelTab,
  type SidePanelArtifact,
  type SidePanelSurface,
  type SidePanelTab,
  type SidePanelTabId,
  type SidePanelTask,
} from "./sidePanelState";
import { readSidePanel, updateSidePanel, useSidePanel } from "./sidePanelStore";

interface ThreadSidePanelProps {
  readonly thread: EnvironmentThreadShell;
  readonly cwd: string | null;
  readonly projectTitle: string;
  readonly canOpenTerminal: boolean;
  readonly isRepo: boolean;
  readonly onMergeBack?: () => void;
  readonly onSelectFile: (path: string) => void;
  /** A page opened from the panel closed its sheet; Back to the chat should bring the sheet back. */
  readonly onLeaveSheet?: () => void;
  readonly renderSideChat: (threadId: string) => ReactNode;
}

/**
 * The desktop's right panel beside a chat, each view one of the phone's screens: a layer over a
 * phone's bot chat, a column in split view, both with a row of tabs at the bottom, and a sheet
 * elsewhere, whose header row has a select of the open views. With no view open it lists the
 * views the desktop offers for this chat, minus Device.
 */
export function ThreadSidePanel(props: ThreadSidePanelProps) {
  const { environmentId, id } = props.thread;
  const column = use(BotChatPanelContext) === null && use(InspectorSheetContext) === null;
  const panel = <SidePanel {...props} />;
  return column ? (
    <SplitPanelLayer threadKey={`${environmentId}:${id}`}>{panel}</SplitPanelLayer>
  ) : (
    panel
  );
}

function SidePanel(props: ThreadSidePanelProps) {
  const gt = useGT();
  const { thread } = props;
  const threadKey = `${thread.environmentId}:${thread.id}`;
  const panel = useSidePanel(threadKey);
  // The chat route's, which the inspector hands its panes.
  const navigation = use(NavigationContext);
  const closePanel = use(InspectorCloseContext);
  const closeSheet = use(InspectorSheetContext);
  // The phone's bot chat layer: the panel fills the screen under the composer and has the
  // desktop's tabs (a task opens as a tab of its own), which the row under the composer shows.
  const chatLayer = use(BotChatPanelContext);
  const inChatLayer = chatLayer !== null;
  const beside = chatLayer?.beside === true;
  // A column's rows and code run as wide as its title row and tabs, so they get a solid ground.
  const solidEdges = beside && Platform.OS === "android";
  const isBotChat = useThreadBot(thread.environmentId, thread.id) !== null;
  const insets = useSafeAreaInsets();
  const rail = useSidePanelRail() && beside;
  const topGap = rail ? RAIL_TOP_GAP : beside ? BESIDE_TOP_GAP : TOP_ROW_GAP;
  // The view's title and actions float over the views at the top: this is how much they cover.
  const [topChrome, setTopChrome] = useState(insets.top + topGap + TOP_ROW_HEIGHT);
  // What a view must keep clear of: null outside the chat layer, where nothing floats over it.
  // The browser's own address bar is its top row, and the planner's week header is its own; a
  // task's page starts with its own title, and an artifact's sits in a card, clear of both.
  const paneInsets = (id: SidePanelTabId) =>
    chatLayer && {
      top: OWN_TOP_ROW.has(id)
        ? insets.top + (id === "planner" || (beside && Platform.OS === "ios") ? topGap : 0)
        : isSurfaceTabId(id)
          ? topChrome
          : insets.top + TASK_TOP_GAP,
      bottom: chatLayer.composerInset,
    };
  const leave = (then: () => void) => {
    if (!closeSheet) return then();
    props.onLeaveSheet?.();
    closeSheet(then);
  };
  const update = (change: Parameters<typeof updateSidePanel>[1]) =>
    updateSidePanel(threadKey, change);

  const { entries, openPullRequest } = useSidePanelEntries({
    thread,
    cwd: props.cwd,
    canOpenTerminal: props.canOpenTerminal,
    isRepo: props.isRepo,
  });
  const entryOf = (surface: SidePanelSurface) => entries.find((entry) => entry.surface === surface);

  const open = (surface: SurfaceEntry["surface"]) => {
    if (surface === "pullRequest") {
      leave(openPullRequest);
      return;
    }
    update((state) => openSidePanelSurface(state, surface));
  };
  // Closing the last view closes the panel too: an empty panel only repeats the bar's menu. In
  // the chat layer the chat's own tab is left, and closing a tab opened from the chat goes back
  // to it.
  const closeTab = (id: SidePanelTabId) => {
    const last = panel.tabs.length === 1 && panel.tabs[0]?.id === id;
    update((state) => closeSidePanelTab(state, id));
    publishBotChatTabActions(threadKey, id, null);
    if (beside || !inChatLayer) {
      if (last) closePanel?.();
    } else if (last || isSidePanelBackOnChat(readSidePanel(threadKey))) {
      setBotChatPanelOpen(threadKey, false);
    }
  };

  const [barStore] = useState(createSidePanelBarStore);
  const current = shownSidePanelTab(panel, beside);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat's saved tabs have none on screen until its column shows one, and the store outlives the column
  useLayoutEffect(() => {
    if (beside && settleSidePanelBeside(panel) !== panel)
      updateSidePanel(threadKey, settleSidePanelBeside);
  }, [beside, threadKey, panel]);

  const openSource = (source: ScopedThreadRef) => {
    if (navigation) leave(() => pushThread(navigation, source));
  };
  // The sheet's select has the menu of the view on screen; the chat layer's tabs have one each.
  const currentSource = useTaskTabSource(inChatLayer ? undefined : current?.task, threadKey);

  const renderTab = (tab: SidePanelTab) => {
    const taskOpener = tab.id === "tasks" ? tab.id : undefined;
    const artifactOpener = tab.id === "artifacts" ? tab.id : undefined;
    const scoped =
      navigation &&
      sidePanelNavigation(navigation, {
        close: () => closeTab(tab.id),
        leave,
        // A task or an artifact opens as a tab of its own; one that has a tab gets that tab.
        // From its list it goes after that list's tab.
        open: (name, params) => {
          if (name === "Task" && !inChatLayer) {
            // Its own page over the chat, which its quotes go back to.
            const task = { ...(params as SidePanelTask), chat: threadKey };
            leave(() => navigation.dispatch(StackActions.push("Task", task)));
            return true;
          }
          if (!inChatLayer || (name !== "Task" && name !== "Artifact")) return false;
          update((state) =>
            name === "Task"
              ? openSidePanelTaskTab(state, params as SidePanelTask, taskOpener)
              : openSidePanelArtifactTab(state, params as SidePanelArtifact, artifactOpener),
          );
          return true;
        },
        replace: (name, params) => {
          if (tab.id !== "terminal" || name !== "ThreadTerminal") return false;
          const terminalId = (params as { readonly terminalId?: string } | undefined)?.terminalId;
          if (terminalId) update((state) => setSidePanelTerminal(state, terminalId));
          return true;
        },
      });
    const pane = (
      <NavigationContext.Provider value={scoped}>
        {/* A row's page opens over the chat through `scoped`, not in place of it. */}
        <SelectsDetailOverPageContext value>
          {/* The header row closes the panel, so a screen's bar keeps no close button of its own. */}
          <InspectorCloseContext value={null}>
            <BotChatTabActionsContext
              value={
                inChatLayer ? (rows) => publishBotChatTabActions(threadKey, tab.id, rows) : null
              }
            >
              <SidePanelBarSlot store={barStore} viewKey={tab.id}>
                {tab.task ? (
                  <TaskTabContext
                    value={{
                      onTitle: (title) =>
                        update((state) => setSidePanelTabTitle(state, tab.id, title)),
                    }}
                  >
                    <PaneInsets insets={paneInsets(tab.id)}>
                      <TaskRouteScreen route={{ params: { ...tab.task, chat: threadKey } }} />
                    </PaneInsets>
                  </TaskTabContext>
                ) : tab.artifact ? (
                  <ArtifactPane top={insets.top + topGap}>
                    <ArtifactRouteScreen
                      route={{ params: { ...tab.artifact, chat: threadKey } }}
                      onArtifact={(artifact) =>
                        update((state) => setSidePanelTabArtifact(state, tab.id, artifact))
                      }
                    />
                  </ArtifactPane>
                ) : isSurfaceTabId(tab.id) ? (
                  <TaskTabsContext
                    value={
                      inChatLayer
                        ? {
                            openBehind: (tasks) =>
                              update((state) =>
                                openSidePanelTaskTabsBehind(state, tasks, taskOpener),
                              ),
                          }
                        : null
                    }
                  >
                    <PaneInsets
                      insets={paneInsets(tab.id)}
                      padded={
                        // Its composer ends over the tabs, so the whole chat does.
                        (beside && tab.id === "sideChat") ||
                        (Platform.OS === "android"
                          ? !SCROLLS_UNDER_CONTROLS.has(tab.id)
                          : PADDED_ON_IOS.has(tab.id))
                      }
                    >
                      <SurfaceScreen
                        surface={tab.id}
                        terminalId={tab.terminalId}
                        thread={thread}
                        cwd={props.cwd}
                        projectTitle={props.projectTitle}
                        onMergeBack={props.onMergeBack}
                        onSelectFile={(path) => leave(() => props.onSelectFile(path))}
                        onClose={() => closeTab(tab.id)}
                        renderSideChat={props.renderSideChat}
                      />
                    </PaneInsets>
                  </TaskTabsContext>
                ) : null}
              </SidePanelBarSlot>
            </BotChatTabActionsContext>
          </InspectorCloseContext>
        </SelectsDetailOverPageContext>
      </NavigationContext.Provider>
    );
    // A hidden tab's view stays mounted and focused in its own navigator: `shown` tells it apart.
    return chatLayer ? (
      <BotChatPanelContext
        value={{ ...chatLayer, shown: chatLayer.shown && tab.id === current?.id }}
      >
        {pane}
      </BotChatPanelContext>
    ) : (
      pane
    );
  };

  const titleOf = (tab: SidePanelTab) => {
    if (tab.task) return tab.task.title ?? gt`Task`;
    if (tab.artifact) return tab.artifact.title ?? gt`Artifact`;
    return (isSurfaceTabId(tab.id) ? entryOf(tab.id)?.label : undefined) ?? tab.id;
  };
  // A task's or an artifact's own tab has its list's icon.
  const listEntryOf = (tab: SidePanelTab) => {
    if (tab.task) return entryOf("tasks");
    if (tab.artifact) return entryOf("artifacts");
    return isSurfaceTabId(tab.id) ? entryOf(tab.id) : undefined;
  };

  const openActions: MenuAction[] = entries.map((entry) => ({
    id: `open:${entry.surface}`,
    title: entry.label,
    image: entry.symbol,
    ...(entry.available ? {} : { subtitle: entry.hint, attributes: { disabled: true } }),
  }));
  const selectActions: MenuAction[] =
    panel.tabs.length === 0
      ? openActions
      : [
          {
            id: "views",
            title: "",
            displayInline: true,
            subactions: panel.tabs.map((tab) => ({
              id: `show:${tab.id}`,
              title: titleOf(tab),
              image: listEntryOf(tab)?.symbol,
              state: tab.id === current?.id ? ("on" as const) : ("off" as const),
            })),
          },
          {
            id: "manage",
            title: "",
            displayInline: true,
            subactions: [
              { id: "open", title: gt`Open view`, image: "plus", subactions: openActions },
              ...(currentSource
                ? [{ id: "source", title: gt`Open source thread`, image: "text.bubble" }]
                : []),
              ...(current ? [{ id: "close", title: gt`Close view`, image: "xmark" }] : []),
            ],
          },
        ];
  const onSelect = (id: string) => {
    if (id === "close") {
      if (current) closeTab(current.id);
      return;
    }
    if (id === "source") {
      if (currentSource) openSource(currentSource);
      return;
    }
    // A task's or an artifact's tab id has colons of its own.
    const [kind, target] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    if (kind === "open") open(target as SurfaceEntry["surface"]);
    else if (kind === "show") update((state) => showSidePanelTab(state, target as SidePanelTabId));
  };
  const selectTitle = current ? titleOf(current) : gt`Open view`;

  const panes = (
    <InspectorPanes
      content={{
        active: current?.id ?? "new",
        resetKeys: [threadKey, props.cwd],
        panes: [
          ...(current
            ? []
            : [
                {
                  key: "new",
                  render: () => (
                    <SurfaceLauncher
                      entries={entries}
                      onOpen={open}
                      top={chatLayer ? insets.top + topGap : 0}
                      bottom={chatLayer?.composerInset ?? 0}
                    />
                  ),
                },
              ]),
          ...panel.tabs.map((tab) => ({
            key: tab.id,
            heavy: tab.artifact !== undefined,
            render: () => renderTab(tab),
          })),
        ],
      }}
      onClose={() => closePanel?.()}
    />
  );

  // The row under the composer draws the chat layer's tabs; this panel tells it what they are.
  const botChatTabs: BotChatTabs = {
    tabs: panel.tabs.map((tab) => {
      const entry = isSurfaceTabId(tab.id) ? entryOf(tab.id) : undefined;
      if (tab.task)
        return {
          id: tab.id,
          title: titleOf(tab),
          icon: "square-check",
          titled: true,
          // Without its title there is nothing to quote yet.
          ...(tab.task.title
            ? {
                item: {
                  environmentId: tab.task.environmentId,
                  taskId: tab.task.taskId,
                  title: tab.task.title,
                },
              }
            : {}),
        };
      if (tab.artifact)
        return {
          id: tab.id,
          title: titleOf(tab),
          icon: "shapes",
          titled: true,
          // The link names no computer, so only an artifact of the chat's own can be read there.
          ...(tab.artifact.title && tab.artifact.environmentId === String(thread.environmentId)
            ? {
                item: {
                  artifactId: tab.artifact.artifactId,
                  title: tab.artifact.title,
                  icon: "shapes" as const,
                },
              }
            : {}),
        };
      return {
        id: tab.id,
        title: titleOf(tab),
        icon: entry?.icon ?? "plus",
        titled: false,
        ...(tab.id === "limits" ? { meter: "limits" as const } : {}),
      };
    }),
    active: current?.id ?? null,
    // Tasks first: the bot's own work, the view a bot chat opens most. Then the person's plan,
    // what the bot made, then what the subscriptions have left.
    addRows: [
      ...ADD_FIRST.flatMap((surface) => entries.filter((entry) => entry.surface === surface)),
      ...entries.filter((entry) => !ADD_FIRST.includes(entry.surface)),
    ].map((entry) => ({
      id: entry.surface,
      title: entry.label,
      icon: entry.icon,
      disabled: !entry.available,
      hint: entry.available ? undefined : entry.hint,
    })),
    onAdd: (id) => {
      open(id as SurfaceEntry["surface"]);
      if (id !== "pullRequest" && !beside) setBotChatPanelOpen(threadKey, true);
    },
    onSelect: (id) => {
      update((state) => showSidePanelTab(state, id as SidePanelTabId));
      if (!beside) setBotChatPanelOpen(threadKey, true);
    },
    onClose: (id) => closeTab(id as SidePanelTabId),
    onCloseOthers: (id) => {
      for (const tab of panel.tabs) {
        if (tab.id !== id) publishBotChatTabActions(threadKey, tab.id, null);
      }
      update((state) => closeOtherSidePanelTabs(state, id as SidePanelTabId));
    },
    onMove: (id, index) => update((state) => moveSidePanelTab(state, id as SidePanelTabId, index)),
  };
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the tabs to the row under the composer, which the chat screen draws
  useLayoutEffect(() => {
    if (inChatLayer) publishBotChatTabs(threadKey, botChatTabs);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the tabs back out of the row when the panel goes
  useLayoutEffect(
    () => (inChatLayer ? () => publishBotChatTabs(threadKey, null) : undefined),
    [inChatLayer, threadKey],
  );

  const { tabs } = panel;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps a bot chat's tabs on the phone, wherever they were opened or closed from
  useEffect(() => {
    // Unfolded too, so that the tabs are the same ones when the phone is folded again.
    if (isBotChat || readSavedTabs(threadKey).length > 0) saveTabs(threadKey, tabs);
  }, [isBotChat, threadKey, tabs]);
  // The tabs from before this chat opened, whose task or artifact may be gone by now.
  const [earlierTabs] = useState(tabs);

  if (chatLayer) {
    const hasTopRow =
      current !== null && !OWN_TOP_ROW.has(current.id) && isSurfaceTabId(current.id);
    return (
      <View className="flex-1 bg-sheet">
        {/* The views mount once the chat has settled, not with it. */}
        {(current !== null || beside) && (chatLayer.shown || chatLayer.warm) ? panes : null}
        {rail ? (
          <View
            className="absolute top-0 right-0 left-0"
            pointerEvents="box-none"
            onLayout={(event) =>
              setTopChrome(event.nativeEvent.layout.height || insets.top + topGap)
            }
          >
            <SidePanelRailRow
              store={barStore}
              viewKey={hasTopRow && TOP_ROW_ACTIONS.has(current.id) ? current.id : null}
              threadKey={threadKey}
              style={{ paddingTop: insets.top + topGap, paddingHorizontal: TOP_ROW_EDGE }}
            />
          </View>
        ) : hasTopRow ? (
          <View
            className="absolute top-0 right-0 left-0"
            onLayout={(event) => setTopChrome(event.nativeEvent.layout.height)}
          >
            <BotChatTopFade cover={topChrome} solid={solidEdges} />
            {/* The view's name, then its own actions. Tasks' are in the tab's menu too. */}
            <SidePanelHeaderRow
              store={barStore}
              viewKey={TOP_ROW_ACTIONS.has(current.id) ? current.id : null}
              title={botChatTabs.tabs.find((tab) => tab.id === current.id)?.title ?? ""}
              leading={null}
              trailing={null}
              style={{ paddingTop: insets.top + topGap, paddingHorizontal: TOP_ROW_EDGE }}
            />
          </View>
        ) : current?.task ? (
          // A task's page has no title row: it scrolls under the status bar, into the chat's own
          // fade on Android, which its first line sits just below at rest.
          <BotChatTopFade
            cover={insets.top + (solidEdges ? 0 : TASK_FADE_EXTRA)}
            solid={solidEdges}
          />
        ) : current?.artifact && beside ? (
          // The status bar's icons stay readable over an artifact in colours of its own.
          <BotChatTopFade cover={insets.top} solid={solidEdges} />
        ) : null}
        <ComposerEdge
          composerHeight={chatLayer.composerHeight}
          share={beside ? BESIDE_FADE_SHARE : BOT_CHAT_FADE_SHARE}
          solid={solidEdges}
        />
        {panel.tabs.map((tab) =>
          tab.task ? (
            <TaskTabMenuRows
              key={tab.id}
              tabId={tab.id}
              task={tab.task}
              threadKey={threadKey}
              onOpenSource={openSource}
            />
          ) : null,
        )}
        {earlierTabs.map((tab) => (
          <DeletedTabCheck
            key={tab.id}
            tab={tab}
            // One on screen stays and says that it is gone.
            onDeleted={() =>
              update((state) =>
                state.active === tab.id ? state : closeSidePanelTab(state, tab.id),
              )
            }
          />
        ))}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-sheet">
      <SidePanelHeaderRow
        store={barStore}
        viewKey={current?.id ?? null}
        style={{ paddingTop: closeSheet ? 14 : insets.top + 8 }}
        leading={
          <Menu
            accessible
            accessibilityRole="button"
            accessibilityLabel={gt`View: ${{ title: selectTitle }}`}
            actions={selectActions}
            onPressAction={({ nativeEvent }) => onSelect(nativeEvent.event)}
            style={{ flexShrink: 1 }}
          >
            <GlassCapsule wide>
              <UpIcon
                name={(current && listEntryOf(current)?.icon) ?? "plus"}
                size={18}
                tintColorClassName="accent-icon"
              />
              <Text
                numberOfLines={1}
                maxFontSizeMultiplier={1.4}
                className="shrink text-[17px] font-t3-medium text-foreground"
              >
                {selectTitle}
              </Text>
              <UpIcon name="chevron-down" size={14} tintColorClassName="accent-icon-muted" />
            </GlassCapsule>
          </Menu>
        }
        trailing={
          closePanel ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={gt`Close`}
              onPress={closePanel}
              hitSlop={4}
              android_ripple={{ borderless: true, radius: 24 }}
              className="active:opacity-60"
            >
              <GlassCapsule>
                <UpIcon name="close" size={18} tintColorClassName="accent-icon" />
              </GlassCapsule>
            </Pressable>
          ) : null
        }
      />
      <View className="flex-1">{panes}</View>
    </View>
  );
}

/** A task tab's own row in its menu, whether or not the tab's page was opened yet. */
function TaskTabMenuRows(props: {
  readonly tabId: SidePanelTabId;
  readonly task: SidePanelTask;
  readonly threadKey: string;
  readonly onOpenSource: (source: ScopedThreadRef) => void;
}) {
  const gt = useGT();
  const { tabId, threadKey } = props;
  const source = useTaskTabSource(props.task, threadKey);
  const openSource = useEffectEvent(props.onOpenSource);
  const title = gt`Open source thread`;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the row to the tab's menu, which the row under the composer draws
  useLayoutEffect(() => {
    if (source === null) return;
    publishBotChatTabActions(threadKey, tabId, [
      { id: "source", title, icon: "message", onPress: () => openSource(source) },
    ]);
    return () => publishBotChatTabActions(threadKey, tabId, null);
  }, [source, tabId, threadKey, title]);
  return null;
}

/** Asks the tab's computer, once it can be reached, whether it still has the task or artifact. */
function DeletedTabCheck(props: { readonly tab: SidePanelTab; readonly onDeleted: () => void }) {
  const { tab } = props;
  const own = tab.task ?? tab.artifact;
  const access = useTasksAccess(own ? EnvironmentId.make(own.environmentId) : null);
  const reachable = access?.availability === "enabled";
  const onDeleted = useEffectEvent(props.onDeleted);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- asks the server, which can only be done once it is connected
  useEffect(() => {
    if (!reachable) return;
    let current = true;
    void isSidePanelTabDeleted(tab).then((deleted) => {
      if (current && deleted) onDeleted();
    });
    return () => {
      current = false;
    };
  }, [reachable, tab]);
  return null;
}

/** Only tabs without a surface of their own lie over the edge in split view, so it covers them all. */
const BESIDE_FADE_SHARE = 1.15;

/** The panel's bottom edge in the chat layer: the soft edge the view scrolls into under the composer. */
function ComposerEdge(props: {
  readonly composerHeight: SharedValue<number>;
  readonly share: number;
  readonly solid: boolean;
}) {
  const { composerHeight, share, solid } = props;
  const fadeStyle = useAnimatedStyle(() => ({
    height: composerHeight.value * share,
  }));
  return <BotChatBottomFade style={fadeStyle} solid={solid} />;
}

/** The views "+" lists first in a bot chat, in this order. */
const ADD_FIRST: ReadonlyArray<SurfaceEntry["surface"]> = [
  "tasks",
  "planner",
  "artifacts",
  "limits",
];
/** The views that draw their own first row: the browser's address bar, the planner's week header. */
const OWN_TOP_ROW = new Set<SidePanelTabId>(["browser", "planner"]);
/** The views whose own actions sit in the top row beside their title. */
const TOP_ROW_ACTIONS = new Set<SidePanelTabId>([
  "tasks",
  "artifacts",
  "terminal",
  "files",
  "diff",
  "linkedItems",
]);
// The top row as the chat's bar: its controls this far below the status bar and the screen's sides.
const TOP_ROW_GAP = Platform.OS === "android" ? 8 : 0;
const TOP_ROW_EDGE = 16;
const BESIDE_TOP_GAP = Platform.OS === "android" ? 4 : 0;
/** With its actions in the side bar the panel has no row, only this much air above its views. */
const RAIL_TOP_GAP = 8;
const TOP_ROW_HEIGHT = (Platform.OS === "android" ? 48 : 44) + 8;
/** A task's page below the status bar, where the other views' title row is. */
const TASK_TOP_GAP = 8;
/** How much further than the status bar a task's top fade reaches: just above its first line. */
const TASK_FADE_EXTRA = Platform.OS === "android" ? 22 : 0;

/** Views whose lists inset themselves on Android too, so they scroll under the controls there. */
const SCROLLS_UNDER_CONTROLS = new Set<SidePanelTabId>([
  "tasks",
  "planner",
  "artifacts",
  "files",
  "diff",
  "terminal",
  "limits",
]);
/** iOS views whose lists leave their insets to UIKit's header, which the panel has none of. */
const PADDED_ON_IOS = new Set<SidePanelTabId>(["linkedItems"]);

type PaneInsetsValue = { readonly top: number; readonly bottom: number } | null;

const NO_INSETS = { top: 0, bottom: 0 };

/**
 * A view under the panel's floating controls: its lists read these as their safe area, so they
 * start below the tabs, end above the composer and scroll under both. A `padded` view, whose
 * lists don't inset themselves, sits between the tabs and the composer instead.
 */
function PaneInsets(props: {
  readonly insets: PaneInsetsValue;
  readonly padded?: boolean;
  readonly children: ReactNode;
}) {
  const safeArea = useSafeAreaInsets();
  const column = useNativeColumnLayoutMetrics();
  const { insets } = props;
  if (insets === null) return props.children;
  if (props.padded)
    return (
      <View className="flex-1" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        <SafeAreaInsetsContext value={{ ...safeArea, top: 0 }}>
          <ContentUnderBarsContext value={NO_INSETS}>{props.children}</ContentUnderBarsContext>
        </SafeAreaInsetsContext>
      </View>
    );
  return (
    <SafeAreaInsetsContext value={{ ...safeArea, ...insets }}>
      <NativeColumnLayoutMetricsContext
        value={column && { ...column, safeArea: { ...column.safeArea, ...insets } }}
      >
        <ContentUnderBarsContext value={insets}>{props.children}</ContentUnderBarsContext>
      </NativeColumnLayoutMetricsContext>
    </SafeAreaInsetsContext>
  );
}

/**
 * An artifact's page: a card of its own between the status bar and the composer over a phone's
 * chat, and the whole panel, under the tabs, in split view.
 */
function ArtifactPane(props: { readonly top: number; readonly children: ReactNode }) {
  const chatLayer = use(BotChatPanelContext);
  const insets = useSafeAreaInsets();
  if (chatLayer === null) return props.children;
  if (chatLayer.beside)
    return (
      <PaneInsets insets={{ top: insets.top, bottom: chatLayer.composerInset }}>
        {props.children}
      </PaneInsets>
    );
  return (
    <BotChatPanelCard
      top={props.top}
      composerHeight={chatLayer.composerHeight}
      cardsHeight={chatLayer.cardsHeight}
    >
      <PaneInsets insets={NO_INSETS}>{props.children}</PaneInsets>
    </BotChatPanelCard>
  );
}

/** No view open yet: the views to open, each its own card. Views the chat can't show are dimmed. */
function SurfaceLauncher(props: {
  readonly entries: ReadonlyArray<SurfaceEntry>;
  readonly onOpen: (surface: SurfaceEntry["surface"]) => void;
  /** What floats over the list at its ends, in the chat layer. */
  readonly top: number;
  readonly bottom: number;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className="flex-1 bg-sheet"
      contentContainerClassName="gap-2 px-5"
      contentContainerStyle={{
        paddingTop: props.top + 18,
        paddingBottom: Math.max(insets.bottom, props.bottom, 18) + 18,
      }}
    >
      {props.entries.map((entry) => (
        <View key={entry.surface} className="overflow-hidden rounded-2xl border-continuous">
          <ListRow
            icon={upSymbol(entry.icon)}
            label={entry.label}
            description={entry.available ? undefined : entry.hint}
            disabled={!entry.available}
            onPress={() => props.onOpen(entry.surface)}
          />
        </View>
      ))}
    </ScrollView>
  );
}

function SurfaceScreen(props: {
  readonly surface: SidePanelSurface;
  readonly terminalId?: string | undefined;
  readonly thread: EnvironmentThreadShell;
  readonly cwd: string | null;
  readonly projectTitle: string;
  readonly onMergeBack?: () => void;
  readonly onSelectFile: (path: string) => void;
  readonly onClose: () => void;
  readonly renderSideChat: (threadId: string) => ReactNode;
}) {
  const { thread } = props;
  const sideChats = useSideChats({ environmentId: thread.environmentId, threadId: thread.id });
  const routeParams = { environmentId: String(thread.environmentId), threadId: String(thread.id) };
  switch (props.surface) {
    case "files":
      return props.cwd === null ? null : (
        <ThreadFileNavigatorPane
          cwd={props.cwd}
          environmentId={thread.environmentId}
          projectName={props.projectTitle}
          selectedPath={null}
          onSelectFile={props.onSelectFile}
        />
      );
    case "diff":
      return (
        <ThreadMergeBackContext value={props.onMergeBack}>
          <ReviewSheet
            route={{ params: { environmentId: thread.environmentId, threadId: thread.id } }}
          />
        </ThreadMergeBackContext>
      );
    case "terminal":
      return (
        <ThreadTerminalRouteScreen
          route={{
            params: {
              ...routeParams,
              ...(props.terminalId ? { terminalId: props.terminalId } : {}),
            },
          }}
        />
      );
    case "browser":
      return (
        <BrowserPreviewScreen
          environmentId={thread.environmentId}
          threadId={thread.id}
          initialTabId={null}
          onClose={props.onClose}
        />
      );
    case "tasks":
      return <TasksScreen />;
    case "planner":
      return <PlannerView />;
    case "artifacts":
      return <ArtifactsView chat={{ environmentId: thread.environmentId, threadId: thread.id }} />;
    case "limits":
      return <LimitsPanelView />;
    case "linkedItems":
      return <ThreadPullRequestsSheet route={{ params: routeParams }} />;
    case "sideChat": {
      // The newest side chat, as the desktop's tab opens the one just started.
      const sideChat = sideChats.reduce<(typeof sideChats)[number] | null>(
        (newest, candidate) =>
          newest === null || candidate.createdAt > newest.createdAt ? candidate : newest,
        null,
      );
      return sideChat ? props.renderSideChat(String(sideChat.id)) : null;
    }
  }
}
