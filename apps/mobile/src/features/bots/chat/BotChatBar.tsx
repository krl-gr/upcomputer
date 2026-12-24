import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Haptics from "expo-haptics";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  KeyboardController,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import Animated, {
  FadeIn,
  FadeOut,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { useComposerBottomInset } from "../../../components/ComposerSurface";
import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon, type UpIconName } from "../../../components/up-icons/UpIcon";
import { useHardwareBack } from "../../../lib/backHandler";
import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useScreenReaderEnabled } from "../../../lib/screenReader";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { LimitsTabMeter, useLimitsMeterSummary } from "../../usage/LimitsMeter";
import { useWorkspaceBackNavigation } from "../../layout/workspace/useAndroidWorkspaceNavigation";
import { goBackInBotChatPanel } from "./botChatBack";
import {
  BOT_CHAT_BAR_DROP,
  BOT_CHAT_BAR_HEIGHT,
  BOT_CHAT_CONTROL_HEIGHT,
  setBotChatMenu,
  setBotChatPanelOpen,
  useBotChatChrome,
  useBotChatMenu,
  useBotChatPanelOpen,
  useBotChatTabActions,
  useBotChatTabs,
  type BotChatMenu,
  type BotChatTabs,
} from "./botChatChrome";
import { BotChatTaskDragLayer } from "./BotChatTaskDragLayer";
import {
  endTaskDrag,
  liftTask,
  taskDragPoint,
  useIsTaskLifted,
  type DraggedTask,
} from "./botChatTaskDrag";
import type { BotChatMenuRow } from "./botChatPanelContext";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";
import { ChromeCapsule } from "./ChromeCapsule";
import { BOT_CHAT_GAP } from "./floatingControlLayout";

const CHAT_TAB = "chat";
const ADD_TAB = "add";

/**
 * A bot chat's tabs on the phone, in one row under the composer: chat, the panel's tabs, "+".
 * A long press opens a tab's menu above the composer; moving on from it drags the tab instead,
 * and a task's tab goes on up to the composer, which quotes the task.
 * Fixed to the bottom edge, so the keyboard covers it while the composer rides above.
 */
export function BotChatBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The composer's height above the screen's bottom edge, keyboard closed. */
  readonly composerHeight: SharedValue<number>;
  /** The part of it that the cards above the composer take, such as an approval. */
  readonly cardsHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
  /** Quotes a dropped task in the message; absent while the composer takes no quotes. */
  readonly onQuoteTask: ((citation: AssistantCitation) => void) | undefined;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  if (chrome === null) return null;
  return (
    <>
      <Bar threadKey={chrome.threadKey} composerHeight={props.composerHeight} />
      <BotChatTaskDragLayer
        threadKey={chrome.threadKey}
        onQuote={props.onQuoteTask}
        composerHeight={props.composerHeight}
        cardsHeight={props.cardsHeight}
        keyboardOffset={props.keyboardOffset}
      />
    </>
  );
}

