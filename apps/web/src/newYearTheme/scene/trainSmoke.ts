import { clamp, type GradientStops, rng, sceneCanvas, softDot } from "./draw";

/** The mouth of the chimney in the train picture, and in the scene's height. */
const CHIMNEY_X = 51;
const CHIMNEY_Y = 604;
const WIDTH = 150;
const HEIGHT = 124;
/** Where the smoke starts on its own canvas. */
const START_X = 14;
const START_Y = HEIGHT - 6;
const RISE = 92;
const LIFE_SECONDS = 8;

const COLORS: Record<"light" | "dark", GradientStops> = {
  light: [
    [0, "rgba(255,253,250,1)"],
    [0.45, "rgba(255,248,244,.66)"],
    [1, "rgba(252,244,244,0)"],
  ],
  dark: [
    [0, "rgba(232,222,240,.78)"],
    [0.45, "rgba(214,204,234,.36)"],
    [1, "rgba(200,192,228,0)"],
  ],
};

export interface TrainSmoke {
  readonly canvas: HTMLCanvasElement;
  /** `t` is the smoke's own clock, `lean` how fast the air streams past the train. */
  readonly draw: (t: number, lean: number) => void;
  readonly moveTo: (trainX: number) => void;
}

/** A thin wisp from the locomotive's chimney. It bends back while the train rolls. */
export function addTrainSmoke(space: HTMLElement, appearance: "light" | "dark"): TrainSmoke {
  const { canvas, context } = sceneCanvas(WIDTH, HEIGHT, 1);
  canvas.style.cssText = `position:absolute;left:0;top:${CHIMNEY_Y - START_Y}px;width:${WIDTH}px;height:${HEIGHT}px;will-change:transform`;
  space.append(canvas);
  const puff = softDot(48, COLORS[appearance]);
  const random = rng(17);
  const puffs = Array.from({ length: 34 }, (_, index) => ({
    start: index / 34,
    opacity: 0.55 + random() * 0.45,
    offset: random() - 0.5,
  }));
  return {
    canvas,
    draw: (t, lean) => {
      context.clearRect(0, 0, WIDTH, HEIGHT);
      for (const { start, opacity, offset } of puffs) {
        const age = (start + t / LIFE_SECONDS) % 1;
        const size = (9 + 25 * age ** 0.9) * (1 + offset * 0.5);
        const curl = Math.sin(age * 9 - t * 0.5) * age;
        const x =
          START_X +
          14 * age ** 1.25 +
          lean * LIFE_SECONDS * 0.7 * age ** 1.55 +
          curl * 4.5 +
          offset * 9 * age;
        const y =
          START_Y -
          RISE * (1 - lean * 0.024) * (1 - (1 - age) ** (1.2 + lean * 0.05)) +
          curl * lean * 0.45 +
          offset * lean * 0.5 * age;
        context.globalAlpha = clamp(age * 30) * (1 - age) ** 1.7 * opacity;
        context.drawImage(puff, x - size / 2, y - size / 2, size, size);
      }
    },
    moveTo: (trainX) => {
      canvas.style.transform = `translateX(${trainX + CHIMNEY_X - START_X}px)`;
    },
  };
}
