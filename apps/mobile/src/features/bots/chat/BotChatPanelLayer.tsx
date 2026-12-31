import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  NavigationProvider,
  useNavigation,
  usePreventRemove,
  useRoute,
} from "@react-navigation/native";
import {
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Animated as RNAnimated, Platform } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import {
  KeyboardContext,
  useKeyboardContext,
  useReanimatedKeyboardAnimation,
} from "react-native-keyboard-controller";
import Animated, {
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { SafeAreaInsetsContext, useSafeAreaInsets } from "react-native-safe-area-context";

import { useHardwareBack } from "../../../lib/backHandler";
import {
  useAdaptiveWorkspaceLayout,
  useWorkspacePaneState,
} from "../../layout/adaptive-workspace-context";
import { InspectorCloseContext } from "../../layout/inspector-bar-store";
import type { SidePanelTabId } from "../../side-panel/sidePanelState";
import { useSidePanel } from "../../side-panel/sidePanelStore";
import { ChatPreviewContext, publishSplitPanelReveal } from "../../side-panel/splitPanelChat";
import { BOT_CHAT_FADE_SHARE, BotChatBottomFade } from "./BotChatEdgeFade";
import { BotChatPanelContext, BotChatScreenContext } from "./botChatPanelContext";
import { ContentUnderBarsContext } from "./contentUnderBars";
import { goBackInBotChatPanel } from "./botChatBack";
import {
  botChatKey,
  publishBotChatPanel,
  setBotChatMenu,
  setBotChatPanelOpen,
  useBotChatChrome,
  useBotChatMenu,
  useBotChatPanelOpen,
  useBotChatPanelSource,
} from "./botChatChrome";
import { watchTaps } from "./panelTaps";

/**
 * Hands the chat route's side panel to the layer inside the chat screen. The route builds the
 * panel (it owns the thread's git and terminal state); the screen knows where the composer is.
 */
export function BotChatPanelSource(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly render: () => ReactNode;
  /** Shows the panel in the column beside the chat, where the window has room for one. */
  readonly onReveal: () => void;
}) {
  useSplitPanelReveal(botChatKey(props.environmentId, props.threadId), props.onReveal);
  const threadKey = botChatKey(props.environmentId, props.threadId);
  const { render } = props;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes the route's side panel to the store the chat screen's layer reads
  useLayoutEffect(() => {
    publishBotChatPanel(threadKey, render);
  });
  // A layout effect: folding a phone remounts the route, and a later clean-up would take away the
  // panel the new route has just published.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a chat that is left opens on the chat again, not on its panel
  useLayoutEffect(
    () => () => {
      publishBotChatPanel(threadKey, null);
      setBotChatPanelOpen(threadKey, false);
      setBotChatMenu(threadKey, null);
    },
    [threadKey],
  );
  return null;
}

function useSplitPanelReveal(threadKey: string, onReveal: () => void) {
  const { layout } = useAdaptiveWorkspaceLayout();
  const { fileInspector } = useWorkspacePaneState();
  const inPanel = use(BotChatPanelContext) !== null;
  const preview = use(ChatPreviewContext);
  const hasColumn = layout.usesSplitView && fileInspector.supported && !inPanel && !preview;
  const reveal = useEffectEvent(onReveal);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- offers the panel's column to a task or an artifact opened from the chat's messages
  useLayoutEffect(
    () => (hasColumn ? publishSplitPanelReveal(threadKey, () => reveal()) : undefined),
    [threadKey, hasColumn],
  );
}

/**
 * Android's layout animations can stop part way through, which once left the panel half
 * see-through until it was closed and opened again; there it shows and hides at once.
 */
const PANEL_FADES = Platform.OS === "ios";

/**
 * Between a phone bot chat's messages and its composer: the soft edge under the composer, then
 * the side panel as a layer over the chat, not a sheet, so the composer and the tab row stay on
 * screen. Hidden, not unmounted, on the chat tab: the panel tells the tab row its tabs.
 */
