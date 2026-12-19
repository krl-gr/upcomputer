import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { NavigationContext } from "@react-navigation/native";
import { useGT } from "gt-react-native";
import type { MenuAction } from "@react-native-menu/menu";
import { use, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";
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
  BOT_CHAT_EDGE_FADE,
  BotChatBottomFade,
  BotChatTopFade,
} from "../bots/chat/BotChatEdgeFade";
import { BOT_CHAT_GAP } from "../bots/chat/botChatChrome";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { ContentUnderBarsContext } from "../bots/chat/contentUnderBars";
import { TaskRouteScreen } from "../tasks/TaskRouteScreen";
import { TasksScreen } from "../tasks/TasksScreen";
import { TaskTabContext, TaskTabsContext } from "../tasks/taskTabs";
import { ThreadTerminalRouteScreen } from "../terminal/ThreadTerminalRouteScreen";
import { ThreadMergeBackContext } from "../threads/ThreadGitControls";
import { ThreadPullRequestsSheet } from "../threads/ThreadPullRequestsSheet";
import {
  createSidePanelBarStore,
  SIDE_PANEL_FLOATING_BAR_HEIGHT,
  SidePanelBarSlot,
  SidePanelFloatingBar,
  SidePanelHeaderRow,
} from "./sidePanelBar";
import { sidePanelNavigation } from "./sidePanelNavigation";
import { SIDE_PANEL_TAB_STRIP_HEIGHT, SidePanelTabStrip } from "./SidePanelTabStrip";
import { useSidePanelEntries, type SurfaceEntry } from "./useSidePanelEntries";
import {
  closeSidePanelTab,
  isSurfaceTabId,
  openSidePanelSurface,
  openSidePanelTaskTab,
  openSidePanelTaskTabsBehind,
  setSidePanelTaskTitle,
  setSidePanelTerminal,
  updateSidePanel,
  useSidePanel,
  type SidePanelSurface,
  type SidePanelTab,
  type SidePanelTabId,
  type SidePanelTask,
} from "./sidePanelState";

/**
 * The desktop's right panel beside a chat: one header row whose select switches between the open
 * views, each one of the phone's screens, opens and closes views, and shows the current view's
 * actions; with no view open it lists the views the desktop offers for this chat, minus Device.
 * A sheet on the phone, the inspector column on the iPad.
 */
