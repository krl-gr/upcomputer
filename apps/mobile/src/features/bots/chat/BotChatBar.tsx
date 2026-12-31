import { ARTIFACT_TAB_FAMILY } from "@t3tools/tasks-client/artifacts/artifactKeys";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useNavigation } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { useGT } from "gt-react-native";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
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
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useComposerBottomInset } from "../../../components/ComposerSurface";
import { AppText as Text } from "../../../components/ui/AppText";
import { UpIcon, type UpIconName } from "../../../components/up-icons/UpIcon";
import { useHardwareBack } from "../../../lib/backHandler";
import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useScreenReaderEnabled } from "../../../lib/screenReader";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { LimitsTabMeter, useLimitsMeterSummary } from "../../usage/LimitsMeter";
import { useWorkspaceBackNavigation } from "../../layout/workspace/useAndroidWorkspaceNavigation";
import { SplitPanelChatSource } from "../../side-panel/SplitPanelChatSource";
import { goBackInBotChatPanel, useLeaveBotChat } from "./botChatBack";
import {
  BOT_CHAT_BAR_DROP,
  BOT_CHAT_BAR_HEIGHT,
  BOT_CHAT_CONTROL_HEIGHT,
  botChatKey,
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
import { BotChatLiftedTab } from "./BotChatLiftedTab";
import { BotChatPullBackMark, useBotChatPullBack } from "./BotChatPullBack";
import { ICON_TAB_WIDTH, LAST_GAP, revealTab, ROW_EDGE } from "./botChatTabDrag";
import { BotChatTaskDragLayer } from "./BotChatTaskDragLayer";
import { setTaskTabOver, useIsItemLifted } from "./botChatTaskDrag";
import { draggedItemId, type DraggedItem } from "./draggedItem";
import type { BotChatMenuRow } from "./botChatPanelContext";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";
import { ChromeCapsule } from "./ChromeCapsule";
import { BOT_CHAT_GAP } from "./floatingControlLayout";
import { DragOverlay } from "./DragOverlay";
import { SMOKE_MS } from "./SmokePuff";
import {
  useBotChatTabDrag,
  type BotChatComposerPlace,
  type BotChatTabDrag,
} from "./useBotChatTabDrag";

const CHAT_TAB = "chat";
const ADD_TAB = "add";

/**
 * A bot chat's tabs on the phone, in one row under the composer, which the keyboard covers. A
 * long press opens a tab's menu; moving on from it drags the tab instead: along the row to another
 * place, onto the composer, which takes a task's or an artifact's tab, or above it, where letting go closes the tab.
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
  /** Adds a dropped task or artifact to the message; absent while the composer takes no quotes. */
  readonly onAddItem: ((item: DraggedItem) => void) | undefined;
  /** Takes the cursor out of the composer; the same function on every render. */
  readonly leaveComposer: () => void;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  const { composerHeight, cardsHeight, keyboardOffset } = props;
  const composer = { composerHeight, cardsHeight, keyboardOffset };
  const bottomInset = useComposerBottomInset();
  if (chrome === null)
    return (
      <SplitPanelChatSource
        threadKey={botChatKey(props.environmentId, props.threadId)}
        composer={composer}
        onAddItem={props.onAddItem}
        leaveComposer={props.leaveComposer}
      />
    );
  return (
    <>
      <BotChatTabStrip
        threadKey={chrome.threadKey}
        bottom={Math.max(bottomInset - BOT_CHAT_BAR_DROP, 8)}
        menuBottom={composerHeight}
        composer={composer}
        onAddItem={props.onAddItem}
      />
      <BotChatTaskDragLayer
        threadKey={chrome.threadKey}
        onAdd={props.onAddItem}
        composer={composer}
      />
    </>
  );
}

/**
 * The bot chat's back swipe from the screen's edge. Android's own back gesture and button do the
 * same.
 */