function Bar(props: { readonly threadKey: string; readonly composerHeight: SharedValue<number> }) {
  const { threadKey } = props;
  const gt = useGT();
  const bottomInset = useComposerBottomInset();
  const goBack = useWorkspaceBackNavigation();
  const panelOpen = useBotChatPanelOpen(threadKey);
  const model = useBotChatTabs(threadKey);
  const menu = useBotChatMenu(threadKey);
  const screenReader = useScreenReaderEnabled();
  const closeMenu = () => setBotChatMenu(threadKey, null);
  // With no Back button in the top bar, UIKit turns its own swipe back off. This one keeps the
  // swipe's meaning: from a panel tab it goes where the person came from, and from the chat to the
  // list. An open menu or keyboard closes first.
  const swipeBack = useEffectEvent(() => {
    if (menu !== null) closeMenu();
    else if (panelOpen) goBackInBotChatPanel(threadKey);
    else if (KeyboardController.isVisible()) void KeyboardController.dismiss();
    else goBack();
  });
  const [edgeSwipe] = useState(() =>
    Gesture.Pan()
      .activeOffsetX(12)
      .failOffsetY([-16, 16])
      .onEnd((event) => {
        if (event.translationX > 48 || event.velocityX > 600) runOnJS(swipeBack)();
      }),
  );
  useHardwareBack(menu !== null, () => {
    closeMenu();
    return true;
  });
  const { progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  // The composer stays tappable under an open menu; its keyboard would ride it up over the menu.
  useAnimatedReaction(
    () => keyboardProgress.value > 0,
    (shown, wasShown) => {
      if (shown && wasShown === false) runOnJS(setBotChatMenu)(threadKey, null);
    },
  );
  // Hide under the translucent iOS keyboard so the icons do not show through its bottom row.
  const rowVisibilityStyle = useAnimatedStyle(() => ({
    opacity: interpolate(keyboardProgress.value, [0, 0.35], [1, 0], "clamp"),
  }));
  const [dragged, setDragged] = useState<string | null>(null);
  const selected = panelOpen && model?.active ? model.active : CHAT_TAB;
  // The tab whose menu is open takes the pill while it is, as "+" does for its own, and so does
  // a tab being dragged.
  const pill = dragged ?? (menu === null ? selected : menu.kind === "add" ? ADD_TAB : menu.id);
  return (
    <>
      {/* Android's own back gesture and button do the same. */}
      {Platform.OS === "ios" ? (
        <GestureDetector gesture={edgeSwipe}>
          <View className="absolute top-0 bottom-0 left-0" style={{ width: EDGE_SWIPE_WIDTH }} />
        </GestureDetector>
      ) : null}
      {menu && model ? (
        <TabMenu
          threadKey={threadKey}
          menu={menu}
          model={model}
          composerHeight={props.composerHeight}
          onClose={closeMenu}
        />
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        className="absolute right-0 left-0"
        style={[
          { bottom: Math.max(bottomInset - BOT_CHAT_BAR_DROP, 8), height: BOT_CHAT_BAR_HEIGHT },
          rowVisibilityStyle,
        ]}
      >
        <TabRow
          selected={selected}
          onDragStart={(id) => {
            closeMenu();
            setDragged(id);
          }}
          onDrop={(id, index) => {
            setDragged(null);
            if (index !== null) model?.onMove(id, index);
          }}
          onLift={(task, x, y) => {
            // The tab is back in its place, so the pill is again the tab's on screen.
            setDragged(null);
            liftTask(threadKey, task, x, y);
          }}
          tabs={[
            {
              id: CHAT_TAB,
              node: (
                <TabButton
                  icon="message"
                  label={gt`Chat`}
                  pill={pill === CHAT_TAB}
                  selected={selected === CHAT_TAB}
                  onPress={() => {
                    closeMenu();
                    setBotChatPanelOpen(threadKey, false);
                  }}
                />
              ),
            },
            ...(model?.tabs ?? []).map((tab) => ({
              id: tab.id,
              node: (
                <TabButton
                  icon={tab.icon}
                  label={tab.title}
                  title={tab.titled ? tab.title : undefined}
                  meter={tab.meter}
                  pill={pill === tab.id}
                  selected={selected === tab.id}
                />
              ),
              drag: {
                label: tab.title,
                // Drifting up in a screen reader's double-tap and hold must leave the menu open.
                task: screenReader ? undefined : tab.task,
                meter: tab.meter,
                selected: selected === tab.id,
                onPress: () => {
                  closeMenu();
                  model?.onSelect(tab.id);
                },
                onHold: () => setBotChatMenu(threadKey, { kind: "tab", id: tab.id }),
              },
            })),
            {
              id: ADD_TAB,
              node: (
                <TabButton
                  icon="plus"
                  label={gt`Add a view`}
                  pill={pill === ADD_TAB}
                  selected={false}
                  onPress={() =>
                    setBotChatMenu(threadKey, menu?.kind === "add" ? null : { kind: "add" })
                  }
                />
              ),
            },
          ]}
        />
      </Animated.View>
    </>
  );
}

const EDGE_SWIPE_WIDTH = 16;
/** The row's ends, as the composer's sides. */
const ROW_EDGE = 16;
const ICON_TAB_WIDTH = 64;
const TASK_TAB_MAX_WIDTH = 200;
const TAB_ICON = 26;
/** A meter tab's sides: its bars sit as far from the capsule's ends as a task tab's icon. */
const METER_TAB_EDGE = 18;

interface TabFrame {
  readonly x: number;
  readonly width: number;
}

/** A panel's tab: a long press opens its menu, and moving on from there drags it. */
interface DragTab {
  readonly label: string;
  /** The Limits tab, whose meter a screen reader hears as each subscription's shares. */
  readonly meter?: "limits" | undefined;
  readonly selected: boolean;
  /** A task's own tab, which can also be dragged up to the composer. */
  readonly task?: DraggedTask | undefined;
  readonly onPress: () => void;
  readonly onHold: () => void;
}

interface Drag {
  readonly id: string;
  /** The finger's travel, and the row's scroll when the tab was picked up and now. */
  readonly dx: number;
  readonly from: number;
  readonly scroll: number;
  /** Where the tab would land among the panel's tabs, and its width the others make room by. */
  readonly target: number;
  readonly width: number;
  /** -1 or 1 while the tab is held at that end of a row that scrolls further. */
  readonly edge: number;
}

/**
 * The row's scroller: centered while the tabs fit, then from the left edge, scrolling sideways
 * with a soft fade at each edge it continues past. Keeps the tab on screen scrolled into view.
 */
function TabRow(props: {
  readonly selected: string;
  readonly tabs: ReadonlyArray<{
    readonly id: string;
    readonly node: ReactNode;
    readonly drag?: DragTab;
  }>;
  readonly onDragStart: (id: string) => void;
  /** Ends a drag, with the tab's new place among the panel's tabs, or null when cancelled. */
  readonly onDrop: (id: string, index: number | null) => void;
  /** A task's tab left the row upward: the task goes on to the composer, the tab stays. */
  readonly onLift: (task: DraggedTask, x: number, y: number) => void;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const frames = useRef(new Map<string, TabFrame>());
  const [view, setView] = useState({ offset: 0, width: 0, content: 0 });
  // The same, for scrolling from layout and effects without waiting for a render.
  const latest = useRef({ offset: 0, width: 0, content: 0 });
  // Where the tabs start in the scroll view: its edge while they overflow, as they then do.
  const tabsX = useRef(ROW_EDGE);
  const [drag, setDrag] = useState<Drag | null>(null);
  const reveal = (tab: TabFrame | undefined) => {
    if (!tab) return;
    const frame = { x: tab.x + tabsX.current, width: tab.width };
    const { offset, width } = latest.current;
    if (frame.x < offset) scroll.current?.scrollTo({ x: Math.max(0, frame.x - ROW_EDGE) });
    else if (frame.x + frame.width > offset + width)
      scroll.current?.scrollTo({ x: frame.x + frame.width - width + ROW_EDGE });
  };
  const { selected } = props;
  const revealTab = useEffectEvent((id: string) => reveal(frames.current.get(id)));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the row, a native scroll view, to the tab that came on screen
  useEffect(() => {
    revealTab(selected);
  }, [selected]);

  const movable = props.tabs.flatMap((tab) => (tab.drag ? [tab.id] : []));
  // Where the dragged tab lands, and whether it is held at an end of the row that scrolls on.
  const aim = (id: string, dx: number, from: number, scrolled: number): Drag | null => {
    const frame = frames.current.get(id);
    if (!frame) return null;
    const moved = dx + scrolled - from;
    const center = frame.x + frame.width / 2 + moved;
    const target = movable.filter((other) => {
      const at = frames.current.get(other);
      return other !== id && at !== undefined && at.x + at.width / 2 < center;
    }).length;
    const { width, content } = latest.current;
    const left = frame.x + tabsX.current + moved - scrolled;
    const edge =
      left < AUTO_SCROLL_EDGE && scrolled > 0
        ? -1
        : left + frame.width > width - AUTO_SCROLL_EDGE && scrolled < content - width
          ? 1
          : 0;
    return { id, dx, from, scroll: scrolled, target, width: frame.width, edge };
  };
  const autoScroll = useEffectEvent(() => {
    if (!drag || drag.edge === 0) return;
    const { width, content } = latest.current;
    const next = Math.max(0, Math.min(content - width, drag.scroll + drag.edge * AUTO_SCROLL_STEP));
    latest.current.offset = next;
    scroll.current?.scrollTo({ x: next, animated: false });
    setDrag(aim(drag.id, drag.dx, drag.from, next));
  });
  const edge = drag?.edge ?? 0;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the row, a native scroll view, while a dragged tab is held at its end
  useEffect(() => {
    if (edge === 0) return;
    const timer = setInterval(autoScroll, 16);
    return () => clearInterval(timer);
  }, [edge]);

  const dragIndex = drag ? movable.indexOf(drag.id) : -1;
  const shiftOf = (id: string) => {
    if (!drag || id === drag.id) return 0;
    const index = movable.indexOf(id);
    if (index === -1) return 0;
    if (dragIndex < index && index <= drag.target) return -drag.width;
    if (drag.target <= index && index < dragIndex) return drag.width;
    return 0;
  };
  const fadeStart = view.offset > 1;
  const fadeEnd = view.offset + view.width < view.content - 1;
  return (
    <View className="flex-1">
      <ScrollView
        ref={scroll}
        horizontal
        scrollEnabled={drag === null}
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityRole="tablist"
        // The pill's shadow on Android reaches past the row's edges.
        style={Platform.OS === "android" ? UNCLIPPED : undefined}
        contentContainerStyle={ROW_CONTENT}
        scrollEventThrottle={64}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          latest.current.width = width;
          setView((current) => ({ ...current, width }));
        }}
        onContentSizeChange={(content) => {
          latest.current.content = content;
          setView((current) => ({ ...current, content }));
          // A tab just added to a full row is laid out before the row can scroll that far.
          reveal(frames.current.get(selected));
        }}
        onScroll={(event) => {
          const offset = event.nativeEvent.contentOffset.x;
          latest.current.offset = offset;
          setView((current) =>
            Math.abs(current.offset - offset) < 1 ? current : { ...current, offset },
          );
        }}
      >
        {/* Centered by its auto margins, which take no room once the tabs overflow: centering
            the content instead pushes an overflowing row's ends out of the scroll range. */}
        <View
          style={ROW_TABS}
          onLayout={(event) => {
            tabsX.current = event.nativeEvent.layout.x;
          }}
        >
          {props.tabs.map((tab) => {
            const onLayout = (event: LayoutChangeEvent) => {
              const frame = event.nativeEvent.layout;
              frames.current.set(tab.id, frame);
              if (tab.id === selected) reveal(frame);
            };
            const { drag: dragTab } = tab;
            if (!dragTab)
              return (
                <View key={tab.id} onLayout={onLayout}>
                  {tab.node}
                </View>
              );
            const lifted = drag?.id === tab.id;
            return (
              <DraggableTab
                key={tab.id}
                tab={dragTab}
                lifted={lifted}
                shift={drag && lifted ? drag.dx + drag.scroll - drag.from : shiftOf(tab.id)}
                dragging={drag !== null}
                onLayout={onLayout}
                onDragStart={() => {
                  const offset = latest.current.offset;
                  setDrag(aim(tab.id, 0, offset, offset));
                  props.onDragStart(tab.id);
                }}
                onDragMove={(dx) =>
                  setDrag((current) =>
                    current ? aim(tab.id, dx, current.from, current.scroll) : current,
                  )
                }
                onLift={(task, x, y) => {
                  // Held at its own place, the others slide back into theirs.
                  setDrag((current) =>
                    current ? aim(tab.id, 0, current.scroll, current.scroll) : current,
                  );
                  props.onLift(task, x, y);
                }}
                onDragEnd={(cancelled) => {
                  const target = drag?.target ?? null;
                  setDrag(null);
                  props.onDrop(tab.id, cancelled ? null : target);
                }}
              >
                {tab.node}
              </DraggableTab>
            );
          })}
        </View>
      </ScrollView>
      {fadeStart ? <EdgeFade side="start" /> : null}
      {fadeEnd ? <EdgeFade side="end" /> : null}
    </View>
  );
}

/** How near an end of the row a dragged tab scrolls it, and how far each frame. */
const AUTO_SCROLL_EDGE = 32;
const AUTO_SCROLL_STEP = 6;
/** How far the finger moves after the long press before it drags rather than opens the menu. */
const DRAG_SLOP = 10;
/** How far up the finger goes before a task's tab leaves the row for the composer. */
const LEAVE_ROW = 28;

/**
 * A panel tab's touch: a tap selects it; a long press opens its menu, and moving on from there
 * picks it up, the menu closing, to follow the finger along the row until it is let go.
 */
function DraggableTab(props: {
  readonly tab: DragTab;
  readonly lifted: boolean;
  /** How far it sits from its place: the finger's travel while lifted, else room made. */
  readonly shift: number;
  readonly dragging: boolean;
  readonly onLayout: (event: LayoutChangeEvent) => void;
  readonly onDragStart: () => void;
  readonly onDragMove: (dx: number) => void;
  readonly onLift: (task: DraggedTask, x: number, y: number) => void;
  readonly onDragEnd: (cancelled: boolean) => void;
  readonly children: ReactNode;
}) {
  const { tab, lifted, shift, dragging } = props;
  const quoting = useIsTaskLifted(tab.task?.taskId ?? "");
  const meterSummary = useLimitsMeterSummary(tab.meter === "limits");
  const [pressed, setPressed] = useState(false);
  const moving = useRef(false);
  // Out of the row, on its way to the composer.
  const out = useRef(false);
  const onTap = useEffectEvent(() => tab.onPress());
  const onHold = useEffectEvent(() => {
    moving.current = false;
    out.current = false;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    tab.onHold();
  });
  const onMove = useEffectEvent((dx: number, dy: number, x: number, y: number) => {
    const { task } = tab;
    if (!moving.current) {
      if (Math.abs(dx) < DRAG_SLOP && !(task && dy < -DRAG_SLOP)) return;
      moving.current = true;
      props.onDragStart();
    }
    if (out.current) {
      if (dy < -LEAVE_ROW + DRAG_SLOP) {
        taskDragPoint.x.set(x);
        taskDragPoint.y.set(y);
        return;
      }
      out.current = false;
      endTaskDrag(null);
      props.onDragStart();
    } else if (task && dy < -LEAVE_ROW) {
      out.current = true;
      props.onLift(task, x, y);
      return;
    }
    props.onDragMove(dx);
  });
  const onEnd = useEffectEvent((cancelled: boolean, y: number) => {
    setPressed(false);
    if (!moving.current) return;
    moving.current = false;
    if (out.current) {
      out.current = false;
      endTaskDrag(cancelled ? null : y);
      props.onDragEnd(true);
      return;
    }
    if (!cancelled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    props.onDragEnd(cancelled);
  });
  const onPressed = useEffectEvent((down: boolean) => setPressed(down));
  // The worklets plugin copies the values these callbacks close over when the gesture is built,
  // so they reach the tab's current props through effect events.
  const [gesture] = useState(() =>
    Gesture.Exclusive(
      Gesture.Pan()
        .activateAfterLongPress(LONG_PRESS)
        .shouldCancelWhenOutside(false)
        .runOnJS(true)
        .onBegin(() => onPressed(true))
        .onStart(() => onHold())
        .onUpdate((event) =>
          onMove(event.translationX, event.translationY, event.absoluteX, event.absoluteY),
        )
        .onFinalize((event, success) => onEnd(!success, event.absoluteY)),
      Gesture.Tap()
        .runOnJS(true)
        .onEnd(() => onTap()),
    ),
  );
  // Room made for the dragged tab slides; the lifted one follows the finger, and once it is let
  // go everything takes its new place at once.
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: dragging && !lifted ? withTiming(shift, { duration: 150 }) : shift }],
  }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        collapsable={false}
        onLayout={props.onLayout}
        accessible
        accessibilityRole="tab"
        accessibilityLabel={tab.label}
        accessibilityValue={meterSummary === undefined ? undefined : { text: meterSummary }}
        accessibilityState={{ selected: tab.selected }}
        accessibilityActions={TAB_ACTIONS}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "activate") tab.onPress();
          else if (nativeEvent.actionName === "longpress") tab.onHold();
        }}
        // Half the gap to the composer above, so no two targets overlap.
        hitSlop={TAB_HIT_SLOP}
        style={[
          style,
          { zIndex: lifted ? 1 : 0, opacity: quoting ? 0.4 : pressed && !lifted ? 0.6 : 1 },
        ]}
      >
        {props.children}
      </Animated.View>
    </GestureDetector>
  );
}