export function ThreadSidePanel(props: {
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
}) {
  const gt = useGT();
  const { thread } = props;
  const threadKey = `${thread.environmentId}:${thread.id}`;
  const panel = useSidePanel(threadKey);
  // The chat route's, which the inspector hands its panes.
  const navigation = use(NavigationContext);
  const closePanel = use(InspectorCloseContext);
  const closeSheet = use(InspectorSheetContext);
  // The phone's bot chat layer: the panel fills the screen under the composer, so it has the
  // desktop's tabs (a task opens as a tab of its own) and the bar under the composer closes it.
  const chatLayer = use(BotChatPanelContext);
  const inChatLayer = chatLayer !== null;
  const insets = useSafeAreaInsets();
  // The tabs, and a view's actions under them, float over the views: this is how much they cover.
  const [topChrome, setTopChrome] = useState(insets.top + SIDE_PANEL_TAB_STRIP_HEIGHT);
  // What a view must keep clear of: null outside the chat layer, where nothing floats over it.
  const paneInsets = (tasks: boolean) =>
    chatLayer && {
      top: topChrome,
      bottom: chatLayer.composerInset + (tasks ? FLOATING_BAR_CLEARANCE : 0),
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
  // Closing the last view closes the panel too: an empty panel only repeats the bar's menu.
  const closeTab = (id: SidePanelTabId) => {
    const last = panel.tabs.length === 1 && panel.tabs[0]?.id === id;
    update((state) => closeSidePanelTab(state, id));
    if (last && !inChatLayer) closePanel?.();
  };

  const [barStore] = useState(createSidePanelBarStore);
  const current = panel.tabs.find((tab) => tab.id === panel.active) ?? null;
  const currentEntry = current && isSurfaceTabId(current.id) ? entryOf(current.id) : undefined;

  const renderTab = (tab: SidePanelTab) => {
    const scoped =
      navigation &&
      sidePanelNavigation(navigation, {
        close: () => closeTab(tab.id),
        leave,
        // A task opens as a tab of its own; one that has a tab gets that tab.
        open: (name, params) => {
          if (!inChatLayer || name !== "Task") return false;
          update((state) => openSidePanelTaskTab(state, params as SidePanelTask));
          return true;
        },
        replace: (name, params) => {
          if (tab.id !== "terminal" || name !== "ThreadTerminal") return false;
          const terminalId = (params as { readonly terminalId?: string } | undefined)?.terminalId;
          if (terminalId) update((state) => setSidePanelTerminal(state, terminalId));
          return true;
        },
      });
    return (
      <NavigationContext.Provider value={scoped}>
        {/* A row's page opens over the chat through `scoped`, not in place of it. */}
        <SelectsDetailOverPageContext value>
          {/* The header row closes the panel, so a screen's bar keeps no close button of its own. */}
          <InspectorCloseContext value={null}>
            <SidePanelBarSlot store={barStore} viewKey={tab.id}>
              {tab.task ? (
                <TaskTabContext
                  value={{
                    onTitle: (title) =>
                      update((state) => setSidePanelTaskTitle(state, tab.id, title)),
                  }}
                >
                  <PaneInsets insets={paneInsets(false)}>
                    <TaskRouteScreen route={{ params: tab.task }} />
                  </PaneInsets>
                </TaskTabContext>
              ) : isSurfaceTabId(tab.id) ? (
                <TaskTabsContext
                  value={
                    inChatLayer
                      ? {
                          openBehind: (tasks) =>
                            update((state) => openSidePanelTaskTabsBehind(state, tasks)),
                        }
                      : null
                  }
                >
                  <PaneInsets
                    insets={paneInsets(tab.id === "tasks")}
                    padded={
                      Platform.OS === "android"
                        ? !SCROLLS_UNDER_CONTROLS.has(tab.id)
                        : PADDED_ON_IOS.has(tab.id)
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
          </InspectorCloseContext>
        </SelectsDetailOverPageContext>
      </NavigationContext.Provider>
    );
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
            subactions: panel.tabs.map((tab) => {
              const entry = isSurfaceTabId(tab.id) ? entryOf(tab.id) : undefined;
              return {
                id: `show:${tab.id}`,
                title: entry?.label ?? tab.id,
                image: entry?.symbol,
                state: tab.id === current?.id ? ("on" as const) : ("off" as const),
              };
            }),
          },
          {
            id: "manage",
            title: "",
            displayInline: true,
            subactions: [
              { id: "open", title: gt`Open view`, image: "plus", subactions: openActions },
              ...(current ? [{ id: "close", title: gt`Close view`, image: "xmark" }] : []),
            ],
          },
        ];
  const onSelect = (id: string) => {
    if (id === "close") {
      if (current) closeTab(current.id);
      return;
    }
    const [kind, surface] = id.split(":") as [string, SurfaceEntry["surface"] | undefined];
    if (surface === undefined) return;
    if (kind === "open") open(surface);
    else if (kind === "show" && surface !== "pullRequest")
      update((state) => ({ ...state, active: surface }));
  };
  const selectTitle = currentEntry?.label ?? current?.id ?? gt`Open view`;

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
                      insets={chatLayer && { top: insets.top, bottom: chatLayer.composerInset }}
                    />
                  ),
                },
              ]),
          ...panel.tabs.map((tab) => ({ key: tab.id, render: () => renderTab(tab) })),
        ],
      }}
      onClose={() => closePanel?.()}
    />
  );

  if (chatLayer)
    return (
      <View className="flex-1 bg-sheet">
        {panes}
        {/* When no tab is open, the launcher cards already offer every view, so hide the lone "+". */}
        {panel.tabs.length > 0 ? (
          <View
            className="absolute top-0 right-0 left-0"
            onLayout={(event) => setTopChrome(event.nativeEvent.layout.height)}
          >
            <BotChatTopFade cover={topChrome} />
            <SidePanelTabStrip
              style={{ paddingTop: insets.top }}
              tabs={panel.tabs.map((tab) => {
                const entry = isSurfaceTabId(tab.id) ? entryOf(tab.id) : undefined;
                return tab.task
                  ? { id: tab.id, title: tab.task.title ?? gt`Task`, icon: "circle-check" as const }
                  : { id: tab.id, title: entry?.label ?? tab.id, icon: entry?.icon ?? "plus" };
              })}
              activeId={current?.id ?? null}
              onSelect={(id) => update((state) => ({ ...state, active: id as SidePanelTabId }))}
              onClose={(id) => closeTab(id as SidePanelTabId)}
              addActions={openActions}
              onAdd={onSelect}
            />
            {/* A view's own actions, under the tabs. Tasks float theirs over the list instead. */}
            {current && isSurfaceTabId(current.id) && current.id !== "tasks" ? (
              <SidePanelHeaderRow
                store={barStore}
                viewKey={current.id}
                hideEmpty
                leading={null}
                trailing={null}
              />
            ) : null}
          </View>
        ) : null}
        <ComposerEdge composerHeight={chatLayer.composerHeight}>
          {current?.id === "tasks" ? (
            <SidePanelFloatingBar store={barStore} viewKey={current.id} />
          ) : null}
        </ComposerEdge>
      </View>
    );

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
                name={currentEntry?.icon ?? "plus"}
                size={18}
                tintColorClassName="accent-icon"
              />
              <Text numberOfLines={1} className="shrink text-[17px] font-t3-medium text-foreground">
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

