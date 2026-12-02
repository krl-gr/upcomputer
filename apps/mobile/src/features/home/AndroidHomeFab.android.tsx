import { useGT } from "gt-react-native";
import { useRef, useState, type ComponentProps } from "react";
import {
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ScrollComposeButton } from "../../components/ScrollComposeButton.android";
import {
  androidHomeFabPosition,
  type AndroidHomeFabLayout as SharedAndroidHomeFabLayout,
} from "./AndroidHomeFab.shared";
import { useWorkspaceState } from "../../state/workspace";
import { FabScrollContext, FabTopContext } from "./FabScrollContext";
import { updateFabScroll } from "./fab-scroll";
import { useAndroidControlSizing } from "../../components/ui/useAndroidControlSizing";
import {
  WorkspaceTabsContext,
  useWorkspaceTabControls,
} from "../layout/workspace/WorkspaceTabsContext";
import { FLOATING_TABS, floatingTabsMetrics } from "../layout/workspace/floating-workspace-tabs";
import { useEnabledNavigationTabs } from "../layout/workspace/navigation-tabs";
import { navigationBarSlotCount } from "../layout/workspace/navigation-tab-order";
import { AndroidCreateMenu } from "./AndroidCreateMenu.android";
import {
  useAppearancePreferences,
  useAndroidFloatingTabs,
} from "../settings/appearance/AppearancePreferencesProvider";

type AndroidHomeFabLayoutProps = ComponentProps<typeof SharedAndroidHomeFabLayout>;

/**
 * The phone's Chats has no floating button, as on iPhone: new chats, bots and tasks start from the
 * Threads and Bots section headers and the Tasks tab. A sidebar column keeps New by its capsule.
 */
export function AndroidHomeFabLayout(props: AndroidHomeFabLayoutProps) {
  return props.sidebar ? <SidebarFabLayout {...props} /> : props.children;
}

function SidebarFabLayout(props: AndroidHomeFabLayoutProps) {
  const gt = useGT();
  const floatingTabsEnabled = useAndroidFloatingTabs();
  const insets = useSafeAreaInsets();
  const { appearance } = useAppearancePreferences();
  const { fontScale } = useWindowDimensions();
  const [layoutWidth, setLayoutWidth] = useState<number | null>(null);
  const { state } = useWorkspaceState();
  const [expanded, setExpanded] = useState(true);
  const { scale, fabSize } = useAndroidControlSizing();
  const enabledTabs = useEnabledNavigationTabs();
  const barWidth =
    layoutWidth === null
      ? undefined
      : layoutWidth - (Math.max(insets.left, FLOATING_TABS.edge) - FLOATING_TABS.edge);
  // The phone's capsule spans the window, so New thread floats above its trailing end.
  const aboveCapsule = floatingTabsEnabled && !props.sidebar;
  const capsuleTop = insets.bottom + FLOATING_TABS.bottom + fabSize;
  const size =
    floatingTabsEnabled && !aboveCapsule
      ? floatingTabsMetrics(navigationBarSlotCount(enabledTabs.length), scale, fabSize, barWidth)
          .height
      : fabSize;
  const workspace = useWorkspaceTabControls();
  const bottomClearance = aboveCapsule
    ? capsuleTop + FLOATING_TABS.gap + size + FLOATING_TABS.edge
    : insets.bottom + FLOATING_TABS.bottom + FLOATING_TABS.edge + size;
  const context = floatingTabsEnabled && workspace ? { ...workspace, bottomClearance } : workspace;
  const scrollState = useRef({ anchor: 0, expanded: true });
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const next = updateFabScroll(
      scrollState.current,
      contentOffset.y,
      contentSize.height - layoutMeasurement.height,
    );
    if (next.expanded !== scrollState.current.expanded) setExpanded(next.expanded);
    scrollState.current = next;
  };

  const showFab =
    !props.disabled &&
    (!props.sidebar || floatingTabsEnabled) &&
    state.hasConnections &&
    layoutWidth !== null;
  const fabPosition = aboveCapsule
    ? {
        right: Math.max(insets.right, FLOATING_TABS.edge),
        bottom: capsuleTop + FLOATING_TABS.gap,
      }
    : floatingTabsEnabled
      ? { right: FLOATING_TABS.edge, bottom: insets.bottom + FLOATING_TABS.bottom }
      : androidHomeFabPosition(insets.bottom, props.sidebar);
  // Floating navigation already reports its row, FAB included, through bottomClearance.
  const fabTop = showFab && !floatingTabsEnabled ? fabPosition.bottom + size : undefined;

  // Remount only the FAB when its font or pane changes to clear the cached expanded width.
  // Floating navigation shares this row; Material split views put New thread in the rail.
  return (
    <View className="flex-1" onLayout={(event) => setLayoutWidth(event.nativeEvent.layout.width)}>
      <WorkspaceTabsContext value={context}>
        <FabScrollContext value={onScroll}>
          <FabTopContext value={fabTop}>{props.children}</FabTopContext>
        </FabScrollContext>
      </WorkspaceTabsContext>
      {showFab ? (
        <AndroidCreateMenu
          fab={{ right: fabPosition.right, bottom: fabPosition.bottom, size }}
          onNewChat={props.onStartNewTask}
        >
          {(openMenu, menuOpen) => (
            <ScrollComposeButton
              key={`${appearance.baseFontSize}:${fontScale}:${layoutWidth}`}
              size={size}
              expanded={floatingTabsEnabled && !aboveCapsule ? false : expanded}
              label={gt("New", { $context: "button that offers a new chat, bot or task" })}
              onPress={openMenu}
              className="absolute"
              style={[fabPosition, menuOpen ? { opacity: 0 } : null]}
            />
          )}
        </AndroidCreateMenu>
      ) : null}
    </View>
  );
}
