import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { trackedPress, uiTapReporter } from "../../features/observability/uiAnalytics";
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
