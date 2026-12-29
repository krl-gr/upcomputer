import type { NewYearView } from "../newYearTheme";

/** The pictures are drawn for a window of this size and scaled to cover the real one. */
export const SCENE_WIDTH = 1440;
export const SCENE_HEIGHT = 900;

export interface SceneContext {
  /** Holds the scene's layers, in scene units. */
  readonly space: HTMLElement;
  /** Everything that is drawn by hand goes on this one canvas, cleared before each frame. */
  readonly canvas: CanvasRenderingContext2D;
  /** `t` is the scene's own clock in seconds, which stands still while the scene does. */
  readonly onFrame: (draw: (t: number) => void) => void;
  /**
   * For the little that goes on behind an open chat while the rest stands still: a few small draws
   * a second, `step` seconds apart. It does not get the frames that `onFrame` gets.
   */
  readonly onQuietFrame: (draw: (step: number) => void) => void;
  readonly onSend: (react: () => void) => void;
  /** What the scene is behind right now. It is drawn once more when this changes. */
  readonly view: () => NewYearView;
}

export function addPicture(
  host: HTMLElement,
  url: string,
  [left, top, width, height]: readonly [number, number, number, number],
  css = "",
): HTMLImageElement {
  const image = document.createElement("img");
  image.alt = "";
  image.decoding = "async";
  image.style.cssText = `position:absolute;max-width:none;left:${left}px;top:${top}px;width:${width}px;height:${height}px;${css}`;
  image.src = url;
  host.append(image);
  return image;
}