const LONG_PRESS = 350;
const TAB_HIT_SLOP = { top: 4, bottom: 8 } as const;
const TAB_ACTIONS = [{ name: "activate" }, { name: "longpress" }] as const;

const UNCLIPPED = { overflow: "visible" } as const;
// In points, not spacing classes: Metro's rem polyfill (14) makes a spacing step 3.5, not 4.
const ROW_CONTENT = {
  flexGrow: 1,
  alignItems: "center",
  paddingHorizontal: ROW_EDGE,
} as const;
const ROW_TABS = { flexDirection: "row", alignItems: "center", marginHorizontal: "auto" } as const;

/** The screen's colour over the row's cut edge, clear inward. */
function EdgeFade(props: { readonly side: "start" | "end" }) {
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const toward = props.side === "start" ? "to right" : "to left";
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 bottom-0"
      style={[
        props.side === "start" ? { left: 0 } : { right: 0 },
        {
          width: EDGE_FADE,
          experimental_backgroundImage: `linear-gradient(${toward}, ${themeColorWithAlpha(screen, 1)} 0%, ${themeColorWithAlpha(screen, 0.85)} 30%, ${themeColorWithAlpha(screen, 0)} 100%)`,
        },
      ]}
    />
  );
}

const EDGE_FADE = 40;

