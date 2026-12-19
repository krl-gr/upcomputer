import { createContext } from "react";

/**
 * Android content that runs full bleed under floating controls, as a phone bot chat and its side
 * panel do: no rounded card under a coloured bar, and how far the controls cover its top and
 * bottom. Null everywhere else, where Android keeps its bar in flow. iOS reads the same from its
 * safe area, so it ignores this.
 */
export const ContentUnderBarsContext = createContext<{
  readonly top: number;
  readonly bottom: number;
} | null>(null);
