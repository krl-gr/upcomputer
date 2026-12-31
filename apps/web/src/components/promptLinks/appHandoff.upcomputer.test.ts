import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { watchAppHandoff } from "./appHandoff";

const LEAVE_EVENTS = ["blur", "pagehide", "visibilitychange"] as const;

function setup() {
  const page = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    hasFocus: (): boolean => true,
  });
  const win = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", win);
  const onOutcome = vi.fn();
  const leave = (type: (typeof LEAVE_EVENTS)[number]) => {
    if (type === "visibilitychange") page.visibilityState = "hidden";
    (type === "visibilitychange" ? page : win).dispatchEvent(new Event(type));
  };
  return { page, leave, onOutcome, stop: watchAppHandoff(onOutcome) };
}

describe("watchAppHandoff", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each(LEAVE_EVENTS)("reports only that the page was left on an early %s", (type) => {
    const { leave, onOutcome } = setup();
    leave(type);
    vi.runAllTimers();
    expect(onOutcome.mock.calls).toEqual([["left"]]);
  });

  it.each(LEAVE_EVENTS)("takes back an app that did not open on a late %s", (type) => {
    const { leave, onOutcome } = setup();
    vi.runAllTimers();
    expect(onOutcome.mock.calls).toEqual([["not-opened"]]);
    leave(type);
    expect(onOutcome.mock.calls).toEqual([["not-opened"], ["left"]]);
  });

  it("does not blame the app when the page never had focus", () => {
    const { page, onOutcome } = setup();
    page.hasFocus = () => false;
    vi.runAllTimers();
    expect(onOutcome.mock.calls).toEqual([["left"]]);
  });

  it("stays silent after it is stopped", () => {
    const { leave, onOutcome, stop } = setup();
    stop();
    leave("blur");
    vi.runAllTimers();
    expect(onOutcome).not.toHaveBeenCalled();
  });
});
