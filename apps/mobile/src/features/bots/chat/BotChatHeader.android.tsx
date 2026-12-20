import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AndroidAnchoredMenu } from "../../../components/ui/AndroidAnchoredMenu.android";
import type { AppBarMenu, AppBarTitlePill } from "../../../components/ui/AppBar.types";
import { SymbolView } from "../../../components/ui/AppSymbol";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../../components/ui/menuActionItems";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { BOT_CHAT_EDGE_FADE, BotChatTopFade } from "./BotChatEdgeFade";
import { BotChatPill } from "./BotChatPill";
import { BOT_CHAT_TOP_BAR_HEIGHT, BOT_CHAT_TOP_CONTROL_HEIGHT } from "./botChatChrome";
import { ChromeCapsule } from "./ChromeCapsule";

/**
 * A bot chat's top on an Android phone, as on the iPhone: no bar, only the bot's pill, centered,
 * floating over the messages, which scroll under it into a soft fade. Back and the side panel
 * button sit under the composer (BotChatBar). The open side panel has its own tabs up here, so
 * the pill goes while it is open.
 */
export function BotChatHeader(props: {
  readonly title: string;
  readonly hidden: boolean;
  readonly pill: AppBarTitlePill;
  readonly activityMenu?: AppBarMenu | null;
}) {
  const insets = useSafeAreaInsets();
  const cover = insets.top + BOT_CHAT_TOP_BAR_HEIGHT;
  const menu = props.activityMenu;
  return (
    <>
      <NativeStackScreenOptions options={{ headerShown: false, title: props.title }} />
      {props.hidden ? null : (
        // Drawn before the chat, so it lifts itself over it.
        <View
          pointerEvents="box-none"
          className="absolute top-0 right-0 left-0"
          style={{ height: cover + BOT_CHAT_EDGE_FADE, zIndex: 1 }}
        >
          <BotChatTopFade cover={cover} />
          <View
            pointerEvents="box-none"
            className="flex-row items-center justify-center"
            style={{ paddingTop: insets.top, height: cover, paddingHorizontal: EDGE }}
          >
            <BotChatPill {...props.pill} />
            {menu ? (
              <View className="absolute" style={{ top: insets.top + CONTROL_TOP, right: EDGE }}>
                <ActivityMenuButton menu={menu} />
              </View>
            ) : null}
          </View>
        </View>
      )}
    </>
  );
}

const CONTROL_SIZE = BOT_CHAT_TOP_CONTROL_HEIGHT;
/** The controls' distance from the screen's sides, as the panel's tab strip's ends. */
const EDGE = 16;
const CONTROL_TOP = (BOT_CHAT_TOP_BAR_HEIGHT - CONTROL_SIZE) / 2;
const ROUND_SHAPE = {
  width: CONTROL_SIZE,
  height: CONTROL_SIZE,
  borderRadius: CONTROL_SIZE / 2,
  alignItems: "center",
  justifyContent: "center",
} as const;

/** The chat's activity menu, where the iPhone has it: a round button at the top right. */
function ActivityMenuButton(props: { readonly menu: AppBarMenu }) {
  const { menu } = props;
  return (
    <AndroidAnchoredMenu
      actions={menuActionsFromAppBarItems(menu.items)}
      title={menu.status ?? menu.title}
      onPressAction={({ nativeEvent }) => {
        const item = findAppBarMenuItem(menu.items, nativeEvent.event);
        if (item && !item.disabled) item.onPress();
      }}
    >
      {(open) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={menu.title}
          onPress={open}
          hitSlop={4}
          className="active:opacity-60"
        >
          <ChromeCapsule style={ROUND_SHAPE}>
            <SymbolView name={menu.icon} size={22} tintColorClassName="accent-icon" />
          </ChromeCapsule>
        </Pressable>
      )}
    </AndroidAnchoredMenu>
  );
}
