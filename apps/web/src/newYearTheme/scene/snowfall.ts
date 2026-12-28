import { clamp, lerp, makeNoise, rng, softDot, TAU } from "./draw";
import { SCENE_HEIGHT, SCENE_WIDTH, type SceneContext } from "./sceneContext";

// Flakes wrap a little outside the picture, so none pops in at an edge.
const FIELD_WIDTH = SCENE_WIDTH + 40;
const FIELD_HEIGHT = SCENE_HEIGHT + 40;

/** Snow as fine dust at different depths, carried by slow gusts. A sent message adds a gust. */
export function addSnowfall(
  scene: SceneContext,
  options: {
    readonly seed: number;
    readonly count: number;
    readonly opacity: number;
    readonly size: number;
  },
): void {
  const random = rng(options.seed);
  const noise = makeNoise(options.seed);
  const sprite = softDot(24, [
    [0, "rgba(255,255,255,1)"],
    [0.4, "rgba(255,255,255,.9)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  const flakes = Array.from({ length: options.count }, () => {
    const depth = random() ** 2.4;
    return {
      x: random() * FIELD_WIDTH,
      y: random() * FIELD_HEIGHT,
      depth,
      size: lerp(1.1, options.size, depth),
      speed: lerp(7, 30, depth),
      opacity: lerp(0.22, options.opacity, random() ** 1.6),
      phase: random() * TAU,
    };
  });
  let clock = 0;
  let sentAt = -9;
  let pushed = 0;
  scene.onSend(() => {
    sentAt = clock;
  });
  scene.onFrame((t) => {
    const elapsed = t - sentAt;
    if (elapsed < 3) pushed += Math.sin((elapsed / 3) * Math.PI) * 26 * clamp(t - clock, 0, 0.1);
    clock = t;
    const gust = (noise(t * 0.07, 2, 2) - 0.5) * 46;
    const { canvas } = scene;
    for (const flake of flakes) {
      const x =
        flake.x +
        pushed * (0.4 + flake.depth) +
        (gust + t * 3) * (0.3 + flake.depth) +
        Math.sin(t * 0.35 + flake.phase) * 7 * (0.4 + flake.depth);
      const y = (flake.y + t * flake.speed) % FIELD_HEIGHT;
      canvas.globalAlpha = flake.opacity;
      canvas.drawImage(
        sprite,
        (((x % FIELD_WIDTH) + FIELD_WIDTH) % FIELD_WIDTH) - 20,
        y - 20,
        flake.size,
        flake.size,
      );
    }
    canvas.globalAlpha = 1;
  });
}