export function BotChatPanelLayer(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The composer's height above the screen's bottom edge, keyboard closed. */
  readonly composerHeight: SharedValue<number>;
  /** The part of it that the cards above the composer take, such as an approval. */
  readonly cardsHeight: SharedValue<number>;
  /** How much of that height slides under the keyboard. */
  readonly keyboardOffset: number;
  /** Takes the cursor out of the composer; the same function on every render. */
  readonly leaveComposer: () => void;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  return chrome ? <Layer {...props} threadKey={chrome.threadKey} /> : null;
}

function Layer(props: {
  readonly threadKey: string;
  readonly composerHeight: SharedValue<number>;
  readonly cardsHeight: SharedValue<number>;
  readonly keyboardOffset: number;
  readonly leaveComposer: () => void;
}) {
  const { threadKey, composerHeight, cardsHeight, keyboardOffset, leaveComposer } = props;
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const open = useBotChatPanelOpen(threadKey);
  const render = useBotChatPanelSource(threadKey);
  const close = () => setBotChatPanelOpen(threadKey, false);
  // The panel's views mount once the chat has settled, or on opening, and stay: opening a tab
  // then shows a view that has already loaded, never a blank one that fills in.
  const [warm, setWarm] = useState(false);
  if (open && !warm) setWarm(true);
  const hasPanel = render !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- mounts the closed panel's views once the chat is idle, so the first opening is not a blank panel either
  useEffect(() => {
    if (!hasPanel) return;
    const idle = requestIdleCallback(() => setWarm(true), { timeout: 2_000 });
    return () => cancelIdleCallback(idle);
  }, [hasPanel]);
  const menuOpen = useBotChatMenu(threadKey) !== null;
  // The iPhone's own swipe back closes an open menu first, and on a panel tab goes where the person
  // came from. Any other way off the chat, such as a link popping to its parent thread, closes the
  // panel and goes on.
  usePreventRemove(open || (menuOpen && Platform.OS === "ios"), ({ data }) => {
    if (data.action.type === "GO_BACK") {
      if (menuOpen) setBotChatMenu(threadKey, null);
      else goBackInBotChatPanel(threadKey);
      return;
    }
    close();
    navigation.dispatch(data.action);
  });
  // Android's Back resets the stack to the list rather than removing this route, which the guard
  // above does not see.
  useHardwareBack(open, () => {
    goBackInBotChatPanel(threadKey);
    return true;
  });
  const { height: keyboard, progress } = useReanimatedKeyboardAnimation();
  const shown = useDerivedValue(() =>
    PANEL_FADES ? withTiming(open ? 1 : 0, { duration: open ? 140 : 120 }) : open ? 1 : 0,
  );
  // The keyboard lifts the composer; the panel ends where the lifted composer's own bottom is, on
  // the way there too: the sticky view takes the offset off by the keyboard's progress.
  const panelStyle = useAnimatedStyle(() => ({
    paddingBottom: Math.max(0, -keyboard.value - progress.value * keyboardOffset),
    opacity: shown.value,
  }));
  const fadeStyle = useAnimatedStyle(() => ({
    bottom: Math.max(0, -keyboard.value - keyboardOffset),
    height: composerHeight.value * BOT_CHAT_FADE_SHARE,
  }));
  const [composerInset, setComposerInset] = useState(0);
  useAnimatedReaction(
    () => composerHeight.value,
    (height, previous) => {
      if (height !== previous) runOnJS(setComposerInset)(height);
    },
  );
  const panel = useMemo(
    () => ({
      threadKey,
      beside: false,
      composerHeight,
      cardsHeight,
      composerInset,
      shown: open,
      warm,
      leaveComposer,
    }),
    [threadKey, composerHeight, cardsHeight, composerInset, open, warm, leaveComposer],
  );
  // A dropped task or a quote opens the keyboard over the tab row. A tap in the panel closes it,
  // as a tap on the messages does.
  const taps = useMemo(() => watchTaps(leaveComposer), [leaveComposer]);
  return (
    <>
      <BotChatBottomFade style={fadeStyle} />
      {render ? (
        <PanelSwipeBack threadKey={threadKey}>
          <Animated.View
            className="absolute inset-0 bg-sheet-solid"
            style={panelStyle}
            pointerEvents={open ? "auto" : "none"}
            accessibilityElementsHidden={!open}
            importantForAccessibility={open ? "auto" : "no-hide-descendants"}
            {...taps}
          >
            <BotChatPanelContext value={panel}>
              <InspectorCloseContext value={close}>
                {/* The panel pads its own content clear of the composer. */}
                <SafeAreaInsetsContext value={{ ...insets, bottom: 0 }}>
                  {/* Not the chat's insets: each of the panel's views gets its own. */}
                  <ContentUnderBarsContext value={null}>
                    <BotChatScreenContext value={null}>
                      <PanelFocus shown={open}>
                        <StillKeyboard>{render()}</StillKeyboard>
                      </PanelFocus>
                    </BotChatScreenContext>
                  </ContentUnderBarsContext>
                </SafeAreaInsetsContext>
              </InspectorCloseContext>
            </BotChatPanelContext>
          </Animated.View>
        </PanelSwipeBack>
      ) : null}
    </>
  );
}

