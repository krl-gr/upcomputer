import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { trackedPress, uiTapReporter } from "../../features/observability/uiAnalytics";
import type { AppBarMenu, AppBarMenuItem, AppBarProps } from "./AppBar.types";
import { namedAppBarMenus, withTrackedAppBarMenus } from "./appBarAnalytics";
import { longPressMenuTrigger } from "./menuTriggerAnalytics";

let clock = Date.UTC(2026, 0, 1);
let sent: string[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  uiTapReporter.setSender((event) => sent.push(`${event.role} ${event.target}`));
});

afterEach(() => {
  uiTapReporter.setSender(null);
  vi.useRealTimers();
});

/** Each tap lands well apart, so the reporter never folds a repeat and the test sees every one. */
function tap(press: (() => void) | undefined) {
  clock += 120_000;
  vi.setSystemTime(clock);
  press?.();
}

describe("trackedPress", () => {
  it("counts a tap once and still runs the press", () => {
    const pressed: string[] = [];
    tap(trackedPress("button", "connections.reconnect", () => pressed.push("reconnect")));
    expect(sent).toEqual(["button connections.reconnect"]);
    expect(pressed).toEqual(["reconnect"]);
  });

  it("counts an unnamed control as untracked", () => {
    tap(trackedPress("button", undefined, () => undefined));
    expect(sent).toEqual(["button untracked"]);
  });

  it("counts nothing for a null track, whose parent counts the tap", () => {
    const press = () => undefined;
    expect(trackedPress("button", null, press)).toBe(press);
    tap(trackedPress("button", null, press));
    expect(sent).toEqual([]);
  });

  it("keeps an absent press absent", () => {
    expect(trackedPress("button", "composer.send", undefined)).toBeUndefined();
  });
});

describe("longPressMenuTrigger", () => {
  it("stops a named trigger's own count and counts it once when its press runs", () => {
    const pressed: string[] = [];
    const trigger = longPressMenuTrigger({
      track: "sidebar.thread",
      onPress: () => pressed.push("open"),
    });
    expect(trigger.props).toEqual({ track: null });

    // The clone's own control wraps the press Menu gives it with `track: null`.
    const controlPress = trackedPress("button", trigger.props.track, () => trigger.onPress?.());
    tap(controlPress);
    expect(sent).toEqual(["button sidebar.thread"]);
    expect(pressed).toEqual(["open"]);
  });

  it("counts nothing when Menu drops the press because it opened the menu", () => {
    const trigger = longPressMenuTrigger({ track: "composer.send", onPress: () => undefined });
    // A long press that opened the menu: the control fires, Menu returns before the press.
    tap(trackedPress("button", trigger.props.track, () => undefined));
    expect(sent).toEqual([]);
  });

  it("leaves an unnamed trigger as it is", () => {
    const press = () => undefined;
    const trigger = longPressMenuTrigger({ onPress: press });
    expect(trigger).toEqual({ props: {}, onPress: press });
    tap(trigger.onPress);
    expect(sent).toEqual([]);
  });
});

/** Presses every choice in a menu, submenus and inline sections included, in order. */
function pressAll(items: ReadonlyArray<AppBarMenuItem>) {
  for (const item of items) {
    if ("items" in item) pressAll(item.items);
    else tap(item.onPress);
  }
}

describe("withTrackedAppBarMenus", () => {
  const pressed: string[] = [];
  const choice = (id: string): AppBarMenuItem => ({
    id,
    title: id,
    onPress: () => pressed.push(id),
  });
  const bar: AppBarProps = {
    title: "Thread",
    titleMenu: {
      items: [choice("rename"), choice("pin")],
      paneWidth: 320,
      track: "thread.title_menu",
    },
    menus: [
      {
        title: "Actions",
        icon: "ellipsis",
        track: "thread.actions_menu",
        items: [
          choice("archive"),
          {
            id: "git",
            title: "Git",
            items: [choice("commit"), { id: "s", inline: true, items: [choice("push")] }],
          },
        ],
      },
      { title: "Unnamed", icon: "ellipsis", items: [choice("other")] },
    ],
    actions: [
      {
        accessibilityLabel: "Files",
        icon: "folder",
        track: "thread.files",
        onPress: () => pressed.push("files"),
      },
    ],
  };

  beforeEach(() => {
    pressed.length = 0;
  });

  it("counts each choice once as a menuitem under its menu's name, nested choices too", () => {
    const tracked = withTrackedAppBarMenus(bar);
    pressAll(tracked.titleMenu!.items);
    for (const menu of tracked.menus ?? []) pressAll(menu.items);

    expect(pressed).toEqual(["rename", "pin", "archive", "commit", "push", "other"]);
    expect(sent).toEqual([
      "menuitem thread.title_menu",
      "menuitem thread.title_menu",
      "menuitem thread.actions_menu",
      "menuitem thread.actions_menu",
      "menuitem thread.actions_menu",
      "menuitem untracked",
    ]);
  });

  it("leaves the buttons to report themselves unless asked", () => {
    tap(withTrackedAppBarMenus(bar).actions?.[0]?.onPress);
    expect(sent).toEqual([]);
    tap(withTrackedAppBarMenus(bar, { actions: true }).actions?.[0]?.onPress);
    expect(sent).toEqual(["button thread.files"]);
    expect(pressed).toEqual(["files", "files"]);
  });

  it("keeps a bar without menus as it is", () => {
    const plain = withTrackedAppBarMenus<AppBarProps>({ title: "Settings" });
    expect(plain.titleMenu).toBeUndefined();
    expect(plain.menus).toBeUndefined();
  });
});

describe("namedAppBarMenus", () => {
  it("names the menus that exist and leaves out the rest", () => {
    const menu = (title: string): AppBarMenu => ({ title, icon: "ellipsis", items: [] });
    expect(
      namedAppBarMenus([
        [menu("Actions"), "thread.actions_menu"],
        [null, "thread.git_menu"],
        [undefined, "thread.other_menu"],
        [menu("Terminal"), "thread.terminal_menu"],
      ]).map((named) => [named.title, named.track]),
    ).toEqual([
      ["Actions", "thread.actions_menu"],
      ["Terminal", "thread.terminal_menu"],
    ]);
  });
});