// The tab on screen sits in a capsule like the controls at the top: glass on iOS, their raised
// surface on Android.
const PILL_SHAPE = {
  height: BOT_CHAT_CONTROL_HEIGHT,
  borderRadius: BOT_CHAT_CONTROL_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
} as const;

function TabButton(props: {
  readonly icon: UpIconName;
  readonly label: string;
  /** A task's own tab shows its title beside the icon. */
  readonly title?: string | undefined;
  /** A live meter in place of the icon, as wide as it needs: the Limits tab's subscriptions. */
  readonly meter?: "limits" | undefined;
  readonly pill: boolean;
  readonly selected: boolean;
  /** Left out when a draggable wrapper takes the touches. */
  readonly onPress?: () => void;
}) {
  const raised = useBotChatRaisedStyle();
  const { title, pill, meter } = props;
  const shape = title
    ? { ...PILL_SHAPE, maxWidth: TASK_TAB_MAX_WIDTH, gap: 8, paddingHorizontal: 16 }
    : meter
      ? { ...PILL_SHAPE, minWidth: ICON_TAB_WIDTH, paddingHorizontal: METER_TAB_EDGE }
      : { ...PILL_SHAPE, width: ICON_TAB_WIDTH };
  const iconTint = pill ? "accent-icon" : "accent-icon-muted";
  const content = (
    <>
      {meter ? (
        <LimitsTabMeter iconSize={TAB_ICON} iconTintClassName={iconTint} />
      ) : (
        <UpIcon name={props.icon} size={title ? 22 : TAB_ICON} tintColorClassName={iconTint} />
      )}
      {title ? (
        <Text
          numberOfLines={1}
          className={
            pill
              ? "shrink text-[17px] font-t3-medium text-foreground"
              : "shrink text-[17px] text-foreground-muted"
          }
        >
          {title}
        </Text>
      ) : null}
    </>
  );
  const look =
    pill && Platform.OS === "ios" ? (
      <ChromeCapsule style={shape} fallbackClassName="bg-subtle">
        {content}
      </ChromeCapsule>
    ) : (
      <View style={shape}>
        {/* The surface stays mounted and only shows or hides: Android drops the corner radius
              of a background that changes after mount, and a fresh view under a long press loses
              the touch's end, so the next tap only finishes it. */}
        <View
          pointerEvents="none"
          className="absolute top-0 right-0 bottom-0 left-0"
          style={[raised, { borderRadius: shape.borderRadius, opacity: pill ? 1 : 0 }]}
        />
        {content}
      </View>
    );
  if (!props.onPress) return look;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      hitSlop={TAB_HIT_SLOP}
      className="active:opacity-60"
    >
      {look}
    </Pressable>
  );
}

