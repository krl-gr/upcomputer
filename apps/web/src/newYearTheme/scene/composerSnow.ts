import { observeResize } from "../../lib/observeResize";
import { clamp, lerp, makeNoise, rng, sceneCanvas, smooth, TAU } from "./draw";

export interface SnowLook {
  readonly seed: number;
  /** From the top of the drift down. */
  readonly colors: readonly [string, string, string];
  /** Lamplight on the snow: where, how wide, and its color. */
  readonly warm?: readonly [x: number, radius: number, color: string];
}

const ABOVE = 22;
const HEIGHT = 74;
const SIDE = 20;
const SHAKE_SECONDS = 1.6;
const REGROW_SECONDS = 75;
const REGROW_STEP_MS = 500;

export interface ComposerSnow {
  readonly setLook: (look: SnowLook) => void;
  /** Send shakes the snow off; it settles again over the next minute. */
  readonly shake: () => void;
  readonly remove: () => void;
}

/** Snow that lies on the top edge of the composer card in `host`'s parent. */
export function addComposerSnow(host: HTMLElement, initial: SnowLook): ComposerSnow {
  let look = initial;
  let width = 0;
  let radius = 0;
  let drift: number[] = [];
  let noise = makeNoise(look.seed);
  let sentAt = Number.NEGATIVE_INFINITY;
  let frame = 0;
  let timer = 0;
  const random = rng(8);
  const flecks = Array.from({ length: 420 }, () => [random(), random(), random()] as const);
  const falling = Array.from(
    { length: 90 },
    () => [random(), random(), random(), random()] as const,
  );
  const px = Math.min(2, window.devicePixelRatio || 1);
  let surface: ReturnType<typeof sceneCanvas> | null = null;

  /** How far the card's rounded corner sits below its top edge at `x`. */
  const edge = (x: number) => {
    const inset = Math.max(radius - x, x - width + radius, 0);
    return radius - Math.sqrt(Math.max(0, radius ** 2 - inset ** 2));
  };

  const build = () => {
    noise = makeNoise(look.seed);
    drift = Array.from({ length: Math.ceil(width) + 1 }, (_, x) => {
      const ends = smooth(clamp((Math.min(x, width - x) - 9) / 74));
      const mound = smooth(clamp((noise(x / 118 + 3, 1.5, 2) - 0.36) / 0.44));
      const height =
        1.7 + 7.2 * mound + 2.6 * (noise(x / 31, 9, 2) - 0.5) + 1.1 * (noise(x / 7, 7, 2) - 0.5);
      return ends * Math.max(0.5, height);
    });
    surface?.canvas.remove();
    surface = sceneCanvas(width + SIDE * 2, HEIGHT, px);
    surface.canvas.style.cssText = `position:absolute;left:${-SIDE}px;top:${-ABOVE}px;width:${width + SIDE * 2}px;height:${HEIGHT}px`;
    surface.context.translate(SIDE, ABOVE);
    host.append(surface.canvas);
  };

  const paint = () => {
    if (!surface) return;
    const { context } = surface;
    const elapsed = (performance.now() - sentAt) / 1000;
    const depth =
      elapsed < 0.5
        ? lerp(1, 0.12, smooth(elapsed / 0.5))
        : elapsed < REGROW_SECONDS
          ? lerp(0.12, 1, 1 - Math.exp(-(elapsed - 0.5) / 16))
          : 1;
    const height = (x: number) =>
      (drift[Math.min(drift.length - 1, Math.max(0, x | 0))] ?? 0) * depth;
    context.clearRect(-SIDE, -ABOVE, width + SIDE * 2, HEIGHT);
    const shading = context.createLinearGradient(0, -11, 0, 3);
    look.colors.forEach((color, index) => shading.addColorStop(index / 2, color));
    context.fillStyle = shading;
    context.beginPath();
    context.moveTo(3, edge(3) + 1);
    for (let x = 3; x <= width - 3; x += 1) context.lineTo(x, edge(x) - height(x));
    for (let x = width - 3; x >= 3; x -= 2) {
      context.lineTo(x, edge(x) + 0.8 + height(x) * 0.16 * (0.4 + noise(x / 9, 4)));
    }
    context.fill();
    context.fillStyle = look.colors[0];
    for (const [along, above, size] of flecks) {
      const x = 24 + along * (width - 48);
      context.globalAlpha = 0.35 + 0.5 * size;
      context.fillRect(
        x,
        edge(x) - height(x) - 0.5 - above * above * 2.6,
        0.8 + size * 0.7,
        0.8 + size * 0.5,
      );
    }
    context.globalAlpha = 1;
    if (look.warm) {
      const [x, reach, color] = look.warm;
      const warmth = context.createRadialGradient(x, 6, 0, x, 6, reach);
      warmth.addColorStop(0, color);
      warmth.addColorStop(1, "rgba(255,190,130,0)");
      context.globalCompositeOperation = "source-atop";
      context.fillStyle = warmth;
      context.fillRect(-SIDE, -ABOVE, width + SIDE * 2, HEIGHT);
      context.globalCompositeOperation = "source-over";
    }
    if (elapsed < 1.5) {
      context.fillStyle = look.colors[0];
      for (const [along, up, speed, size] of falling) {
        const x = SIDE + along * (width - SIDE * 2);
        const y =
          edge(x) -
          5 -
          up * 10 * Math.sin(clamp(elapsed * 3) * 1.6) +
          60 * elapsed ** 2 * (0.4 + speed);
        if (y > HEIGHT - ABOVE) continue;
        context.globalAlpha = clamp(1.5 - elapsed) * 0.9;
        context.beginPath();
        context.arc(x + (speed - 0.5) * 30 * elapsed, y, 0.6 + size * 1.5, 0, TAU);
        context.fill();
      }
      context.globalAlpha = 1;
    }
  };

  const stopMotion = () => {
    cancelAnimationFrame(frame);
    clearInterval(timer);
  };
  const regrow = () => {
    timer = window.setInterval(() => {
      if (!document.hidden) paint();
      if (performance.now() - sentAt > REGROW_SECONDS * 1000) clearInterval(timer);
    }, REGROW_STEP_MS);
  };
  const fall = () => {
    paint();
    if (performance.now() - sentAt < SHAKE_SECONDS * 1000) frame = requestAnimationFrame(fall);
    else regrow();
  };

  const measure = () => {
    const card = host.parentElement?.querySelector("[data-chat-composer-surface]");
    const nextRadius = card ? Number.parseFloat(getComputedStyle(card).borderTopLeftRadius) : 0;
    const nextWidth = host.offsetWidth;
    if (nextWidth < 80 || (nextWidth === width && nextRadius === radius)) return;
    width = nextWidth;
    radius = Number.isFinite(nextRadius) ? nextRadius : 0;
    build();
    paint();
  };
  const stopWatching = observeResize(host, measure);
  measure();

  return {
    setLook: (next) => {
      if (next === look) return;
      look = next;
      if (width === 0) return;
      build();
      paint();
    },
    shake: () => {
      stopMotion();
      sentAt = performance.now();
      frame = requestAnimationFrame(fall);
    },
    remove: () => {
      stopMotion();
      stopWatching();
      surface?.canvas.remove();
    },
  };
}
