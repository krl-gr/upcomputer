import {
  flattenThemeColor,
  getMobileThemeVariables,
  themeColorContrastRatio,
  type MobileThemeAppearance,
  type MobileThemeId,
  type MobileThemeVariables,
} from "../../../lib/mobileTheme";

const SELECTED_ON_DRAWER_CONTRAST = 1.2;

/**
 * The selected row on the drawer. The runtime selection reaches its contrast by darkening, which
 * turns a theme's light pill (t3-chat light, like the desktop sidebar's) grey; lighten it instead
 * when the theme's own selection is lighter than the drawer and white can reach that contrast.
 */
export function sidebarSelectedRowColor(
  themeId: MobileThemeId,
  appearance: MobileThemeAppearance,
  colors: MobileThemeVariables,
): string {
  const runtime = colors["--color-thread-selected"];
  if (themeId === "material-you") return runtime;
  const drawer = flattenThemeColor(colors["--color-drawer"], colors["--color-screen"]);
  const base = flattenThemeColor(
    getMobileThemeVariables(themeId, appearance)["--color-thread-selected"],
    drawer,
  );
  const lighter =
    themeColorContrastRatio(base, "#000000") > themeColorContrastRatio(drawer, "#000000");
  if (!lighter || themeColorContrastRatio("#ffffff", drawer) < SELECTED_ON_DRAWER_CONTRAST) {
    return runtime;
  }
  if (themeColorContrastRatio(base, drawer) >= SELECTED_ON_DRAWER_CONTRAST) return base;
  const lightened = (amount: number) => flattenThemeColor(`rgba(255, 255, 255, ${amount})`, base);
  let lower = 0;
  let upper = 1;
  for (let index = 0; index < 12; index += 1) {
    const amount = (lower + upper) / 2;
    if (themeColorContrastRatio(lightened(amount), drawer) >= SELECTED_ON_DRAWER_CONTRAST) {
      upper = amount;
    } else {
      lower = amount;
    }
  }
  return lightened(upper);
}
