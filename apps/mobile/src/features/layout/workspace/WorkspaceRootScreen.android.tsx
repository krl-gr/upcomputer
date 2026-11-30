import { useGT, useMessages } from "gt-react-native";
import { useAndroidFloatingTabs } from "../../settings/appearance/AppearancePreferencesProvider";
import { WorkspaceNoTabs } from "./WorkspaceNoTabs";
import { WORKSPACE_TAB_LABELS, useEnabledNavigationTabs } from "./navigation-tabs";
import { NAVIGATION_TAB_ORDER } from "./navigation-tab-order";
import { WorkspaceExtraTab } from "./WorkspaceExtraTab";
import type { ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { AppBar } from "../../../components/ui/AppBar";
import { WorkspaceEmptyDetail } from "../WorkspaceEmptyDetail";
import { ScreenContent } from "../../../components/ui/ScreenContent";
import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";
import { HomeRouteScreen } from "../../home/HomeRouteScreen";
import { PullRequestsScreen } from "../../pull-requests/PullRequestsScreen";
import { ListSearchToolbar } from "./ListSearchToolbar.android";
import { IssuesScreen } from "../../issues/IssuesScreen";
import { useAdaptiveWorkspaceLayout } from "../AdaptiveWorkspaceLayout";
import { WorkspaceSettledContentWidthContext } from "../workspace-content-width";
import { AndroidWorkspaceNavigation, FloatingWorkspaceTabs } from "./AndroidWorkspaceNavigation";
import { FLOATING_TABS } from "./floating-workspace-tabs";
import { WorkspaceTabsContext, useWorkspaceTabs } from "./WorkspaceTabsContext";
import { WorkspaceTabPanes } from "./WorkspaceTabPanes";
import { WorkspaceAppBarScope } from "../../../components/ui/WorkspaceAppBar.android";
import { usePaneRole } from "../../../components/ui/Pane";
import { AndroidWorkspaceSidebar } from "./AndroidWorkspaceSidebar.android";
import type { WorkspaceTab } from "./workspace-tabs-state";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { useHardwareBack } from "../../../lib/backHandler";
import { androidWorkspacePageTab } from "./android-workspace-tabs";
import { MORE_TAB, openedFromMore } from "./moreTab";
import { MoreScreen } from "./MoreScreen";
import { NotificationsScreen } from "../../notifications/NotificationsScreen";
import { TasksScreen } from "../../tasks/TasksScreen";
import { TasksOwnsAppBarContext } from "../../tasks/tasksAppBarContext";

const TABS: readonly WorkspaceTab[] = NAVIGATION_TAB_ORDER;

export function WorkspaceRootScreen() {
  return usePaneRole() === "sidebar" ? <AndroidWorkspaceSidebar /> : <WorkspaceRoot />;
}

function WorkspaceRoot() {
  const gt = useGT();
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const { layout, startNewTask, workspacePageWidth } = useAdaptiveWorkspaceLayout();
  const workspace = useWorkspaceTabs()!;
  const enabled = useEnabledNavigationTabs();
  const insets = useSafeAreaInsets();
  const { fabClearance, fabSize } = useAndroidControlSizing();
  const context = {
    ...workspace,
    bottomClearance: layout.usesSplitView
      ? workspace.bottomClearance
      : floatingTabsEnabled
        ? insets.bottom + FLOATING_TABS.bottom + FLOATING_TABS.edge + fabSize
        : workspace.state.selectedTab === "threads"
          ? fabClearance + 16
          : 16,
  };
  const tab = workspace.state.selectedTab;
  const selectTab = useSelectWorkspaceTab();
  // Tabs are panes of Home, not routes, so Back has nothing to pop and would leave the app.
  // Sections More opened go back to More. An open search keeps Back for itself.
  useHardwareBack(
    tab !== "threads" &&
      enabled.includes("threads") &&
      workspace.state.tabs[tab].searchMode === "resting",
    () => {
      selectTab(openedFromMore(tab, false) ? MORE_TAB : "threads");
      return true;
    },
  );

  return (
    <WorkspaceTabsContext value={context}>
      <View className={layout.usesSplitView ? "flex-1 bg-screen" : "flex-1 bg-header"}>
        {!layout.usesSplitView ? (
          <NativeStackScreenOptions options={{ headerShown: false }} />
        ) : null}
        <SafeAreaInsetsContext
          value={
            layout.usesSplitView
              ? insets
              : floatingTabsEnabled
                ? androidWorkspacePageTab(tab)
                  ? { ...insets, bottom: context.bottomClearance }
                  : insets
                : { ...insets, bottom: 0 }
          }
        >
          {enabled.length === 0 ? (
            layout.usesSplitView ? (
              <View className="flex-1 bg-screen" />
            ) : (
              <WorkspaceNoTabs />
            )
          ) : (
            <WorkspaceAppBarScope enabled={!layout.usesSplitView}>
              <WorkspaceTabPanes
                tabs={TABS}
                selected={tab}
                renderTab={(tab) =>
                  tab === "threads" ? (
                    <HomeRouteScreen />
                  ) : androidWorkspacePageTab(tab) ? (
                    <WorkspacePageFrame width={workspacePageWidth ?? null}>
                      {tab === "usage" ? (
                        <WorkspaceExtraTab tab={tab} />
                      ) : (
                        <WorkspaceTabPage tab={tab} />
                      )}
                    </WorkspacePageFrame>
                  ) : layout.usesSplitView ? (
                    <>
                      <NativeStackScreenOptions options={{ headerShown: false }} />
                      <AppBar
                        embedded
                        title={
                          tab === "issues"
                            ? gt("Issues", { $context: "screen title, list of issues" })
                            : gt("Pull requests")
                        }
                      />
                      <WorkspaceEmptyDetail tab={tab} />
                    </>
                  ) : tab === "issues" ? (
                    <IssuesScreen
                      renderFrame={(filters, list) => (
                        <>
                          <ListSearchToolbar tab="issues" filters={filters} />
                          <ScreenContent>{list}</ScreenContent>
                        </>
                      )}
                    />
                  ) : (
                    <PullRequestsScreen
                      renderFrame={(filters, list) => (
                        <>
                          <ListSearchToolbar tab="pullRequests" filters={filters} />
                          <ScreenContent>{list}</ScreenContent>
                        </>
                      )}
                    />
                  )
                }
              />
            </WorkspaceAppBarScope>
          )}
        </SafeAreaInsetsContext>
        {layout.usesSplitView ? null : floatingTabsEnabled ? (
          <FloatingWorkspaceTabs capsule onNewThread={startNewTask} />
        ) : (
          <AndroidWorkspaceNavigation onNewThread={startNewTask} />
        )}
      </View>
    </WorkspaceTabsContext>
  );
}

/** Tasks, Notifications and More: the shared screens under Android's own app bar. */
function WorkspaceTabPage(props: { readonly tab: "tasks" | "notifications" | "more" }) {
  const m = useMessages();
  if (props.tab === "tasks")
    return (
      // The view's toolbar draws the bar, with its + and menu.
      <ScreenContent>
        <TasksOwnsAppBarContext value>
          <TasksScreen />
        </TasksOwnsAppBarContext>
      </ScreenContent>
    );
  return (
    <>
      <AppBar title={m(WORKSPACE_TAB_LABELS[props.tab])} />
      <ScreenContent>
        {props.tab === "notifications" ? <NotificationsScreen /> : <MoreScreen />}
      </ScreenContent>
    </>
  );
}

// Hidden, the page sits in the narrower pane beside the list; laying it out at the width it opens
// at keeps measured bars and breakpoints from catching up a frame after it appears.
function WorkspacePageFrame(props: {
  readonly width: number | null;
  readonly children: ReactNode;
}) {
  if (props.width === null) return props.children;
  return (
    <WorkspaceSettledContentWidthContext value={props.width}>
      <View style={{ flex: 1, width: props.width }}>{props.children}</View>
    </WorkspaceSettledContentWidthContext>
  );
}
