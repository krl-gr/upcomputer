import type { MenuAction } from "@react-native-menu/menu";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Menu } from "../../components/ui/Menu";
import { UpIcon, type UpIconName } from "../../components/up-icons/UpIcon";
import { ChromeCapsule } from "../bots/chat/ChromeCapsule";

export interface SidePanelStripTab {
  readonly id: string;
  readonly title: string;
  readonly icon: UpIconName;
}

interface TabFrame {
  readonly x: number;
  readonly width: number;
}

// Android's floating controls share the roomier scale of its bot chat's composer.
const ANDROID = Platform.OS === "android";
const TAB_HEIGHT = ANDROID ? 48 : 40;
// Also the space between tabs.
const STRIP_GAP = ANDROID ? 8 : 6;
// The strip's ends.
const STRIP_PADDING = 16;
// In points, not spacing classes: Metro's rem polyfill (14) makes a spacing step 3.5, not 4.
const STRIP_CONTENT = {
  alignItems: "center",
  gap: STRIP_GAP,
  paddingHorizontal: STRIP_PADDING,
  paddingVertical: STRIP_GAP,
} as const;
// A tab's title: its icon's lead, the gap after it, and its end without or with the close button.
const TAB_LEAD = ANDROID ? 16 : 12;
const TAB_ICON_GAP = ANDROID ? 8 : 6;
const TAB_END = ANDROID ? 16 : 14;
const CLOSE_LEAD = ANDROID ? 8 : 6;
const CLOSE_END = ANDROID ? 16 : 12;
const TAB_MAX_WIDTH = ANDROID ? 240 : 220;
// Narrower than this, a title says too little.
const TAB_MIN_WIDTH = 132;
const TAB_ICON = ANDROID ? 20 : 17;
/** The strip's own height, without the safe area a caller pads above it. */
export const SIDE_PANEL_TAB_STRIP_HEIGHT = TAB_HEIGHT + STRIP_GAP * 2;
const TAB_SHAPE = {
  height: TAB_HEIGHT,
  borderRadius: TAB_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
} as const;

const STRIP_UNCLIPPED = { overflow: "visible" } as const;

const ADD_SHAPE = {
  width: TAB_HEIGHT,
  height: TAB_HEIGHT,
  borderRadius: TAB_HEIGHT / 2,
  alignItems: "center",
  justifyContent: "center",
} as const;

/**
 * The side panel's tabs, as the desktop's strip: one per open view and per opened task, the one
 * on screen raised and closable, and "+" at the end to add a view. Scrolls sideways when the
 * tabs outgrow the screen.
 */
