import { describe, expect, it } from "vite-plus/test";

import { upIconOfAndroidSymbol } from "./upAndroidSymbol";

describe("upIconOfAndroidSymbol", () => {
  it("draws the iPhone's SF Symbols with the closest iconmcp icon", () => {
    expect(upIconOfAndroidSymbol("paintbrush")).toBe("brush");
    expect(upIconOfAndroidSymbol("bubble.left.and.bubble.right")).toBe("messages");
    expect(upIconOfAndroidSymbol("square.on.circle")).toBe("shapes");
  });

  it("leaves Tabler glyphs, new upstream symbols and object keys to AppSymbol", () => {
    expect(upIconOfAndroidSymbol("git.commit")).toBeNull();
    expect(upIconOfAndroidSymbol("xmark.circle.fill")).toBeNull();
    expect(upIconOfAndroidSymbol("some.future.symbol")).toBeNull();
    expect(upIconOfAndroidSymbol("constructor")).toBeNull();
  });
});
