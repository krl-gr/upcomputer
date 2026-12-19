import { trackedPress } from "../../features/observability/uiAnalytics";
import type { AppBarMenuItem, AppBarProps } from "./AppBar.types";

function trackedMenuItems(
  items: ReadonlyArray<AppBarMenuItem>,
  track: string | undefined,
): AppBarMenuItem[] {
  return items.map((item) =>
    "items" in item
      ? { ...item, items: trackedMenuItems(item.items, track) }
      : { ...item, onPress: trackedPress("menuitem", track, item.onPress) },
  );
}

/**
 * The bar's title menu and header menus report each choice as a `menuitem` tap, named by the
 * menu's `track`, as `Menu` does. Both platforms' bars draw their menus without `Menu`.
 */
export function withTrackedAppBarMenus<Props extends AppBarProps>(props: Props): Props {
  return {
    ...props,
    titleMenu: props.titleMenu && {
      ...props.titleMenu,
      items: trackedMenuItems(props.titleMenu.items, props.titleMenu.track),
    },
    menus: props.menus?.map((menu) => ({
      ...menu,
      items: trackedMenuItems(menu.items, menu.track),
    })),
  };
}
