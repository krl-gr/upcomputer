import type { MenuAction } from "@react-native-menu/menu";
import { describe, expect, it, vi } from "vite-plus/test";

import { createElement, Fragment } from "react";

import {
  appBarMenuItemsFromActions,
  appBarMenuItemsFromToolbar,
  findAppBarMenuItem,
  menuActionsFromAppBarItems,
} from "./menuActionItems";

describe("appBarMenuItemsFromActions", () => {
  it("round-trips a filter menu through AppBar items back to menu actions", () => {
    const actions: MenuAction[] = [
      {
        id: "labels",
        title: "Labels",
        subactions: [
          {
            id: "label:bug",
            title: "bug",
            image: "circle.fill",
            imageColor: "#d73a4a",
            state: "on",
          },
          { id: "label:docs", title: "docs", subtitle: "3 open", state: "off" },
        ],
      },
    ];
    const onSelect = vi.fn();

    const items = appBarMenuItemsFromActions(actions, onSelect);

    expect(menuActionsFromAppBarItems(items)).toEqual([
      {
        id: "labels",
        title: "Labels",
        image: undefined,
        subactions: [
          {
            id: "label:bug",
            title: "bug",
            subtitle: undefined,
            image: "circle.fill",
            imageColor: "#d73a4a",
            state: "on",
            attributes: undefined,
          },
          {
            id: "label:docs",
            title: "docs",
            subtitle: "3 open",
            image: undefined,
            imageColor: undefined,
            state: undefined,
            attributes: undefined,
          },
        ],
      },
    ]);
    findAppBarMenuItem(items, "label:docs")?.onPress();
    expect(onSelect).toHaveBeenCalledWith("label:docs");
    expect(
      menuActionsFromAppBarItems([{ id: "devices", title: "Devices", inline: true, items: [] }]),
    ).toMatchObject([{ id: "devices", title: "Devices", displayInline: true }]);
  });
});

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