/**
 * The panel's bottom edge in the chat layer, where the composer and the bar float over the view:
 * the soft edge the view scrolls into, and the view's own floating actions just above the composer.
 */
function ComposerEdge(props: {
  readonly composerHeight: SharedValue<number>;
  readonly children: ReactNode;
}) {
  const { composerHeight } = props;
  const floats = props.children !== null;
  const fadeStyle = useAnimatedStyle(() => ({
    height: composerHeight.value + BOT_CHAT_EDGE_FADE,
  }));
  const barStyle = useAnimatedStyle(() => ({ bottom: composerHeight.value + FLOATING_BAR_GAP }));
  return (
    <>
      <BotChatBottomFade style={fadeStyle} />
      {floats ? (
        <Animated.View
          pointerEvents="box-none"
          className="absolute right-0 left-0 items-center"
          style={barStyle}
        >
          {props.children}
        </Animated.View>
      ) : null}
    </>
  );
}

/** Views whose lists inset themselves on Android too, so they scroll under the controls there. */
const SCROLLS_UNDER_CONTROLS = new Set<SidePanelTabId>(["tasks", "files", "diff", "terminal"]);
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

// Above the composer's own 6pt top padding: the two make the bot chat's one gap.
const FLOATING_BAR_GAP = BOT_CHAT_GAP - 6;
const FLOATING_BAR_CLEARANCE = SIDE_PANEL_FLOATING_BAR_HEIGHT + FLOATING_BAR_GAP + 8;

/** No view open yet: the views to open, each its own card. Views the chat can't show are dimmed. */
function SurfaceLauncher(props: {
  readonly entries: ReadonlyArray<SurfaceEntry>;
  readonly onOpen: (surface: SurfaceEntry["surface"]) => void;
  /** What floats over the list, which it scrolls under. */
  readonly insets: PaneInsetsValue;
}) {
  const insets = useSafeAreaInsets();
  const floating = props.insets;
  return (
    <ScrollView
      className="flex-1 bg-sheet"
      alwaysBounceVertical
      contentInsetAdjustmentBehavior="never"
      scrollIndicatorInsets={floating ?? undefined}
      automaticallyAdjustsScrollIndicatorInsets={floating === null}
      contentContainerClassName={floating ? "gap-2 px-5" : "gap-2 px-5 pt-5"}
      contentContainerStyle={
        floating
          ? {
              flexGrow: 1,
              justifyContent: "flex-end",
              paddingTop: floating.top + 16,
              paddingBottom: floating.bottom + 16,
            }
          : { paddingBottom: Math.max(insets.bottom, 18) + 18 }
      }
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