/**
 * The menu above the composer: "+"'s views to add, or a tab's own rows and then Close. The chat
 * above dims; a tap there closes the menu.
 */
function TabMenu(props: {
  readonly threadKey: string;
  readonly menu: BotChatMenu;
  readonly model: BotChatTabs;
  readonly composerHeight: SharedValue<number>;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { menu, model, composerHeight, onClose } = props;
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const raised = useBotChatRaisedStyle();
  const surface = useBotChatSurface();
  const tabId = menu.kind === "tab" ? menu.id : null;
  const own = useBotChatTabActions(props.threadKey, tabId);
  const dimStyle = useAnimatedStyle(() => ({ bottom: composerHeight.value }));
  // Over the composer's own 6pt top padding: the bot chat's one gap above the composer.
  const cardStyle = useAnimatedStyle(() => ({
    bottom: composerHeight.value - 6 + BOT_CHAT_GAP,
  }));
  if (tabId !== null && !model.tabs.some((tab) => tab.id === tabId)) return null;
  const rows: ReadonlyArray<BotChatMenuRow> =
    tabId === null
      ? model.addRows.map((row) => ({ ...row, onPress: () => model.onAdd(row.id) }))
      : (own ?? []);
  const close: BotChatMenuRow | null =
    tabId === null
      ? null
      : { id: "close", title: gt`Close`, icon: "close", onPress: () => model.onClose(tabId) };
  const fades = Platform.OS === "ios";
  return (
    <>
      <Animated.View
        entering={fades ? FadeIn.duration(120) : undefined}
        exiting={fades ? FadeOut.duration(100) : undefined}
        className="absolute top-0 right-0 left-0"
        style={[dimStyle, { backgroundColor: themeColorWithAlpha(screen, 0.6) }]}
      >
        <Pressable accessible={false} className="flex-1" onPress={onClose} />
      </Animated.View>
      <Animated.View
        entering={fades ? FadeIn.duration(140) : undefined}
        exiting={fades ? FadeOut.duration(100) : undefined}
        className="absolute"
        style={[{ left: MENU_SIDE, right: MENU_SIDE }, cardStyle]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <View style={[raised, MENU_SHAPE]}>
          {rows.map((row) => (
            <MenuRow key={row.id} row={row} onClose={onClose} />
          ))}
          {close ? (
            <>
              {rows.length > 0 ? (
                <View style={{ height: 1, backgroundColor: surface.edge }} />
              ) : null}
              <MenuRow row={close} onClose={onClose} />
            </>
          ) : null}
        </View>
      </Animated.View>
    </>
  );
}

const MENU_SIDE = 40;
const MENU_SHAPE = { borderRadius: 26, paddingVertical: 6, overflow: "hidden" } as const;

function MenuRow(props: { readonly row: BotChatMenuRow; readonly onClose: () => void }) {
  const { row, onClose } = props;
  const content = (
    <View
      className="flex-row items-center"
      style={{ minHeight: 48, gap: 16, paddingHorizontal: 22, opacity: row.disabled ? 0.4 : 1 }}
    >
      <UpIcon name={row.icon} size={22} tintColorClassName="accent-icon" />
      <View className="min-w-0 flex-1 py-2">
        <Text numberOfLines={1} className="text-[17px] text-foreground">
          {row.title}
        </Text>
        {row.hint ? (
          <Text numberOfLines={2} className="text-sm text-foreground-muted">
            {row.hint}
          </Text>
        ) : null}
      </View>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="menuitem"
      accessibilityLabel={row.title}
      accessibilityState={{ disabled: row.disabled === true }}
      disabled={row.disabled}
      onPress={() => {
        onClose();
        row.onPress?.();
      }}
      className="active:opacity-60"
    >
      {content}
    </Pressable>
  );
}