function EdgeSwipe(props: { readonly threadKey: string }) {
  const { threadKey } = props;
  const goBack = useWorkspaceBackNavigation();
  const panelOpen = useBotChatPanelOpen(threadKey);
  const menu = useBotChatMenu(threadKey);
  // With no Back button in the top bar, UIKit turns its own swipe back off. This one keeps the
  // swipe's meaning: from a panel tab it goes where the person came from, and from the chat to the
  // list. An open menu or keyboard closes first.
  const swipeBack = useEffectEvent(() => {
    if (menu !== null) setBotChatMenu(threadKey, null);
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
  return (
    <GestureDetector gesture={edgeSwipe}>
      <View className="absolute top-0 bottom-0 left-0" style={{ width: EDGE_SWIPE_WIDTH }} />
    </GestureDetector>
  );
}

/**
 * The side panel's tabs in one row, with their menu and the drag of one: under the composer in a
 * phone's bot chat, after the chat's own tab, and at the bottom of the panel in split view
 * (`beside`), level with the composer next to it.
 */
export function BotChatTabStrip(props: {
  readonly threadKey: string;
  /** Where the row starts, from the bottom edge. */
  readonly bottom: number;
  /** How far up the menu's own bottom edge is, less the gap over the composer. */
  readonly menuBottom: SharedValue<number>;
  /** The chat's composer, which takes a task's or an artifact's tab. */
  readonly composer: BotChatComposerPlace;
  readonly onAddItem: ((item: DraggedItem) => void) | undefined;
  readonly beside?: boolean;
}) {
  const { threadKey, onAddItem, beside = false } = props;
  const gt = useGT();
  const panelOpen = useBotChatPanelOpen(threadKey) || beside;
  const model = useBotChatTabs(threadKey);
  const [rowWidth, setRowWidth] = useState(0);
  // An Android column's icons move closer together while that keeps the last ones on screen.
  const iconWidth =
    beside && Platform.OS === "android" && rowWidth > 0
      ? besideIconWidth(rowWidth, model?.tabs.length ?? 0)
      : ICON_TAB_WIDTH;
  const menu = useBotChatMenu(threadKey);
  const screenReader = useScreenReaderEnabled();
  const closeMenu = () => setBotChatMenu(threadKey, null);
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
  // Hide under the translucent iOS keyboard so the icons do not show through its bottom row. A
  // panel's row slides out below instead: opened over the keyboard, glass in a transparent row
  // would never draw.
  const slides = beside && Platform.OS === "ios";
  const slide = props.bottom + BOT_CHAT_BAR_HEIGHT;
  const rowVisibilityStyle = useAnimatedStyle(() => {
    const covered = interpolate(keyboardProgress.value, [0, 0.35], [0, 1], "clamp");
    return slides ? { transform: [{ translateY: covered * slide }] } : { opacity: 1 - covered };
  });
  // The tab under a long press, whose copy waits over the row, and whether the finger moved on.
  const [held, setHeld] = useState<{ readonly id: string; readonly dragged: boolean } | null>(null);
  const tabs = model?.tabs ?? [];
  const itemOf = (id: string) => tabs.find((tab) => tab.id === id)?.item;
  // The order the row is to take before it draws a tab let go in a new place by itself.
  const landing = useRef<string | null>(null);
  const order = tabs.map((tab) => tab.id).join("\n");
  const place = { ...props.composer, rowBesideBottom: beside ? props.bottom : undefined };
  const [smoking, setSmoking] = useState(false);
  const drag = useBotChatTabDrag(place, held !== null, {
    onStart: (id) => {
      closeMenu();
      setHeld({ id, dragged: true });
    },
    onZone: (id, zone) => {
      const quotes = zone === "composer" && onAddItem !== undefined && itemOf(id) !== undefined;
      setTaskTabOver(quotes ? threadKey : null);
      if (quotes || zone === "above") void Haptics.selectionAsync();
    },
    onLetGo: (id, how) => {
      setTaskTabOver(null);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const item = itemOf(id);
      if (how === "quoted" && item) onAddItem?.(item);
      if (how === "closed") {
        setSmoking(true);
        model?.onClose(id);
      }
    },
    onLanded: (id, index) => {
      const next = tabs.flatMap((tab) => (tab.id === id ? [] : [tab.id]));
      next.splice(index, 0, id);
      landing.current = next.join("\n");
      model?.onMove(id, index);
    },
    onDone: () => {
      landing.current = null;
      setTaskTabOver(null);
      setHeld(null);
    },
  });
  const { settle } = drag;
  const leaveChat = useLeaveBotChat(threadKey);
  const canGoBack = useNavigation().canGoBack();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands a dragged tab back to the row, on the UI thread, once the row has it in its new place
  useLayoutEffect(() => {
    if (landing.current === order) settle();
  }, [order, settle]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat left during a drag takes the gesture with it, so nothing else would reset the composer's look
  useEffect(() => () => setTaskTabOver(null), []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- takes the smoke's layer down once the smoke, which runs on the UI thread, has thinned out
  useEffect(() => {
    if (!smoking) return;
    const gone = setTimeout(() => setSmoking(false), 2 * SMOKE_MS);
    return () => clearTimeout(gone);
  }, [smoking]);
  const heldTab = held ? tabs.find((tab) => tab.id === held.id) : undefined;
  const selected = panelOpen && model?.active ? model.active : beside ? null : CHAT_TAB;
  // The tab whose menu is open takes the pill while it is, as "+" does for its own, and so does
  // a tab being dragged, until it is closed.
  const pill =
    held?.dragged && heldTab
      ? held.id
      : menu === null
        ? selected
        : menu.kind === "add"
          ? ADD_TAB
          : menu.id;
  return (
    <>
      {/* The Chat tab has UIKit's own swipe back, whose edge this strip would take. */}
      {Platform.OS === "ios" && !beside && (panelOpen || !canGoBack) ? (
        <EdgeSwipe threadKey={threadKey} />
      ) : null}
      {menu && model ? (
        <TabMenu
          threadKey={threadKey}
          menu={menu}
          model={model}
          composerHeight={props.menuBottom}
          dimsRow={beside}
          onClose={closeMenu}
        />
      ) : null}
      <Animated.View
        pointerEvents="box-none"
        className="absolute right-0 left-0"
        style={[{ bottom: props.bottom, height: BOT_CHAT_BAR_HEIGHT }, rowVisibilityStyle]}
        onLayout={(event) => setRowWidth(event.nativeEvent.layout.width)}
      >
        <TabRow
          drag={drag}
          // The row beside a split view's chat belongs to the panel, with the list still in sight.
          back={beside ? null : { onPull: closeMenu, onBack: leaveChat }}
          selected={selected}
          iconWidth={iconWidth}
          dragging={held?.dragged === true}
          // An artifact fills the panel in its own colours, which the screen's would smudge.
          fades={!(beside && selected?.startsWith(ARTIFACT_TAB_FAMILY))}
          // Drifting up in a screen reader's double-tap and hold must leave the menu open.
          canLeave={!screenReader}
          first={
            beside ? null : (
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
            )
          }
          tabs={tabs.map((tab) => ({
            id: tab.id,
            label: tab.title,
            itemId: tab.item && draggedItemId(tab.item),
            quotable: tab.item !== undefined && onAddItem !== undefined,
            meter: tab.meter,
            node: (
              <TabButton
                icon={tab.icon}
                label={tab.title}
                title={tab.titled ? tab.title : undefined}
                meter={tab.meter}
                iconWidth={iconWidth}
                pill={pill === tab.id}
                selected={selected === tab.id}
              />
            ),
            onPress: () => {
              closeMenu();
              model?.onSelect(tab.id);
            },
            onHold: () => {
              setBotChatMenu(threadKey, { kind: "tab", id: tab.id });
              setHeld({ id: tab.id, dragged: false });
            },
            onMenu: () => setBotChatMenu(threadKey, { kind: "tab", id: tab.id }),
          }))}
          last={
            <TabButton
              icon="plus"
              label={gt`Add a view`}
              iconWidth={iconWidth}
              pill={pill === ADD_TAB}
              selected={false}
              onPress={() =>
                setBotChatMenu(threadKey, menu?.kind === "add" ? null : { kind: "add" })
              }
            />
          }
        />
      </Animated.View>
      <DragOverlay over={beside} shown={heldTab !== undefined || smoking}>
        <BotChatLiftedTab
          drag={drag}
          tab={
            heldTab
              ? {
                  id: heldTab.id,
                  look: (
                    <TabButton
                      icon={heldTab.icon}
                      label={heldTab.title}
                      title={heldTab.titled ? heldTab.title : undefined}
                      meter={heldTab.meter}
                      pill
                      lifted
                      selected={false}
                    />
                  ),
                }
              : null
          }
        />
      </DragOverlay>
    </>
  );
}

/** The narrowest an icon tab gets: Material's touch target, less the row's own height over it. */
const ICON_TAB_MIN_WIDTH = 44;

/** How wide each icon tab and "+" can be so that all of them fit a column's row. */
function besideIconWidth(rowWidth: number, tabs: number) {
  const fitting = Math.floor((rowWidth - 2 * ROW_EDGE) / (tabs + 1));
  return Math.min(ICON_TAB_WIDTH, Math.max(ICON_TAB_MIN_WIDTH, fitting));
}

const EDGE_SWIPE_WIDTH = 16;
const TASK_TAB_MAX_WIDTH = 200;
const TAB_ICON = 26;
/** A meter tab's sides: its bars sit as far from the capsule's ends as a task tab's icon. */
const METER_TAB_EDGE = 18;

/** A panel's tab: a long press opens its menu, and moving on from there drags it. */
interface RowTab {
  readonly id: string;
  readonly label: string;
  readonly node: ReactNode;
  readonly itemId: string | undefined;
  /** A task's or an artifact's own tab, which the composer takes. */
  readonly quotable: boolean;
  /** The Limits tab, whose meter a screen reader hears as each subscription's shares. */
  readonly meter: "limits" | undefined;
  readonly onPress: () => void;
  /** The long press of a finger, which may move on, and the menu alone for a screen reader. */
  readonly onHold: () => void;
  readonly onMenu: () => void;
}

/**
 * The row's scroller: centered while the tabs fit, then from the left edge, scrolling sideways
 * with a soft fade at each edge it continues past. Keeps the tab on screen scrolled into view.
 */
function TabRow(props: {
  readonly drag: BotChatTabDrag;
  /** What pulling the row past its start does: it leaves the chat. */
  readonly back: { readonly onPull: () => void; readonly onBack: () => void } | null;
  readonly selected: string | null;
  readonly dragging: boolean;
  readonly fades: boolean;
  /** How wide "+" is. */
  readonly iconWidth: number;
  /** Whether a dragged tab can go up out of the row. */
  readonly canLeave: boolean;
  /** The chat's own tab, none in split view, and "+", which hold the row's ends. */
  readonly first: ReactNode;
  readonly tabs: ReadonlyArray<RowTab>;
  readonly last: ReactNode;
}) {
  const { drag, selected, dragging, canLeave, tabs } = props;
  const { scroller, row, scroll, current } = drag;
  const pull = useBotChatPullBack({
    drag,
    enabled: props.back !== null,
    onPull: () => props.back?.onPull(),
    onBack: () => props.back?.onBack(),
  });
  const [view, setView] = useState(0);
  const content = useSharedValue(0);
  const [widths, setWidths] = useState<Readonly<Record<string, number>>>({});
  const lead = props.first === null ? 0 : ICON_TAB_WIDTH;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- hands the row's layout to the drag, which runs on the UI thread
  useLayoutEffect(() => {
    drag.canLeave.set(canLeave);
    row.set({
      view,
      lead,
      last: props.iconWidth,
      widths,
      ids: tabs.map((tab) => tab.id),
      quotable: tabs.flatMap((tab) => (tab.quotable ? [tab.id] : [])),
    });
  });
  const reveal = useEffectEvent((id: string | null, width: number | undefined) => {
    // A drag scrolls the row itself, and a tab just added has no width yet.
    const ids = tabs.map((tab) => tab.id);
    if (id === null || dragging || view === 0 || (width === undefined && ids.includes(id))) return;
    // An Android column never leaves half of "+" at its edge behind the last tab.
    if (Platform.OS === "android" && lead === 0 && id === ids.at(-1)) {
      scroller.current?.scrollToEnd();
      return;
    }
    const layout = { view, lead, last: props.iconWidth, widths, ids, quotable: [] };
    const from = scroll.get();
    const to = revealTab(layout, id, from);
    if (Math.abs(to - from) >= 1) scroller.current?.scrollTo({ x: to });
  });
  const selectedWidth = selected === null ? undefined : widths[selected];
  // A tab that came on screen during a drag, as when the one before it was dragged out, is
  // revealed after it. A drag that changed nothing on screen leaves the row where it was let go.
  const revealed = useRef("");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the row, a native scroll view, to the tab that came on screen, once it is laid out
  useEffect(() => {
    const next = `${selected} ${selectedWidth}`;
    if (dragging || revealed.current === next) return;
    revealed.current = next;
    reveal(selected, selectedWidth);
  }, [dragging, selected, selectedWidth]);
  const lastStyle = useAnimatedStyle(() => {
    const tab = current.value;
    return { marginLeft: tab === null ? 0 : (tab.gaps[LAST_GAP]?.at ?? 0) * tab.width };
  });
  return (
    <View className="flex-1">
      {props.back === null ? null : <BotChatPullBackMark room={pull.room} armed={pull.armed} />}
      <GestureDetector gesture={pull.gesture}>
        <Animated.ScrollView
          ref={scroller}
          horizontal
          scrollEnabled={!dragging}
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          accessibilityRole="tablist"
          // The pill's shadow on Android reaches past the row's edges.
          style={Platform.OS === "android" ? UNCLIPPED : undefined}
          contentContainerStyle={ROW_CONTENT}
          scrollEventThrottle={16}
          onLayout={(event) => setView(event.nativeEvent.layout.width)}
          onContentSizeChange={(width) => {
            content.set(width);
            // A tab just added to a full row is laid out before the row can scroll that far.
            reveal(selected, selectedWidth);
          }}
          onScroll={drag.onScroll}
        >
          {/* Centered by its auto margins, which take no room once the tabs overflow: centering
            the content instead pushes an overflowing row's ends out of the scroll range. */}
          <Animated.View style={[ROW_TABS, pull.rowStyle]}>
            {props.first}
            {tabs.map((tab) => (
              <DraggableTab
                key={tab.id}
                tab={tab}
                drag={drag}
                selected={tab.id === selected}
                onWidth={(width) =>
                  setWidths((known) =>
                    known[tab.id] === width ? known : { ...known, [tab.id]: width },
                  )
                }
              />
            ))}
            <Animated.View style={lastStyle}>{props.last}</Animated.View>
          </Animated.View>
        </Animated.ScrollView>
      </GestureDetector>
      {props.fades ? (
        <>
          <EdgeFade side="start" scroll={scroll} content={content} view={view} />
          <EdgeFade side="end" scroll={scroll} content={content} view={view} />
        </>
      ) : null}
    </View>
  );
}

/**
 * A panel tab's touch: a tap selects it; a long press opens its menu, and moving on from there
 * picks it up, the menu closing, to follow the finger until it is let go.
 */
function DraggableTab(props: {
  readonly tab: RowTab;
  readonly drag: BotChatTabDrag;
  readonly selected: boolean;
  readonly onWidth: (width: number) => void;
}) {
  const { tab, drag } = props;
  const { id } = tab;
  const { current, pulling, hold, move, release, remove } = drag;
  const quoting = useIsItemLifted(tab.itemId);
  const meterSummary = useLimitsMeterSummary(tab.meter === "limits");
  const pressed = useSharedValue(false);
  const onTap = useEffectEvent(() => tab.onPress());
  const onHold = useEffectEvent(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    tab.onHold();
  });
  // The worklets plugin copies the values these callbacks close over when the gesture is built,
  // so they reach the tab's current props through effect events and shared values.
  const [gesture] = useState(() =>
    Gesture.Exclusive(
      Gesture.Pan()
        .activateAfterLongPress(LONG_PRESS)
        .shouldCancelWhenOutside(false)
        .onBegin(() => {
          pressed.value = true;
        })
        .onStart((event) => {
          if (hold(id, event)) runOnJS(onHold)();
        })
        .onUpdate((event) => move(id, event))
        .onFinalize((_, success) => {
          pressed.value = false;
          release(id, success);
        }),
      Gesture.Tap().onEnd(() => runOnJS(onTap)()),
    ),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the drag, on the UI thread, that a tab closed under a finger is gone, since its gesture may never report an end
  useLayoutEffect(() => () => remove(id), [id, remove]);
  // The room before a tab is real room in the row, so a tab let go lies where the row then has it.
  // The dragged tab itself takes none: the gap that follows the finger is its place.
  const style = useAnimatedStyle(() => {
    const dragged = current.value;
    const rest = quoting ? 0.4 : pressed.value && !pulling.value ? 0.6 : 1;
    if (dragged === null) return { marginLeft: 0, marginRight: 0, opacity: rest };
    if (dragged.id === id) {
      return { marginLeft: 0, marginRight: -dragged.width, opacity: dragged.ghost.at };
    }
    return {
      marginLeft: (dragged.gaps[id]?.at ?? 0) * dragged.width,
      marginRight: 0,
      opacity: rest,
    };
  });
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        collapsable={false}
        accessible
        accessibilityRole="tab"
        accessibilityLabel={tab.label}
        accessibilityValue={meterSummary === undefined ? undefined : { text: meterSummary }}
        accessibilityState={{ selected: props.selected }}
        accessibilityActions={TAB_ACTIONS}
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === "activate") tab.onPress();
          else if (nativeEvent.actionName === "longpress") tab.onMenu();
        }}
        // Half the gap to the composer above, so no two targets overlap.
        hitSlop={TAB_HIT_SLOP}
        style={style}
      >
        {/* Its own view: the tab's place changes with every frame of a drag, its width does not. */}
        <View onLayout={(event) => props.onWidth(event.nativeEvent.layout.width)}>{tab.node}</View>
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
function EdgeFade(props: {
  readonly side: "start" | "end";
  readonly scroll: SharedValue<number>;
  readonly content: SharedValue<number>;
  readonly view: number;
}) {
  const { side, scroll, content, view } = props;
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const style = useAnimatedStyle(() => {
    const cut = side === "start" ? scroll.value > 1 : scroll.value + view < content.value - 1;
    return { opacity: cut ? 1 : 0 };
  });
  const toward = side === "start" ? "to right" : "to left";
  return (
    <Animated.View
      pointerEvents="none"
      className="absolute top-0 bottom-0"
      style={[
        style,
        side === "start" ? { left: 0 } : { right: 0 },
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
  readonly iconWidth?: number;
  readonly pill: boolean;
  /** Held by a finger over everything else: always the raised surface, which can fade and shrink. */
  readonly lifted?: boolean;
  readonly selected: boolean;
  /** Left out when a draggable wrapper takes the touches. */
  readonly onPress?: () => void;
}) {
  const raised = useBotChatRaisedStyle();
  const surface = useBotChatSurface();
  const { title, pill, meter, lifted = false, iconWidth = ICON_TAB_WIDTH } = props;
  const shape = title
    ? { ...PILL_SHAPE, maxWidth: TASK_TAB_MAX_WIDTH, gap: 8, paddingHorizontal: 16 }
    : meter
      ? { ...PILL_SHAPE, minWidth: iconWidth, paddingHorizontal: METER_TAB_EDGE }
      : { ...PILL_SHAPE, width: iconWidth };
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
    pill && !lifted && Platform.OS === "ios" ? (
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
          style={[
            raised,
            { borderRadius: shape.borderRadius, opacity: pill ? 1 : 0 },
            lifted ? { boxShadow: surface.lifted } : null,
          ]}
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

/** An Android menu taller than the room above the row scrolls instead of running under the clock. */
const MENU_SCROLLS = Platform.OS === "android";

/**
 * The menu above the composer: "+"'s views to add, or a tab's own rows and then Close. The chat
 * above dims; a tap there closes the menu.
 */
function TabMenu(props: {
  readonly threadKey: string;
  readonly menu: BotChatMenu;
  readonly model: BotChatTabs;
  readonly composerHeight: SharedValue<number>;
  /** No composer to leave clear: the view behind the tabs dims too. */
  readonly dimsRow: boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const { menu, model, composerHeight, dimsRow, onClose } = props;
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const raised = useBotChatRaisedStyle();
  const surface = useBotChatSurface();
  const tabId = menu.kind === "tab" ? menu.id : null;
  const own = useBotChatTabActions(props.threadKey, tabId);
  const dimStyle = useAnimatedStyle(() => ({ bottom: dimsRow ? 0 : composerHeight.value }));
  // Over the composer's own 6pt top padding: the bot chat's one gap above the composer.
  const cardStyle = useAnimatedStyle(() => ({
    bottom: composerHeight.value - 6 + BOT_CHAT_GAP,
  }));
  const topInset = useSafeAreaInsets().top;
  if (tabId !== null && !model.tabs.some((tab) => tab.id === tabId)) return null;
  const rows: ReadonlyArray<BotChatMenuRow> =
    tabId === null
      ? model.addRows.map((row) => ({ ...row, onPress: () => model.onAdd(row.id) }))
      : (own ?? []);
  const closes: ReadonlyArray<BotChatMenuRow> =
    tabId === null
      ? []
      : [
          { id: "close", title: gt`Close`, icon: "close", onPress: () => model.onClose(tabId) },
          ...(model.tabs.length > 1
            ? [
                {
                  id: "close-others",
                  title: gt`Close others`,
                  icon: "close" as const,
                  onPress: () => model.onCloseOthers(tabId),
                },
              ]
            : []),
        ];
  const fades = Platform.OS === "ios";
  const items = (
    <>
      {rows.map((row) => (
        <MenuRow key={row.id} row={row} onClose={onClose} />
      ))}
      {rows.length > 0 && closes.length > 0 ? (
        <View style={{ height: 1, backgroundColor: surface.edge }} />
      ) : null}
      {closes.map((row) => (
        <MenuRow key={row.id} row={row} onClose={onClose} />
      ))}
    </>
  );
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
        pointerEvents={MENU_SCROLLS ? "box-none" : undefined}
        className={MENU_SCROLLS ? "absolute justify-end" : "absolute"}
        style={[
          { left: MENU_SIDE, right: MENU_SIDE },
          MENU_SCROLLS ? { top: topInset + 8 } : null,
          cardStyle,
        ]}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        {MENU_SCROLLS ? (
          <View className="shrink" style={[raised, MENU_SHAPE]}>
            <ScrollView bounces={false} showsVerticalScrollIndicator={false} className="grow-0">
              {items}
            </ScrollView>
          </View>
        ) : (
          <View style={[raised, MENU_SHAPE]}>{items}</View>
        )}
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
