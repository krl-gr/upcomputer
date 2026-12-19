import { trackedPress } from "../../features/observability/uiAnalytics";
import type { AppBarMenu, AppBarMenuItem, AppBarProps } from "./AppBar.types";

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
 * menu's `track`, as `Menu` does. Both platforms' bars draw their menus without `Menu`. iOS
 * also wraps its header buttons here; Android's are `IconButton`s, which report their own.
 */
export function withTrackedAppBarMenus<Props extends AppBarProps>(
  props: Props,
  options?: { readonly actions: boolean },
): Props {
  return {
    ...props,
    actions: options?.actions
      ? props.actions?.map((action) => ({
          ...action,
          onPress: trackedPress("button", action.track, action.onPress),
        }))
      : props.actions,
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

/** The bar's menus that exist, each with the name tap analytics reports for its choices. */
export function namedAppBarMenus(
  menus: ReadonlyArray<readonly [menu: AppBarMenu | null | undefined, track: string]>,
): AppBarMenu[] {
  return menus.flatMap(([menu, track]) => (menu ? [{ ...menu, track }] : []));
}
