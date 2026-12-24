import { selectedNavigationTab, visibleNavigationTabs } from "./navigation-tab-order";
import { uiTapReporter, workspaceTabTrack } from "../../observability/uiAnalytics";
import { requireNativeView } from "expo";
import { View, useWindowDimensions, type NativeSyntheticEvent, type ViewProps } from "react-native";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { nativeSidebarColumnWidth } from "../../../lib/layout";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useNavigationTabOrder, useHiddenNavigationTabs } from "./navigation-tabs";
import { useWorkspaceTabs } from "./WorkspaceTabsContext";
import { useSelectWorkspaceTab } from "./useSelectWorkspaceTab";
import { useFloatingWorkspaceTabs } from "./useSystemWorkspaceTabBar";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { MORE_TAB } from "./moreTab";
import { useBottomBarItems } from "./useBottomBarItems";

const NativeSidebarTabBar = requireNativeView<
  ViewProps & {
    tabs: readonly string[];
    selectedTab: string;
    tabLabels: Readonly<Record<string, string>>;
    selectedColor: string;
    appearance: string;
    showsCompose: boolean;
    composeLabel: string;
    compact?: boolean;
    itemSymbols?: Readonly<Record<string, string>>;
    badgedTabs?: readonly string[];
    onSelectionChange: (event: NativeSyntheticEvent<{ tab: string }>) => void;
    onCompose: () => void;
  }
>("T3NativeControls", "SidebarTabBar");

/**
 * The workspace tab bar wherever it's drawn. A sidebar column hosts it so it slides with the
 * column. A page uses that same width, or the whole window when the split is collapsed.
 */
export function WorkspaceTabDock(props: { readonly placement: "column" | "window" }) {
  const workspace = useWorkspaceTabs()!;
  const { layout } = useAdaptiveWorkspaceLayout();
  const deviceType = useDeviceType();
  const { width: windowWidth } = useWindowDimensions();
  const order = useNavigationTabOrder();
  const hidden = useHiddenNavigationTabs();
  const tabs = [...visibleNavigationTabs(order, hidden), "settings" as const];
  const selectTab = useSelectWorkspaceTab();
  const { colors, colorScheme } = useControlTheme();
  // Up.computer's bar has no compose button, so floating tabs keep no room for one.
  const compact = useFloatingWorkspaceTabs();
  const { itemLabels: tabLabels, ...items } = useBottomBarItems(tabs);
  const width =
    props.placement === "column"
      ? undefined
      : layout.usesSplitView
        ? nativeSidebarColumnWidth(layout)
        : windowWidth;
  // UIKit loses accessible names when updating nil-titled items in place.
  const tabBarKey = tabs.map((tab) => `${tab}=${tabLabels[tab]}`).join(":");
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        bottom: 0,
        height: 128,
        ...(width === undefined ? { right: 0 } : { width }),
      }}
    >
      <NativeSidebarTabBar
        key={tabBarKey}
        tabs={tabs}
        selectedTab={selectedNavigationTab(
          order,
          workspace.state.selectedTab,
          workspace.settingsOpen,
          hidden,
        )}
        tabLabels={tabLabels}
        selectedColor={colors["--color-foreground"]}
        appearance={colorScheme}
        showsCompose={false}
        composeLabel=""
        {...items}
        compact={compact}
        onCompose={() => {}}
        onSelectionChange={({ nativeEvent }) => {
          const tab = tabs.find((candidate) => candidate === nativeEvent.tab);
          // Up.computer's fifth slot is More, which lists Settings.
          const selected = tab === "settings" ? MORE_TAB : tab;
          if (selected === undefined) return;
          uiTapReporter.report("tab", workspaceTabTrack(selected));
          selectTab(selected);
        }}
        // Keep the host stable while UIKit updates the bars' intrinsic size and safe area together.
        style={{
          position: "absolute",
          bottom: 0,
          left: compact ? 8 : 0,
          maxWidth: layout.variant === "medium" ? 280 : undefined,
          right: compact ? 12 : 0,
          height: 128,
        }}
      />
    </View>
  );
}
