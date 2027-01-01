import { overflowNavigationTabs } from "../layout/workspace/navigation-tab-order";
import {
  NAVIGATION_TAB_ICONS,
  WORKSPACE_TAB_LABELS,
  useNavigationTabOrder,
  useHiddenNavigationTabs,
} from "../layout/workspace/navigation-tabs";
import { listedInMore } from "../layout/workspace/moreTab";
import { currentWorkspaceSelections } from "../layout/workspace/workspace-selection-store";
import { rememberedSettingsPage } from "../layout/workspace/workspace-tab-navigation";
import { useSelectWorkspaceTab } from "../layout/workspace/useSelectWorkspaceTab";
import {
  useWorkspaceTabControls,
  useWorkspaceTabsSelector,
} from "../layout/workspace/WorkspaceTabsContext";
import { ScreenScrollView as ScrollView } from "../../components/ui/ScreenScrollView";
import { EmptyState } from "../../components/ui/EmptyState";
import { useAuth, useUser } from "@clerk/expo";
import { useNavigationState } from "@react-navigation/native";
import { use, useEffect, useRef, useState, type ComponentProps } from "react";
import {
  Platform,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { useNativeColumnLayoutMetrics } from "../../native/native-layout-metrics";
import { deriveProjectGroupLabel } from "@t3tools/client-runtime/state/project-grouping";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasCloudPublicConfig } from "../cloud/publicConfig";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { useFloatingTopBarInset } from "../layout/workspace/flatScreenChrome";
import { useSavedRemoteConnections } from "../../state/use-remote-environment-registry";
import { SettingsRow } from "./components/SettingsRow";
import {
  SelectedSettingsRowContext,
  SettingsSection,
  SettingsSidebarContext,
} from "./components/SettingsSection";
import { SettingsScreen } from "./components/SettingsScreen";
import type { SettingsPageTarget } from "./components/settings-page-targets";
import { useSettingsEnvironmentMenu } from "./components/SettingsEnvironmentFilterHeader";
import { useSettingsEnvironmentFilter } from "./settings-environment-filter";
import { filterSettingsSections, type SettingsSearchRow } from "./settings-search";
import { usePaneRole } from "../../components/ui/Pane";
import { msg, useGT, useMessages } from "gt-react-native";
import { useUpstreamThreadRows } from "../home/sidebar/useUpstreamThreadRows";
import { openAccount } from "../layout/account-presentation";
import { workspaceTabTrack } from "../observability/uiAnalytics";

export function SettingsRouteScreen() {
  const list = useSettingsListPlacement();
  return <SettingsListScreen sidebar={list.sidebar} selected={list.selected} />;
}

/** The Settings list inside a workspace shell that draws its bar, title and search itself. */
export function WorkspaceSettingsList() {
  const list = useSettingsListPlacement();
  return (
    <SettingsSidebarContext value={list.sidebar ? { selected: list.selected } : null}>
      <View className="flex-1 bg-screen">
        <SettingsListContent />
      </View>
    </SettingsSidebarContext>
  );
}

function useSettingsListPlacement() {
  const sidebar = usePaneRole() === "sidebar";
  // The page open beside the list: the route right above the Settings tab's route. While
  // another tab is open this list stays mounted, hidden, and must keep showing the page Settings
  // reopens on; otherwise returning shows it unselected for a frame before the page arrives.
  const selected = useNavigationState((state) => {
    const list = state.routes.findIndex((route) => route.name === "Settings");
    return list < 0
      ? rememberedSettingsPage(currentWorkspaceSelections())
      : (state.routes[list + 1]?.name ?? null);
  });
  return { sidebar, selected };
}

function SettingsListContent() {
  return hasCloudPublicConfig() ? <ConfiguredSettingsRouteScreen /> : <LocalSettingsRouteScreen />;
}

export function SettingsListScreen(props: {
  readonly sidebar: boolean;
  readonly selected: string | null;
}) {
  const gt = useGT();
  const workspace = useWorkspaceTabControls();
  const settingsQuery = useWorkspaceTabsSelector((state) => state.tabs.settings.query);
  const environmentMenu = useSettingsEnvironmentMenu();
  return (
    <SettingsSidebarContext value={props.sidebar ? { selected: props.selected } : null}>
      <View className="flex-1 bg-screen">
        <SettingsScreen
          title={gt`Settings`}
          workspaceRoot={props.sidebar}
          menus={[environmentMenu]}
          search={
            workspace
              ? {
                  value: settingsQuery ?? "",
                  onChangeText: (query) =>
                    workspace.dispatch({
                      type: "query",
                      tab: "settings",
                      query,
                    }),
                  placeholder: gt`Search settings`,
                }
              : undefined
          }
        >
          <SettingsListContent />
        </SettingsScreen>
      </View>
    </SettingsSidebarContext>
  );
}

type SettingsListRow = ComponentProps<typeof SettingsRow> & SettingsSearchRow;

interface SettingsListSection {
  readonly title?: string;
  readonly rows: readonly SettingsListRow[];
}

