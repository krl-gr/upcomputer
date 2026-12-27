import type { GestureResponderEvent } from "react-native";
import { describe, expect, it, vi } from "vite-plus/test";

import { watchTaps } from "./panelTaps";

const at = (pageX: number, pageY: number, fingers = 1) =>
  ({
    nativeEvent: { pageX, pageY, touches: Array.from({ length: fingers }) },
  }) as unknown as GestureResponderEvent;

describe("watchTaps", () => {
  it("counts a touch that stays in place, however long it is held", () => {
    const onTap = vi.fn();
    const touch = watchTaps(onTap);
    touch.onTouchStart(at(100, 300));
    touch.onTouchMove(at(103, 304));
    expect(onTap).not.toHaveBeenCalled();
    touch.onTouchEnd();
    expect(onTap).toHaveBeenCalledTimes(1);
  });

  it("does not count a row dragged onto the composer, even back where it was lifted", () => {
    const onTap = vi.fn();
    const touch = watchTaps(onTap);
    touch.onTouchStart(at(100, 300));
    touch.onTouchMove(at(160, 700));
    touch.onTouchMove(at(100, 300));
    touch.onTouchEnd();
    expect(onTap).not.toHaveBeenCalled();
  });

  it("does not count a touch that a scroll or a drag took over", () => {
    const onTap = vi.fn();
    const touch = watchTaps(onTap);
    touch.onTouchStart(at(100, 300));
    touch.onTouchCancel();
    touch.onTouchEnd();
    expect(onTap).not.toHaveBeenCalled();
  });

  it("does not count two fingers, and counts the next tap", () => {
    const onTap = vi.fn();
    const touch = watchTaps(onTap);
    touch.onTouchStart(at(100, 300));
    touch.onTouchStart(at(200, 300, 2));
    touch.onTouchEnd();
    touch.onTouchEnd();
    expect(onTap).not.toHaveBeenCalled();
    touch.onTouchStart(at(100, 300));
    touch.onTouchEnd();
    expect(onTap).toHaveBeenCalledTimes(1);
  });
});
