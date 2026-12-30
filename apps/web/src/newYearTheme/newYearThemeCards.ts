import { msg } from "gt-react";

import type { ThemeCardPicture } from "../components/settings/ThemePreviewCircles";
import duskDarkUrl from "./cardArt/dusk-dark.webp?url&no-inline";
import duskLightUrl from "./cardArt/dusk-light.webp?url&no-inline";
import nightTrainDarkUrl from "./cardArt/night-train-dark.webp?url&no-inline";
import nightTrainLightUrl from "./cardArt/night-train-light.webp?url&no-inline";
import type { NewYearScene } from "./newYearTheme";

/**
 * The New Year looks for the themes list. Their pictures are small crops of the scenes, fetched
 * when a card shows, so the list needs nothing from `scene/`.
 */
export const NEW_YEAR_THEME_CARDS = [
  {
    scene: "dusk",
    label: msg({ context: "New Year theme" })`Dusk`,
    previews: [
      { mode: "light", picture: duskLightUrl },
      { mode: "dark", picture: duskDarkUrl },
    ],
  },
  {
    scene: "night-train",
    label: msg({ context: "New Year theme" })`Night Train`,
    previews: [
      { mode: "light", picture: nightTrainLightUrl },
      { mode: "dark", picture: nightTrainDarkUrl },
    ],
  },
] as const satisfies ReadonlyArray<{
  readonly scene: NewYearScene;
  readonly label: unknown;
  readonly previews: ReadonlyArray<ThemeCardPicture>;
}>;
