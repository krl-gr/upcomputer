import { describe, expect, it } from "vite-plus/test";

import { MOBILE_THEME_IDS, themeColorContrastRatio } from "../../../lib/mobileTheme";
import { getMobileThemeRuntimeVariables } from "../../../lib/mobileThemeVariables";
import { pageSelectedRowColor, sidebarSelectedRowColor } from "./sidebarSelectedRowColor";

describe("sidebarSelectedRowColor", () => {
  it("keeps a light theme's light selection light on the drawer instead of turning it grey", () => {
    const variables = getMobileThemeRuntimeVariables("t3-chat", "light", "ios");
    const selected = sidebarSelectedRowColor("t3-chat", "light", variables);
    const drawer = variables["--color-drawer"];
    const luminance = (color: string) => themeColorContrastRatio(color, "#000000");
    expect(luminance(selected)).toBeGreaterThan(luminance(drawer));
    expect(themeColorContrastRatio(selected, drawer)).toBeGreaterThanOrEqual(1.2);
  });

  it.each(MOBILE_THEME_IDS.filter((id) => id !== "material-you"))(
    "leaves %s on its runtime selection",
    (themeId) => {
      for (const appearance of ["light", "dark"] as const) {
        if (themeId === "t3-chat" && appearance === "light") continue;
        const variables = getMobileThemeRuntimeVariables(themeId, appearance, "ios");
        expect(sidebarSelectedRowColor(themeId, appearance, variables)).toBe(
          variables["--color-thread-selected"],
        );
      }
    },
  );
});

describe("pageSelectedRowColor", () => {
  it("tints t3-chat light's grey selection on the page as visibly as the grey was", () => {
    const variables = getMobileThemeRuntimeVariables("t3-chat", "light", "ios");
    const page = variables["--color-screen"];
    const grey = variables["--color-thread-selected"];
    const selected = pageSelectedRowColor("t3-chat", variables);
    expect(selected).toBeDefined();
    const [red, green, blue] = [1, 3, 5].map((at) =>
      Number.parseInt(selected!.slice(at, at + 2), 16),
    );
    expect(Math.max(red!, green!, blue!) - Math.min(red!, green!, blue!)).toBeGreaterThanOrEqual(8);
    expect(themeColorContrastRatio(selected!, page)).toBeGreaterThanOrEqual(
      themeColorContrastRatio(grey, page),
    );
    expect(themeColorContrastRatio(variables["--color-foreground"], selected!)).toBeGreaterThan(
      4.5,
    );
    expect(
      themeColorContrastRatio(variables["--color-thread-selected-foreground"], selected!),
    ).toBeGreaterThan(4.5);
  });

  it.each(MOBILE_THEME_IDS)("leaves %s on its runtime selection otherwise", (themeId) => {
    for (const appearance of ["light", "dark"] as const) {
      if (themeId === "t3-chat" && appearance === "light") continue;
      const variables = getMobileThemeRuntimeVariables(themeId, appearance, "ios");
      expect(pageSelectedRowColor(themeId, variables)).toBeUndefined();
    }
  });
});
