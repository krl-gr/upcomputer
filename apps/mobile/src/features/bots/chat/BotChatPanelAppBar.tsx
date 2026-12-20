import { use } from "react";
import { View } from "react-native";

import { AndroidAnchoredMenu } from "../../../components/ui/AndroidAnchoredMenu.android";
import { AndroidHeaderIconButton } from "../../../components/ui/AndroidScreenHeader.android";
import type { AppBarProps } from "../../../components/ui/AppBar.types";
import {
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../../components/ui/menuActionItems";
import { NativeStackScreenOptions } from "../../../native/StackHeader";
import { SidePanelSearchContext } from "../../side-panel/sidePanelSearch";
import { ChromeCapsule } from "./ChromeCapsule";

/**
 * A view's AppBar inside the phone bot chat's side panel, on Android. The panel's tabs name the
 * view and float over it, so the view draws no Material bar of its own: its buttons and menus go
 * to the panel's row under the tabs in one floating capsule, and its search to that row's search,
 * as the iPhone's panel shows them.
 */
export function BotChatPanelAppBar(props: AppBarProps) {
  const actions = [
    ...(props.actions ?? []).filter((action) => !action.overflowOnly),
    ...(props.refresh ? [{ ...props.refresh, icon: "arrow.clockwise" as const }] : []),
  ];
  const menus = props.menus ?? [];
  const { search } = props;
  const hasItems =
    actions.length > 0 || menus.length > 0 || props.trailing !== undefined || Boolean(search);
  const element = (
    <ChromeCapsule style={BOT_CHAT_PANEL_CAPSULE}>
      {search ? <SearchButton /> : null}
      {props.trailing}
      {actions.map((action) => (
        <AndroidHeaderIconButton
          key={action.accessibilityLabel}
          accessibilityLabel={action.accessibilityLabel}
          icon={action.icon}
          disabled={action.disabled}
          selected={"selected" in action ? action.selected : undefined}
          iconScale={"iconScale" in action ? action.iconScale : undefined}
          onPress={action.onPress}
        />
      ))}
      {menus.map((menu) => (
        <AndroidAnchoredMenu
          key={menu.title}
          actions={menuActionsFromAppBarItems(menu.items)}
          title={menu.status ?? menu.title}
          onPressAction={({ nativeEvent }) => {
            const item = findAppBarMenuItem(menu.items, nativeEvent.event);
            if (item && !item.disabled) item.onPress();
          }}
        >
          {(open) => (
            <AndroidHeaderIconButton
              accessibilityLabel={menu.title}
              icon={menu.icon}
              onPress={open}
            />
          )}
        </AndroidAnchoredMenu>
      ))}
    </ChromeCapsule>
  );
  return (
    <NativeStackScreenOptions
      options={{
        headerShown: false,
        title: props.title,
        unstable_headerRightItems: hasItems
          ? () => [{ type: "custom", element: <View>{element}</View> }]
          : () => [],
        ...(search
          ? {
              headerSearchBarOptions: {
                placeholder: search.placeholder,
                onChangeText: (event: { readonly nativeEvent: { readonly text: string } }) =>
                  search.onChangeText(event.nativeEvent.text),
              },
            }
          : {}),
      }}
      optionsVersion={[
        props.optionsVersion,
        actions.map((action) => [
          action.icon,
          action.disabled,
          "selected" in action && action.selected,
        ]),
        menus.map((menu) => [menu.icon, menu.status, menuActionsFromAppBarItems(menu.items)]),
      ]}
    />
  );
}

/** The title row's search toggle, which the row hands down while it draws this capsule. */
function SearchButton() {
  const search = use(SidePanelSearchContext);
  if (!search) return null;
  return (
    <AndroidHeaderIconButton
      accessibilityLabel={search.label}
      icon={search.open ? "xmark.circle" : "magnifyingglass"}
      onPress={search.toggle}
    />
  );
}

/** The capsule that holds a view's buttons in the bot chat panel's title row. */
export const BOT_CHAT_PANEL_CAPSULE = {
  borderRadius: 24,
  flexDirection: "row",
  alignItems: "center",
  paddingHorizontal: 2,
} as const;