/** The views that only scroll up and down. The rest are pages, code or days dragged sideways. */
const SWIPED_VIEWS: ReadonlySet<SidePanelTabId | null> = new Set([
  null,
  "tasks",
  "artifacts",
  "limits",
  "linkedItems",
  "sideChat",
]);

/**
 * The iPhone's swipe back on a panel tab, from anywhere in it, as the Chat tab and every other
 * chat have it from UIKit, which turns its own off with no bar on screen. A tab that is dragged
 * sideways itself, such as an artifact's page, has only the strip at the screen's edge.
 */
function PanelSwipeBack(props: { readonly threadKey: string; readonly children: ReactNode }) {
  const { tabs, active } = useSidePanel(props.threadKey);
  const swiped =
    SWIPED_VIEWS.has(active) || tabs.some((tab) => tab.id === active && tab.task !== undefined);
  const back = useEffectEvent(() => goBackInBotChatPanel(props.threadKey));
  const swipe = useMemo(
    () =>
      // oxlint-disable-next-line react/capitalized-calls -- Gesture.Pan is a gesture factory, not a React component.
      Gesture.Pan()
        .enabled(Platform.OS === "ios" && swiped)
        .maxPointers(1)
        .activeOffsetX(24)
        .failOffsetX(-8)
        .failOffsetY([-14, 14])
        .onEnd((event) => {
          if (event.translationX > 72 || event.velocityX > 600) runOnJS(back)();
        }),
    [swiped],
  );
  return <GestureDetector gesture={swipe}>{props.children}</GestureDetector>;
}

/**
 * The closed panel's views count as off screen: a page stops streaming, a side chat stops reading
 * its messages, as on a screen the navigator has left.
 */
function PanelFocus(props: { readonly shown: boolean; readonly children: ReactNode }) {
  const navigation = useNavigation();
  const route = useRoute();
  // The navigator counts a screen as focused when its route is the focused one, so a route with a
  // key of its own reads as not.
  const hidden = useMemo(() => ({ ...route, key: `${route.key}:closed-panel` }), [route]);
  return (
    <NavigationProvider route={props.shown ? route : hidden} navigation={navigation as never}>
      {props.children}
    </NavigationProvider>
  );
}

const NO_KEYBOARD_HANDLERS = () => () => {};

/**
 * The panel already ends above the keyboard, so its views must not lift for it again: a side chat
 * is a whole chat screen, whose feed and controls would add the keyboard a second time (a gap above
 * the composer, Scroll to end under the tabs, and a feed scrolled off into blank). Inside, the
 * keyboard reads as closed and never moves; its focused input and the library's switch stay real.
 */
export function StillKeyboard(props: { readonly children: ReactNode }) {
  const keyboard = useKeyboardContext();
  const progress = useSharedValue(0);
  const height = useSharedValue(0);
  const [still] = useState(() => ({
    progress: new RNAnimated.Value(0),
    height: new RNAnimated.Value(0),
  }));
  const value = useMemo(
    () => ({
      ...keyboard,
      animated: { progress: still.progress, height: RNAnimated.multiply(still.height, 1) },
      reanimated: { progress, height },
      setKeyboardHandlers: NO_KEYBOARD_HANDLERS,
    }),
    [keyboard, still, progress, height],
  );
  return <KeyboardContext value={value}>{props.children}</KeyboardContext>;
}
