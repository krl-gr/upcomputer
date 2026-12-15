import { describe, expect, it } from "vite-plus/test";

import { MOBILE_THEME_IDS, themeColorContrastRatio } from "../../../lib/mobileTheme";
import { getMobileThemeRuntimeVariables } from "../../../lib/mobileThemeVariables";
import { sidebarSelectedRowColor } from "./sidebarSelectedRowColor";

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
