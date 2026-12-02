import type { MenuAction } from "@react-native-menu/menu";
import { Children, isValidElement, type ReactNode } from "react";
import type { AppBarMenuItem } from "./AppBar.types";

/** Adapts a `MenuAction` tree and its selection handler to `AppBar` menu items. */
export function appBarMenuItemsFromActions(
  actions: ReadonlyArray<MenuAction>,
  onSelect: (id: string) => void,
): AppBarMenuItem[] {
  return actions.map((action, index) => {
    const id = action.id ?? String(index);
    return action.subactions?.length
      ? {
          id,
          title: action.title,
          icon: action.image,
          items: appBarMenuItemsFromActions(action.subactions, onSelect),
        }
      : {
          id,
          title: action.title,
          subtitle: action.subtitle,
          icon: action.image,
          iconColor: action.imageColor,
          selected: action.state === "on",
          disabled: action.attributes?.disabled,
          onPress: () => onSelect(id),
        };
  });
}

/** Adapts `AppBar` menu items to a `Menu`'s actions; `findAppBarMenuItem` resolves a selection. */
export function menuActionsFromAppBarItems(items: ReadonlyArray<AppBarMenuItem>): MenuAction[] {
  return items.flatMap((item): MenuAction[] =>
    "items" in item
      ? item.inline && !item.title
        ? menuActionsFromAppBarItems(item.items)
        : [
            {
              id: item.id,
              title: item.title ?? "",
              image: item.icon,
              displayInline: item.inline,
              subactions: menuActionsFromAppBarItems(item.items),
            },
          ]
      : [
          {
            id: item.id,
            title: item.title,
            subtitle: item.subtitle,
            image: item.icon,
            imageColor: item.iconColor,
            state: item.selected ? "on" : undefined,
            attributes:
              item.disabled || item.destructive
                ? { disabled: item.disabled, destructive: item.destructive }
                : undefined,
          },
        ],
  );
}

export function findAppBarMenuItem(
  items: ReadonlyArray<AppBarMenuItem>,
  id: string,
): Extract<AppBarMenuItem, { readonly onPress: () => void }> | undefined {
  for (const item of items) {
    if ("items" in item) {
      const action = findAppBarMenuItem(item.items, id);
      if (action) return action;
    } else if (item.id === id) {
      return item;
    }
  }
  return undefined;
}

type ToolbarElementProps = {
  readonly children?: ReactNode;
  readonly title?: string;
  readonly inline?: boolean;
  readonly subtitle?: string;
  readonly isOn?: boolean;
  readonly disabled?: boolean;
  readonly destructive?: boolean;
  readonly onPress?: () => void;
};

/** `Toolbar.Menu` and `Toolbar.MenuAction`, matched by identity: release builds rename functions. */
export interface ToolbarMenuTypes {
  readonly menu: unknown;
  readonly action: unknown;
}

const textOf = (children: ReactNode) =>
  Children.toArray(children)
    .filter((child) => typeof child === "string" || typeof child === "number")
    .join("");

/**
 * Reads the iOS toolbar's menu elements as `AppBar` menu items, for Android's own bar. Android's
 * menu has no inline sections, so an inline menu's items join its parent's.
 */
export function appBarMenuItemsFromToolbar(
  children: ReactNode,
  types: ToolbarMenuTypes,
  prefix = "",
): AppBarMenuItem[] {
  const items: AppBarMenuItem[] = [];
  let index = 0;
  const visit = (node: ReactNode) =>
    Children.forEach(node, (child) => {
      if (!isValidElement<ToolbarElementProps>(child)) return;
      const { props } = child;
      const id = `${prefix}${index++}`;
      if (child.type === types.action) {
        items.push({
          id,
          title: textOf(props.children),
          subtitle: props.subtitle,
          selected: props.isOn === true,
          disabled: props.disabled,
          destructive: props.destructive,
          onPress: props.onPress ?? (() => undefined),
        });
      } else if (child.type === types.menu && props.inline) {
        visit(props.children);
      } else if (child.type === types.menu) {
        items.push({
          id,
          title: props.title,
          items: appBarMenuItemsFromToolbar(props.children, types, `${id}.`),
        });
      } else {
        visit(props.children);
      }
    });
  visit(children);
  return items;
}
