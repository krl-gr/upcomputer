import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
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
  type SharedValue,
} from "react-native-reanimated";

import { useComposerBottomInset } from "../../../components/ComposerSurface";
import { AppText as Text } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { UpIcon, type UpIconName } from "../../../components/up-icons/UpIcon";
import { useHardwareBack } from "../../../lib/backHandler";
import { themeColorWithAlpha } from "../../../lib/mobileTheme";
import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";
import { useWorkspaceBackNavigation } from "../../layout/workspace/useAndroidWorkspaceNavigation";
import {
  BOT_CHAT_BAR_DROP,
  BOT_CHAT_BAR_HEIGHT,
  BOT_CHAT_GAP,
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
import type { BotChatMenuRow } from "./botChatPanelContext";
import { useBotChatRaisedStyle, useBotChatSurface } from "./botChatSurface";
import { ChromeCapsule } from "./ChromeCapsule";

const CHAT_TAB = "chat";
const ADD_TAB = "add";

/**
 * A bot chat's tabs on the phone, in one row under the composer: the chat, the side panel's
 * views and tasks, then "+". The one on screen sits in a pill. "+" opens the views to add in a
 * menu above the composer; a long press opens a tab's own menu there, which ends with Close.
 * Fixed to the bottom edge, so the keyboard covers it while the composer rides above.
 */
export function BotChatBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  /** The composer's height above the screen's bottom edge, keyboard closed. */
  readonly composerHeight: SharedValue<number>;
}) {
  const chrome = useBotChatChrome(props.environmentId, props.threadId);
  return chrome ? <Bar threadKey={chrome.threadKey} composerHeight={props.composerHeight} /> : null;
}

function Bar(props: { readonly threadKey: string; readonly composerHeight: SharedValue<number> }) {
  const { threadKey } = props;
  const gt = useGT();
  const bottomInset = useComposerBottomInset();
  const goBack = useWorkspaceBackNavigation();
  const panelOpen = useBotChatPanelOpen(threadKey);
  const model = useBotChatTabs(threadKey);
  const menu = useBotChatMenu(threadKey);
  const closeMenu = () => setBotChatMenu(threadKey, null);
  // With no Back button in the top bar, UIKit turns its own swipe back off. This one keeps the
  // swipe's meaning: from a panel tab it goes to the chat, and from the chat to the list. With
  // the keyboard up it only closes the keyboard, so typing is never lost to a stray swipe.
  const swipeBack = useEffectEvent(() => {
    if (KeyboardController.isVisible()) void KeyboardController.dismiss();
    else if (panelOpen) setBotChatPanelOpen(threadKey, false);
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
  const selected = panelOpen && model?.active ? model.active : CHAT_TAB;
  // The tab whose menu is open takes the pill while it is, as "+" does for its own.
  const pill = menu === null ? selected : menu.kind === "add" ? ADD_TAB : menu.id;
  return (
    <>
      {/* Android's own back gesture and button do the same: close the panel, then the list. */}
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
                  title={tab.task ? tab.title : undefined}
                  pill={pill === tab.id}
                  selected={selected === tab.id}
                  onPress={() => {
                    closeMenu();
                    model?.onSelect(tab.id);
                  }}
                  onLongPress={() => setBotChatMenu(threadKey, { kind: "tab", id: tab.id })}
                />
              ),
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

interface TabFrame {
  readonly x: number;
  readonly width: number;
}

/**
 * The row's scroller: centered while the tabs fit, then from the left edge, scrolling sideways
 * with a soft fade at each edge it continues past. Keeps the tab on screen scrolled into view.
 */
function TabRow(props: {
  readonly selected: string;
  readonly tabs: ReadonlyArray<{ readonly id: string; readonly node: ReactNode }>;
}) {
  const scroll = useRef<ScrollViewInstance>(null);
  const frames = useRef(new Map<string, TabFrame>());
  const [view, setView] = useState({ offset: 0, width: 0, content: 0 });
  // The same, for scrolling from layout and effects without waiting for a render.
  const latest = useRef({ offset: 0, width: 0 });
  // Where the tabs start in the scroll view: its edge while they overflow, as they then do.
  const tabsX = useRef(ROW_EDGE);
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
  const fadeStart = view.offset > 1;
  const fadeEnd = view.offset + view.width < view.content - 1;
  return (
    <View className="flex-1">
      <ScrollView
        ref={scroll}
        horizontal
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
          {props.tabs.map((tab) => (
            <View
              key={tab.id}
              onLayout={(event) => {
                const frame = event.nativeEvent.layout;
                frames.current.set(tab.id, frame);
                if (tab.id === selected) reveal(frame);
              }}
            >
              {tab.node}
            </View>
          ))}
        </View>
      </ScrollView>
      {fadeStart ? <EdgeFade side="start" /> : null}
      {fadeEnd ? <EdgeFade side="end" /> : null}
    </View>
  );
}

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

// The tab on screen sits in a pill: glass on iOS, a flat soft well on Android.
const PILL_SHAPE = {
  height: BOT_CHAT_BAR_HEIGHT,
  borderRadius: BOT_CHAT_BAR_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
  justifyContent: "center",
} as const;

function TabButton(props: {
  readonly icon: UpIconName;
  readonly label: string;
  /** A task's own tab shows its title beside the icon. */
  readonly title?: string | undefined;
  readonly pill: boolean;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly onLongPress?: () => void;
}) {
  const surface = useBotChatSurface();
  const { title, pill } = props;
  const shape = title
    ? { ...PILL_SHAPE, maxWidth: TASK_TAB_MAX_WIDTH, gap: 8, paddingHorizontal: 16 }
    : { ...PILL_SHAPE, width: ICON_TAB_WIDTH };
  const content = (
    <>
      <UpIcon
        name={props.icon}
        size={title ? 22 : TAB_ICON}
        tintColorClassName={pill ? "accent-icon" : "accent-icon-muted"}
      />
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
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      delayLongPress={350}
      // Half the gap to the composer above, so no two targets overlap.
      hitSlop={{ top: 4, bottom: 8 }}
      className="active:opacity-60"
    >
      {pill && Platform.OS === "ios" ? (
        <ChromeCapsule style={shape} fallbackClassName="bg-subtle">
          {content}
        </ChromeCapsule>
      ) : (
        <View style={shape}>
          {/* The well stays mounted and only shows or hides: Android drops the corner radius of a
              background that changes after mount, and a fresh view under a long press loses the
              touch's end, so the next tap only finishes it. */}
          <View
            pointerEvents="none"
            className="absolute top-0 right-0 bottom-0 left-0"
            style={{
              borderRadius: shape.borderRadius,
              backgroundColor: surface.screenWell,
              opacity: pill ? 1 : 0,
            }}
          />
          {content}
        </View>
      )}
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
  const { menu } = row;
  if (menu)
    return (
      <Menu
        accessible
        accessibilityRole="button"
        accessibilityLabel={row.title}
        actions={menu.actions}
        onPressAction={({ nativeEvent }) => {
          onClose();
          menu.onAction(nativeEvent.event);
        }}
      >
        {content}
      </Menu>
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