function ConfiguredSettingsRouteScreen() {
  const gt = useGT();
  const { isLoaded, isSignedIn } = useAuth({ treatPendingAsSignedOut: false });
  const { user } = useUser();
  const { savedConnectionsById } = useSavedRemoteConnections();
  const accountLabel = !isLoaded
    ? gt`Checking`
    : !isSignedIn
      ? gt`Sign in`
      : (user?.primaryEmailAddress?.emailAddress ?? gt`Signed in`);

  return (
    <SettingsList
      connections={[
        {
          id: "account",
          icon: "person.crop.circle",
          label: gt`Up.computer account`,
          value: accountLabel,
          disabled: !isLoaded,
          onPress: openAccount,
          track: "settings.account",
        },
        environmentsRow(gt`Environments`, Object.keys(savedConnectionsById).length),
        accessRow(gt`Sharing & access`, Object.keys(savedConnectionsById).length),
        {
          id: "SettingsNotifications",
          icon: "bell.badge",
          label: gt`Notifications`,
          target: "SettingsNotifications",
        },
      ]}
    />
  );
}

function LocalSettingsRouteScreen() {
  const gt = useGT();
  const { savedConnectionsById } = useSavedRemoteConnections();
  return (
    <SettingsList
      connections={[
        environmentsRow(gt`Environments`, Object.keys(savedConnectionsById).length),
        accessRow(gt`Sharing & access`, Object.keys(savedConnectionsById).length),
      ]}
    />
  );
}

function environmentsRow(label: string, count: number): SettingsListRow {
  return {
    id: "SettingsEnvironments",
    icon: "desktopcomputer",
    label,
    value: `${count}`,
    valuePosition: "trailing",
    target: "SettingsEnvironments",
  };
}

function accessRow(label: string, environmentCount: number): SettingsListRow {
  return {
    id: "SettingsAccess",
    icon: "person.2",
    label,
    disabled: environmentCount === 0,
    target: "SettingsAccess",
  };
}

function SettingsList(props: { readonly connections: readonly SettingsListRow[] }) {
  const gt = useGT();
  const m = useMessages();
  // UIKit's scroll-edge material takes the scroll view's own color; like the chat list, match
  // the sidebar's surface so the bar doesn't darken over content at rest.
  // Grouped cards only lift off the screen surface; the drawer is as dark as they are.
  const listSurface = use(SettingsSidebarContext) ? "bg-drawer" : "bg-screen";
  const insets = useSafeAreaInsets();
  // UIKit insets the scroll view by its column's safe area, which this context can report as 0.
  const bottomSafeArea = useNativeColumnLayoutMetrics()?.safeArea.bottom ?? insets.bottom;
  const workspace = useWorkspaceTabControls();
  const query = useWorkspaceTabsSelector((state) => state.tabs.settings.query) ?? "";
  const overflowRows = useOverflowRows();
  const indexSections = useSettingsIndexSections();
  const sections = filterSettingsSections(
    [{ rows: overflowRows }, { title: gt`Connections`, rows: props.connections }, ...indexSections],
    query,
    m,
  );

  const paddingBottom =
    Platform.OS === "ios"
      ? Math.max(Math.max(bottomSafeArea, 18) + 18, workspace?.bottomClearance ?? 0) -
        bottomSafeArea
      : Math.max(Math.max(insets.bottom, 18) + 18, workspace?.bottomClearance ?? 0);
  const reveal = useRevealSelectedRow(paddingBottom);

  return (
    <View collapsable={false} className="flex-1">
      <ScrollView
        {...reveal.scrollProps}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        className={`flex-1 ${listSurface}`}
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{
          // The workspace's clearance keeps the last row above its search field and keyboard.
          paddingBottom,
        }}
      >
        {sections.length ? (
          <SelectedSettingsRowContext value={reveal.setRow}>
            {sections.map((section, index) => (
              <SettingsSection key={section.title ?? `untitled-${index}`} title={section.title}>
                {section.rows.map(({ id, ...row }) => (
                  <SettingsRow key={id} {...row} />
                ))}
              </SettingsSection>
            ))}
          </SelectedSettingsRowContext>
        ) : (
          <EmptyState
            variant="plain"
            title={gt`No results`}
            detail={gt`No settings match “${{ query: query.trim() }}”.`}
          />
        )}
      </ScrollView>
    </View>
  );
}

/**
 * On Android the floating tab bar covers the end of the list beside a page, and a turned tablet
 * leaves less of the list on screen: keeps the highlighted row clear of that and of the top bar.
 */
function useRevealSelectedRow(covered: number) {
  const android = Platform.OS === "android";
  const inSidebar = use(SettingsSidebarContext) !== null;
  const topInset = useFloatingTopBarInset();
  const [row, setRow] = useState<ViewInstance | null>(null);
  const scroller = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const [height, setHeight] = useState(0);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the list, a native scroll view, to the row highlighted in it once both are laid out
  useEffect(() => {
    const list = scroller.current;
    if (!row || !list || height === 0) return;
    const content: ViewInstance | null = list.getInnerViewRef();
    if (!content) return;
    // In the content's own coordinates: window ones can miss a scroll that has just ended.
    row.measureLayout(content, (_x, top, _width, rowHeight) => {
      const above = top - rowHeight / 2 - topInset;
      const below = top + rowHeight - (height - covered);
      const y = Math.max(below, Math.min(above, offset.current));
      if (Math.abs(y - offset.current) >= 1) list.scrollTo({ y, animated: false });
    });
  }, [row, height, covered, topInset]);
  if (!android || !inSidebar) return { setRow: null, scrollProps: undefined };
  return {
    setRow,
    scrollProps: {
      ref: scroller,
      scrollEventThrottle: 32,
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = event.nativeEvent.contentOffset.y;
      },
      onLayout: (event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height),
    },
  };
}

