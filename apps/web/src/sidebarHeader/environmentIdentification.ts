import type { EnvironmentIdentificationMode } from "@t3tools/contracts/settings";

import { productSurface } from "../product/productFlags";

/*
 * Settings, Appearance, "Environment identification" with the `sidebarHeader`
 * surface: our header shows no brand, so it has no place for upstream's version
 * pill (`SidebarChrome.tsx`). With `upstream` these return what upstream did.
 */

export function showsEnvironmentVersionPill(): boolean {
  return productSurface("sidebarHeader") === "upstream";
}

/** The setting's options, without "Version pill" where the header cannot show it. */
export function withoutHiddenVersionPill<
  Option extends readonly [EnvironmentIdentificationMode, unknown],
>(
  options: ReadonlyArray<Option>,
  showsPill = showsEnvironmentVersionPill(),
): ReadonlyArray<Option> {
  return showsPill ? options : options.filter(([mode]) => mode !== "pill");
}

/** The value Settings shows: a stored "pill" shows as "None", which is what the header draws. */
export function displayedEnvironmentIdentificationMode(
  mode: EnvironmentIdentificationMode,
  showsPill = showsEnvironmentVersionPill(),
): EnvironmentIdentificationMode {
  return mode === "pill" && !showsPill ? "none" : mode;
}
