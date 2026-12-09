import { describe, expect, it, vi } from "vite-plus/test";

import { createElement, Fragment } from "react";

import {
  appBarMenuItemsFromToolbar,
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "./menuActionItems";

describe("appBarMenuItemsFromToolbar", () => {
  it("reads toolbar menu elements, flattening inline menus and fragments", () => {
    const Menu = () => null;
    const Action = () => null;
    const pickView = vi.fn();
    const pickProject = vi.fn();
    const children = [
      createElement(
        Menu,
        { key: "views", inline: true, title: "" },
        createElement(Action, { isOn: true, onPress: pickView }, "Worker tasks"),
      ),
      createElement(
        Fragment,
        { key: "filters" },
        createElement(
          Menu,
          { title: "Project" },
          createElement(Action, { isOn: false, onPress: pickProject }, "Site", " v2"),
        ),
        null,
        createElement(Action, { disabled: true }, "Reset"),
      ),
    ];

    const items = appBarMenuItemsFromToolbar(children, { menu: Menu, action: Action });

    expect(menuActionsFromAppBarItems(items)).toMatchObject([
      { title: "Worker tasks", state: "on" },
      { title: "Project", subactions: [{ title: "Site v2", state: undefined }] },
      { title: "Reset", attributes: { disabled: true } },
    ]);
    const project = items[1];
    findAppBarMenuItem(items, project && "items" in project ? project.items[0]!.id : "")?.onPress();
    expect(pickProject).toHaveBeenCalled();
    expect(pickView).not.toHaveBeenCalled();
  });
});