export function SidePanelTabStrip(props: {
  readonly tabs: ReadonlyArray<SidePanelStripTab>;
  readonly activeId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onClose: (id: string) => void;
  /** The views "+" offers, and what picking one does. */
  readonly addActions: MenuAction[];
  readonly onAdd: (actionId: string) => void;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const gt = useGT();
  const scroll = useRef<ScrollViewInstance>(null);
  const viewport = useRef(0);
  const [viewportWidth, setViewportWidth] = useState(0);
  // Tabs shrink to share the strip's width, so a few fit whole with "+" after them. When even
  // shrunk they would not fit, they keep their width and the strip scrolls.
  const count = props.tabs.length;
  const fit =
    viewportWidth > 0 && count > 0
      ? Math.floor((viewportWidth - STRIP_PADDING * 2 - TAB_HEIGHT - STRIP_GAP * count) / count)
      : TAB_MAX_WIDTH;
  const tabMaxWidth = fit >= TAB_MIN_WIDTH ? Math.min(TAB_MAX_WIDTH, fit) : TAB_MAX_WIDTH;
  const lastId = props.tabs.at(-1)?.id ?? null;
  const offset = useRef(0);
  const frames = useRef(new Map<string, TabFrame>());
  // The tab on screen is scrolled into view, such as a task's tab opened past the edge.
  const reveal = (frame: TabFrame | undefined, id: string | null) => {
    if (!frame) return;
    // The last tab brings "+" after it into view too.
    if (id !== null && id === lastId) scroll.current?.scrollToEnd({ animated: true });
    else if (frame.x < offset.current)
      scroll.current?.scrollTo({ x: Math.max(0, frame.x - 16), animated: true });
    else if (frame.x + frame.width > offset.current + viewport.current)
      scroll.current?.scrollTo({
        x: frame.x + frame.width - viewport.current + 16,
        animated: true,
      });
  };
  const { activeId } = props;
  const revealActive = useEffectEvent(() =>
    reveal(activeId ? frames.current.get(activeId) : undefined, activeId),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the strip, a native scroll view, to the tab that became the one on screen
  useEffect(() => {
    if (activeId !== null) revealActive();
  }, [activeId]);
  return (
    <View style={props.style}>
      <ScrollView
        ref={scroll}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityRole="tablist"
        // Android's scroll view would cut the raised tabs' shadows off at its own edges.
        style={ANDROID ? STRIP_UNCLIPPED : undefined}
        contentContainerStyle={STRIP_CONTENT}
        scrollEventThrottle={64}
        onLayout={(event) => {
          viewport.current = event.nativeEvent.layout.width;
          setViewportWidth(event.nativeEvent.layout.width);
        }}
        onScroll={(event) => {
          offset.current = event.nativeEvent.contentOffset.x;
        }}
      >
        {props.tabs.map((tab) => (
          <StripTab
            key={tab.id}
            tab={tab}
            active={tab.id === props.activeId}
            maxWidth={tabMaxWidth}
            onSelect={() => props.onSelect(tab.id)}
            onClose={() => props.onClose(tab.id)}
            onFrame={(frame) => {
              frames.current.set(tab.id, frame);
              if (tab.id === activeId) reveal(frame, tab.id);
            }}
          />
        ))}
        <Menu
          accessible
          accessibilityRole="button"
          accessibilityLabel={gt`Add a view`}
          actions={props.addActions}
          onPressAction={({ nativeEvent }) => props.onAdd(nativeEvent.event)}
        >
          <ChromeCapsule style={ADD_SHAPE} fallbackClassName="bg-subtle">
            <UpIcon name="plus" size={ANDROID ? 22 : 20} tintColorClassName="accent-icon" />
          </ChromeCapsule>
        </Menu>
      </ScrollView>
    </View>
  );
}

function StripTab(props: {
  readonly tab: SidePanelStripTab;
  readonly active: boolean;
  readonly maxWidth: number;
  readonly onSelect: () => void;
  readonly onClose: () => void;
  readonly onFrame: (frame: TabFrame) => void;
}) {
  const gt = useGT();
  const { tab, active, maxWidth } = props;
  const content = (
    <>
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={tab.title}
        accessibilityState={{ selected: active }}
        onPress={props.onSelect}
        className="h-full shrink flex-row items-center active:opacity-70"
        style={{
          gap: TAB_ICON_GAP,
          paddingLeft: TAB_LEAD,
          paddingRight: active ? 0 : TAB_END,
        }}
      >
        <UpIcon
          name={tab.icon}
          size={TAB_ICON}
          tintColorClassName={active ? "accent-icon" : "accent-icon-muted"}
        />
        <Text
          numberOfLines={1}
          className={
            active
              ? "shrink text-base font-t3-medium text-foreground"
              : "shrink text-base text-foreground-muted"
          }
        >
          {tab.title}
        </Text>
      </Pressable>
      {active ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Close ${{ title: tab.title }}`}
          onPress={props.onClose}
          hitSlop={{ top: 10, bottom: 10, right: 8 }}
          className="h-full items-center justify-center active:opacity-60"
          style={{ paddingLeft: CLOSE_LEAD, paddingRight: CLOSE_END }}
        >
          <UpIcon name="close" size={ANDROID ? 17 : 15} tintColorClassName="accent-icon-muted" />
        </Pressable>
      ) : null}
    </>
  );
  return (
    <View onLayout={(event) => props.onFrame(event.nativeEvent.layout)}>
      {active ? (
        <ChromeCapsule style={[TAB_SHAPE, { maxWidth }]} fallbackClassName="bg-subtle-strong">
          {content}
        </ChromeCapsule>
      ) : (
        <View style={[TAB_SHAPE, { maxWidth }]}>{content}</View>
      )}
    </View>
  );
}
