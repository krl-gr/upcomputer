import { selectedNavigationTab, visibleNavigationTabs } from "./navigation-tab-order";
import { uiTapReporter, workspaceTabTrack } from "../../observability/uiAnalytics";
import { requireNativeView } from "expo";
import { useGT } from "gt-react-native";
import { CommonActions, useNavigation } from "@react-navigation/native";
import {
  Keyboard,
  Platform,
  processColor,
  useWindowDimensions,
  View,
  type NativeSyntheticEvent,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";
import { useToolbarLayout } from "../../../components/ui/useToolbarLayout";
import { settingsHasColumns } from "../../../lib/layout";
import { rootNavigationRef } from "../../../lib/rootNavigation";
import { useWorkspaceConnectionState } from "../../../state/workspace";
import { androidWorkspaceNavigationColors } from "./android-workspace-navigation-colors";
import {
  androidWorkspaceTabNavigationState,
  type AndroidWorkspaceNavigationTab,
} from "./android-workspace-tabs";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { useSoftKeyboardShowing } from "../../keyboard/useSoftKeyboardShowing";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { useAndroidWorkspaceRoot } from "./AndroidWorkspaceTabsProvider";
import { useNavigationTabOrder, useHiddenNavigationTabs } from "./navigation-tabs";
import { useWorkspaceTabs } from "./WorkspaceTabsContext";
import {
  FLOATING_TABS,
  capsuleTabsMetrics,
  floatingTabsCover,
  floatingTabsBarWidth,
  floatingTabsMetrics,
} from "./floating-workspace-tabs";
import { MORE_TAB } from "./moreTab";
import { useBottomBarItems } from "./useBottomBarItems";
import { BOT_CHAT_FADE_SHARE, BotChatBottomFade } from "../../bots/chat/BotChatEdgeFade";

// Matches RAIL_WIDTH in the native rail.
export const ANDROID_WORKSPACE_RAIL_WIDTH = 72;

interface NativeNavigationProps extends ViewProps {
  readonly rail: boolean;
  readonly floating: boolean;
  readonly tabs: readonly string[];
  readonly itemLabels: Readonly<Record<string, string>>;
  readonly itemSymbols: Readonly<Record<string, string>>;
  readonly badgedTabs: readonly string[];
  readonly newThreadTitle: string;
  readonly selectedTab: AndroidWorkspaceNavigationTab;
  readonly dark: boolean;
  readonly textScale: number;
  readonly newEnabled: boolean;
  readonly safeAreaTop: number;
  readonly safeAreaBottom: number;
  readonly headerHeight: number;
  readonly containerColor: number;
  readonly selectedColor: number;
  readonly indicatorColor: number;
  readonly unselectedColor: number;
  readonly outlineColor: number;
  readonly actionColor: number;
  readonly actionContentColor: number;
  readonly onTabSelected: (
    event: NativeSyntheticEvent<{ readonly tab: AndroidWorkspaceNavigationTab }>,
  ) => void;
  readonly onNewThread: () => void;
  readonly onOverlayChange: (event: NativeSyntheticEvent<{ readonly overlay: boolean }>) => void;
}

const NativeNavigation = requireNativeView<NativeNavigationProps>("T3WorkspaceNavigation");

function nativeColor(value: string) {
  const color = processColor(value);
  return typeof color === "number" ? color : 0;
}

export function AndroidWorkspaceNavigation(props: {
  readonly onNewThread: () => void;
  readonly rail?: boolean;
  readonly floating?: boolean;
  /** The phone's centered capsule, as wide as the window allows. */
  readonly capsule?: boolean;
  readonly paneWidth?: number;
  readonly onSelect?: () => void;
  /** The rail needs the whole workspace while it widens over the list. */
  readonly onOverlayChange?: (overlay: boolean) => void;
}) {
  const workspace = useWorkspaceTabs()!;
  const gt = useGT();
  const order = useNavigationTabOrder();
  const hidden = useHiddenNavigationTabs();
  const root = useAndroidWorkspaceRoot();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const toolbar = useToolbarLayout();
  const connectionState = useWorkspaceConnectionState();
  const keyboardVisible = useSoftKeyboardShowing();
  const { layout } = useAdaptiveWorkspaceLayout();
  const { themeAppearance, themeVariables: colors } = useAppearancePreferences();
  const { scale, fabSize } = useAndroidControlSizing();
  const window = useWindowDimensions();
  const rail = Boolean(props.rail);
  const floating = !rail && Boolean(props.floating);
  // Like the iPhone: four tabs, then More in upstream's Settings slot.
  const tabs = [...visibleNavigationTabs(order, hidden), "settings" as const];
  const items = useBottomBarItems(tabs);
  const { containerColor, indicatorColor, selectedColor, unselectedColor, outlineColor } =
    androidWorkspaceNavigationColors(colors, rail, floating);
  const selectedTab = selectedNavigationTab(
    order,
    workspace.state.selectedTab,
    root?.settingsOpen ?? false,
    hidden,
  );
  // FloatingWorkspaceTabs starts the bar at the left inset, so a cutout narrows the room.
  const barWidth = floatingTabsBarWidth(props.paneWidth ?? window.width, insets.left);
  const metrics = props.capsule
    ? capsuleTabsMetrics(window.width, insets, fabSize)
    : floatingTabsMetrics(tabs.length, scale, fabSize, barWidth);
  if (!rail && keyboardVisible) return null;

  return (
    <View
      style={
        // The rail draws its own surface and pads the system bars; while open it spans the
        // workspace, so the rest of it must stay transparent.
        rail
          ? { flex: 1 }
          : floating
            ? undefined
            : { backgroundColor: containerColor, paddingBottom: insets.bottom }
      }
    >
      <NativeNavigation
        rail={rail}
        floating={floating}
        tabs={tabs}
        {...items}
        newThreadTitle={gt`New thread`}
        selectedTab={selectedTab}
        dark={themeAppearance === "dark"}
        textScale={scale}
        newEnabled={connectionState.hasConnections}
        safeAreaTop={toolbar.paddingTop}
        safeAreaBottom={insets.bottom}
        headerHeight={toolbar.height}
        containerColor={nativeColor(containerColor)}
        selectedColor={nativeColor(selectedColor)}
        indicatorColor={nativeColor(indicatorColor)}
        unselectedColor={nativeColor(unselectedColor)}
        outlineColor={nativeColor(outlineColor)}
        actionColor={nativeColor(colors["--color-primary"])}
        actionContentColor={nativeColor(colors["--color-primary-foreground"])}
        onTabSelected={(event) => {
          Keyboard.dismiss();
          const slot = event.nativeEvent.tab;
          const tab = slot === "settings" ? MORE_TAB : slot;
          uiTapReporter.report("tab", workspaceTabTrack(tab));
          workspace.dispatch({ type: "select", tab });
          // Reset the root stack even when a nested settings navigator has focus.
          // The provider renders inside the root stack's layout, so the container's root state is
          // that stack's current state.
          const rootState = rootNavigationRef.getRootState();
          // Between list tabs over Home alone the reset changes nothing, but its new state object
          // still re-renders every screen that reads focus.
          const alreadyHome =
            rootState?.routes.length === 1 && rootState.routes[0]?.name === "Home";
          if (root && rootState && !alreadyHome) {
            navigation.dispatch({
              ...CommonActions.reset(
                androidWorkspaceTabNavigationState(
                  rootState,
                  tab,
                  settingsHasColumns(Platform.OS, layout),
                ),
              ),
              target: root.key,
            });
          }
          props.onSelect?.();
        }}
        onNewThread={() => {
          uiTapReporter.report("button", "new_thread");
          Keyboard.dismiss();
          props.onNewThread();
        }}
        onOverlayChange={(event) => props.onOverlayChange?.(event.nativeEvent.overlay)}
        style={
          rail
            ? { flex: 1 }
            : floating
              ? {
                  width: metrics.pill + 2 * FLOATING_TABS.shadow,
                  height: metrics.height + 2 * FLOATING_TABS.shadow,
                }
              : { height: 80 * Math.max(1, scale) }
        }
      />
    </View>
  );
}

export function FloatingWorkspaceTabs(props: {
  readonly capsule?: boolean;
  readonly onNewThread: () => void;
  readonly paneWidth?: number;
  readonly onSelect?: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Up.computer: the phone's capsule floats over content that scrolls under it into a light fade.
  const { fabSize } = useAndroidControlSizing();
  const keyboardVisible = useSoftKeyboardShowing();
  const fade =
    props.capsule && !keyboardVisible ? (
      <BotChatBottomFade
        style={{ height: BOT_CHAT_FADE_SHARE * floatingTabsCover(insets, fabSize) }}
      />
    ) : null;
  return (
    <>
      {fade}
      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          left: Math.max(insets.left, FLOATING_TABS.edge) - FLOATING_TABS.shadow,
          right: props.capsule
            ? Math.max(insets.right, FLOATING_TABS.edge) - FLOATING_TABS.shadow
            : 0,
          bottom: insets.bottom + FLOATING_TABS.bottom - FLOATING_TABS.shadow,
          alignItems: "flex-start",
        }}
      >
        <AndroidWorkspaceNavigation {...props} floating />
      </View>
    </>
  );
}
