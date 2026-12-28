import { describe, expect, it } from "vite-plus/test";

import { NEW_YEAR_PALETTES } from "./palettes";

const channel = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) =>
    channel(Number.parseInt(hex.slice(at, at + 2), 16) / 255),
  );
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

const looks = Object.entries(NEW_YEAR_PALETTES).flatMap(([scene, pair]) =>
  Object.entries(pair).map(([appearance, palette]) => ({ scene, appearance, palette })),
);

describe("New Year palettes", () => {
  it.each(looks)("$scene has a $appearance look of its own", ({ scene, appearance, palette }) => {
    expect(palette.id).toBe(`new-year-${scene}-${appearance}`);
    expect(palette.appearance).toBe(appearance);
  });

  it.each(looks)("$scene $appearance text reads at 4.5:1", ({ palette: { colors } }) => {
    const pairs = {
      text: [colors.text, colors.canvas],
      muted: [colors.textMuted, colors.canvas],
      raised: [colors.textMuted, colors.surfaceRaised],
      message: [colors.messageForeground, colors.messageSurface],
      code: [colors.codeForeground, colors.codeBackground],
      sidebar: [colors.sidebarMutedForeground, colors.sidebar],
      action: [colors.accentForeground, colors.accent],
      error: [colors.errorForeground, colors.canvas],
    } as const;
    for (const [name, [ink, surface]] of Object.entries(pairs)) {
      expect(contrast(ink!, surface!), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});
