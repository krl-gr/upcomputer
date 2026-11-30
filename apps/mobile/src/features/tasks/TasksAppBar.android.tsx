import { use } from "react";

import { Toolbar } from "../../components/ui/Toolbar";
import { WorkspaceAppBar } from "../../components/ui/WorkspaceAppBar.android";
import {
  appBarMenuItemsFromToolbar,
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "../../components/ui/menuActionItems";
import { TasksOwnsAppBarContext } from "./tasksAppBarContext";
import type { TasksAppBarProps } from "./TasksAppBar.types";

const TOOLBAR_MENU_TYPES = { menu: Toolbar.Menu, action: Toolbar.MenuAction };

/** The Tasks tab's Material bar: the view's name, + and one menu with the view picker and filters. */
export function TasksAppBar(props: TasksAppBarProps) {
  const ownsBar = use(TasksOwnsAppBarContext);
  if (!ownsBar) return null;
  const items = appBarMenuItemsFromToolbar(props.menu.sections, TOOLBAR_MENU_TYPES);
  return (
    <WorkspaceAppBar
      title={props.title}
      create={props.create}
      filter={{
        accessibilityLabel: props.menu.accessibilityLabel,
        customized: props.menu.applied,
        actions: menuActionsFromAppBarItems(items),
        onSelect: (id) => findAppBarMenuItem(items, id)?.onPress(),
      }}
    />
  );
}