function useSettingsIndexSections(): SettingsListSection[] {
  const gt = useGT();
  const upstreamThreadRows = useUpstreamThreadRows();
  const { selectedTargets, projectGroups, selectedProjectKey } = useSettingsEnvironmentFilter();
  const noServerTargets = selectedTargets.length === 0;
  const selectedProject = projectGroups.find((group) => group.key === selectedProjectKey);
  const scopedProjectMembers =
    selectedProject?.members
      .map((member) => member.project)
      .filter((project) =>
        selectedTargets.some((target) => target.environmentId === project.environmentId),
      ) ?? [];
  const projectLabel =
    selectedProject && scopedProjectMembers.length > 0
      ? deriveProjectGroupLabel({
          groupKey: selectedProject.key,
          representative: scopedProjectMembers[0]!,
          members: scopedProjectMembers,
        })
      : (selectedProject?.label ?? gt`Unavailable project`);
  const page = (
    target: SettingsPageTarget,
    icon: SettingsListRow["icon"],
    label: string,
    extra?: Pick<SettingsListRow, "disabled" | "value">,
  ): SettingsListRow => ({ id: target, icon, label, target, ...extra });
  const serverPage = (target: SettingsPageTarget, icon: SettingsListRow["icon"], label: string) =>
    page(target, icon, label, { disabled: noServerTargets });
  // The same pages and groups as Settings on web, minus what mobile has no setting for.
  return [
    {
      rows: [
        page("SettingsOrganization", "gearshape", gt`General`),
        page("SettingsAppearance", "paintbrush", gt`Appearance`),
        {
          ...page("SettingsThreadRows", "text.alignleft", gt`Thread rows`),
          // Up.computer: only upstream's rows have the swipe settings.
          terms: upstreamThreadRows ? [msg("Swipe actions"), msg("Full swipe")] : [],
        },
        page("SettingsFollowUp", "bubble.left.and.bubble.right", gt`Chat`),
        page("SettingsNavigation", "line.3.horizontal", gt`Navigation tabs`),
        page("SettingsKeyboard", "keyboard", gt`Keyboard`),
        page("SettingsVoice", "mic", gt`Voice`),
      ],
    },
    {
      title: gt`Agents`,
      rows: [
        serverPage("SettingsProviderAccounts", "person.crop.circle", gt`Providers`),
        serverPage("SettingsThreads", "text.bubble", gt`Threads`),
        page("SettingsScheduledTasks", "clock", gt`Scheduled prompts`),
        serverPage("SettingsTools", "wrench.and.screwdriver", gt`Tools`),
      ],
    },
    {
      title: gt`Code`,
      rows: [
        page(
          "SettingsProjectOverview",
          "folder",
          gt`Projects`,
          selectedProjectKey !== null ? { value: projectLabel } : undefined,
        ),
        serverPage(
          "SettingsEnvironmentSourceControl",
          "arrow.triangle.branch",
          gt`Source control & issues`,
        ),
        serverPage("SettingsWorktrees", "square.on.square", gt`Worktrees`),
        page("SettingsDiffs", "file.diff", gt`Diffs`),
      ],
    },
    {
      rows: [
        {
          ...serverPage("SettingsEnvironmentMaintenance", "arrow.clockwise", gt`Maintenance`),
          terms:
            selectedProjectKey === null &&
            selectedTargets.some(
              (target) => target.serverConfig.environment.capabilities.agentFeedback,
            )
              ? [msg({ context: "settings search keyword" })`agent feedback`]
              : [],
        },
        {
          ...page("SettingsLabs", "flask", gt`Labs`),
          terms: [msg("Fold background updates")],
        },
        page("SettingsAbout", "info.circle", gt`About`),
        page("SettingsArchive", "archivebox", gt`Archive`),
      ],
    },
  ];
}

function useOverflowRows(): SettingsListRow[] {
  const m = useMessages();
  const order = useNavigationTabOrder();
  const hidden = useHiddenNavigationTabs();
  const { layout } = useAdaptiveWorkspaceLayout();
  const tabs =
    Platform.OS === "android" && layout.usesSplitView
      ? []
      : overflowNavigationTabs(order, hidden).filter((tab) => !listedInMore(tab));
  const selectTab = useSelectWorkspaceTab();
  return tabs.map((tab) => ({
    id: tab,
    icon: NAVIGATION_TAB_ICONS[tab],
    label: m(WORKSPACE_TAB_LABELS[tab]),
    onPress: () => selectTab(tab),
    track: workspaceTabTrack(tab),
  }));
}
