import { observeResize } from "../../lib/observeResize";
import { clamp, lerp, makeNoise, rng, sceneCanvas, smooth, TAU } from "./draw";

export interface SnowLook {
  readonly seed: number;
  /** From the top of the drift down. */
  readonly colors: readonly [string, string, string];
  /** Brushed snow on its way down, which has to show over the card as well. */
  readonly flake: string;
  /** Lamplight on the snow: where, how wide, and its color. */
  readonly warm?: readonly [x: number, radius: number, color: string];
}

const ABOVE = 22;
const HEIGHT = 74;
const SIDE = 20;
const SHAKE_SECONDS = 1.6;
const SHAKE_OFF_MS = 500;
/** What a sent message leaves of the snow. */
const SHAKEN_DEPTH = 0.12;
/** A spot brushed bare has its first dusting after this, is half back at 17 seconds, whole at 80. */
const DUSTING_SECONDS = 8;
const REGROW_PACE_SECONDS = 16;
const REGROW_STEP_MS = 500;
/** How far around the tip of the cursor the snow goes. */
const BRUSH = 9;
/** The steepest side a brushed gap keeps, in pixels of height per pixel along the edge. */
const STEEPEST = 0.9;
const FLAKE_SECONDS = 1.1;
const MOST_FLAKES = 90;
/** Brushed snow, in square pixels, that comes down as one flake. */
const SNOW_PER_FLAKE = 24;
/** A cursor not heard from for this long may be anywhere, so it brushes no line from there. */
const STROKE_MS = 100;

interface Flake {
  readonly x: number;
  readonly y: number;
  readonly drift: number;
  readonly speed: number;
  readonly size: number;
  readonly startedAt: number;
}

export interface ComposerSnow {
  readonly setLook: (look: SnowLook) => void;
  /** Send shakes the snow off; it settles again over the next minute, as brushed snow does. */
  readonly shake: () => void;
  /** Puts back the last of the snow at once, too little to see after a minute, and stops drawing. */
  readonly finish: () => void;
  readonly remove: () => void;
}

/** How deep the snow at a spot is `seconds` after it was `depth` deep. */
function regrown(depth: number, seconds: number): number {
  const bareFor = Math.max(0, (1 - depth / SHAKEN_DEPTH) * DUSTING_SECONDS);
  if (seconds < bareFor) return depth + (seconds / DUSTING_SECONDS) * SHAKEN_DEPTH;
  const missing = 1 - Math.max(depth, SHAKEN_DEPTH);
  const next = 1 - missing * Math.exp((bareFor - seconds) / REGROW_PACE_SECONDS);
  return next > 0.99 ? 1 : next;
}

/**
 * Snow that lies on the top edge of the composer card in `host`'s parent. The mouse brushes it off;
 * the canvas takes no events, so whatever is under it stays as easy to click as without snow.
 */
export function addComposerSnow(host: HTMLElement, initial: SnowLook): ComposerSnow {
  let look = initial;
  let width = 0;
  let radius = 0;
  let drift: number[] = [];
  /** How much of the drift lies at each pixel now, from 0 to 1. */
  let depth = new Float32Array(0);
  let grownAt = 0;
  let noise = makeNoise(look.seed);
  let sentAt = Number.NEGATIVE_INFINITY;
  let shaking = false;
  let flakes: Flake[] = [];
  let loose = 0;
  let cursor = { x: 0, y: 0, at: Number.NEGATIVE_INFINITY };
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
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const area = host.closest('[data-slot="sidebar-inset"]') ?? document.body;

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
    // A new width or look keeps what is brushed off.
    const before = depth;
    depth = Float32Array.from(
      drift,
      (_, x) => before[Math.floor((x / drift.length) * before.length)] ?? 1,
    );
    surface?.canvas.remove();
    surface = sceneCanvas(width + SIDE * 2, HEIGHT, px);
    surface.canvas.style.cssText = `position:absolute;left:${-SIDE}px;top:${-ABOVE}px;width:${width + SIDE * 2}px;height:${HEIGHT}px`;
    surface.context.translate(SIDE, ABOVE);
    host.append(surface.canvas);
  };

  /** Brings `depth` up to `now`: what Send shook off is gone, and the rest has grown. */
  const settle = (now: number) => {
    if (shaking) {
      const shaken = clamp((now - sentAt) / SHAKE_OFF_MS);
      const most = lerp(1, SHAKEN_DEPTH, smooth(shaken));
      depth = depth.map((each) => Math.min(each, most));
      shaking = shaken < 1;
      grownAt = Math.min(now, sentAt + SHAKE_OFF_MS);
    }
    const seconds = (now - grownAt) / 1000;
    grownAt = now;
    depth = depth.map((each) => regrown(each, seconds));
  };
  const isWhole = () => !shaking && depth.every((each) => each === 1);

  const paint = (now: number) => {
    if (!surface) return;
    const { context } = surface;
    const elapsed = (now - sentAt) / 1000;
    const spot = (x: number) => Math.min(drift.length - 1, Math.max(0, x | 0));
    const height = (x: number) => (drift[spot(x)] ?? 0) * (depth[spot(x)] ?? 0);
    /** From 0 where the edge is brushed bare to 1 where at least a dusting lies. */
    const dusting = (x: number) => clamp((depth[spot(x)] ?? 0) / SHAKEN_DEPTH);
    context.clearRect(-SIDE, -ABOVE, width + SIDE * 2, HEIGHT);
    const shading = context.createLinearGradient(0, -11, 0, 3);
    look.colors.forEach((color, index) => shading.addColorStop(index / 2, color));
    context.fillStyle = shading;
    context.beginPath();
    context.moveTo(3, edge(3) + 1);
    for (let x = 3; x <= width - 3; x += 1) context.lineTo(x, edge(x) - height(x));
    for (let x = width - 3; x >= 3; x -= 2) {
      context.lineTo(x, edge(x) + 0.8 * dusting(x) + height(x) * 0.16 * (0.4 + noise(x / 9, 4)));
    }
    context.fill();
    context.fillStyle = look.colors[0];
    for (const [along, above, size] of flecks) {
      const x = 24 + along * (width - 48);
      context.globalAlpha = (0.35 + 0.5 * size) * dusting(x);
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
    context.fillStyle = look.flake;
    for (const flake of flakes) {
      const age = (now - flake.startedAt) / 1000;
      const y = flake.y - 9 * age + 60 * age ** 2 * (0.4 + flake.speed);
      context.globalAlpha = clamp((FLAKE_SECONDS - age) / 0.5) * 0.9;
      context.beginPath();
      context.arc(flake.x + flake.drift * age, y, 0.6 + flake.size * 1.1, 0, TAU);
      context.fill();
    }
    context.globalAlpha = 1;
  };

  /** Draws each frame while snow falls, then twice a second until all of it is back. */
  const fall = () => {
    const now = performance.now();
    clearInterval(timer);
    settle(now);
    flakes = flakes.filter((flake) => now - flake.startedAt < FLAKE_SECONDS * 1000);
    paint(now);
    const falls = flakes.length > 0 || now - sentAt < SHAKE_SECONDS * 1000;
    frame = falls ? requestAnimationFrame(fall) : 0;
    if (!falls && !isWhole()) timer = window.setInterval(regrow, REGROW_STEP_MS);
  };
  const regrow = () => {
    if (document.hidden) return;
    const now = performance.now();
    settle(now);
    paint(now);
    if (isWhole()) clearInterval(timer);
  };
  const startFall = () => {
    if (frame === 0) frame = requestAnimationFrame(fall);
  };

  /** Leaves at most `most` pixels of snow at `x`. What comes off falls, `push` pixels a second along. */
  const lower = (x: number, most: number, push: number) => {
    const height = drift[x]! * depth[x]!;
    if (height <= most) return false;
    depth[x] = most / drift[x]!;
    loose += height - most;
    for (; loose > SNOW_PER_FLAKE; loose -= SNOW_PER_FLAKE) {
      if (flakes.length >= MOST_FLAKES) continue;
      flakes.push({
        x: x + (random() - 0.5) * 8,
        y: edge(x) - lerp(most, height, random()),
        drift: push * (0.4 + random()) + (random() - 0.5) * 30,
        speed: random(),
        size: random(),
        startedAt: grownAt,
      });
    }
    return true;
  };

  /** Takes off the snow that the round brush touches with its middle at this point. */
  const brush = (middleX: number, middleY: number, push: number) => {
    const from = Math.max(0, Math.ceil(middleX - BRUSH));
    const to = Math.min(depth.length - 1, Math.floor(middleX + BRUSH));
    let touched = false;
    for (let x = from; x <= to; x += 1) {
      const reach = Math.sqrt(BRUSH ** 2 - (x - middleX) ** 2);
      const above = edge(x) - middleY;
      if (above - reach > drift[x]! * depth[x]! || above + reach < 0) continue;
      touched = lower(x, Math.max(0, above - reach), push) || touched;
    }
    if (!touched) return false;
    // The sides slide in until they are no steeper than snow lies.
    const middle = clamp(Math.round(middleX), from, to);
    for (const step of [-1, 1]) {
      for (let x = middle + step; x >= 0 && x < depth.length; x += step) {
        const slid = lower(x, drift[x - step]! * depth[x - step]! + STEEPEST, push);
        if (!slid && (x < from || x > to)) break;
      }
    }
    return true;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    // Over a menu or a dialog the cursor is not on the snow below, and no stroke starts there.
    const covered = !(event.target instanceof Node && area.contains(event.target));
    const last = cursor;
    cursor = {
      x: event.clientX,
      y: event.clientY,
      at: covered ? Number.NEGATIVE_INFINITY : event.timeStamp,
    };
    if (covered || reducedMotion.matches) return;
    const box = host.getBoundingClientRect();
    const start = cursor.at - last.at < STROKE_MS ? last : cursor;
    if (
      box.width === 0 ||
      Math.max(start.y, cursor.y) < box.top - ABOVE ||
      Math.min(start.y, cursor.y) > box.top + radius + BRUSH ||
      Math.max(start.x, cursor.x) < box.left - BRUSH ||
      Math.min(start.x, cursor.x) > box.right + BRUSH
    ) {
      return;
    }
    settle(performance.now());
    const seconds = Math.max(0.008, (cursor.at - start.at) / 1000);
    const push = clamp(((cursor.x - start.x) / seconds) * 0.06, -45, 45);
    const steps = Math.max(1, Math.ceil(Math.hypot(cursor.x - start.x, cursor.y - start.y) / 3));
    let touched = false;
    for (let step = 1; step <= steps; step += 1) {
      const x = lerp(start.x, cursor.x, step / steps) - box.left;
      const y = lerp(start.y, cursor.y, step / steps) - box.top;
      touched = brush(x, y, push) || touched;
    }
    if (touched) startFall();
  };

  const measure = () => {
    const card = host.parentElement?.querySelector("[data-chat-composer-surface]");
    const nextRadius = card ? Number.parseFloat(getComputedStyle(card).borderTopLeftRadius) : 0;
    const nextWidth = host.offsetWidth;
    if (nextWidth < 80 || (nextWidth === width && nextRadius === radius)) return;
    width = nextWidth;
    radius = Number.isFinite(nextRadius) ? nextRadius : 0;
    build();
    paint(performance.now());
  };
  const stopWatching = observeResize(host, measure);
  measure();
  // On the window and only reading: the composer gets every event it would get without snow.
  window.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });

  return {
    setLook: (next) => {
      if (next === look) return;
      look = next;
      if (width === 0) return;
      build();
      paint(performance.now());
    },
    shake: () => {
      settle(performance.now());
      sentAt = performance.now();
      shaking = true;
      startFall();
    },
    finish: () => {
      if (frame !== 0 || isWhole()) return;
      clearInterval(timer);
      depth.fill(1);
      paint(performance.now());
    },
    remove: () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      window.removeEventListener("pointermove", onPointerMove, { capture: true });
      stopWatching();
      surface?.canvas.remove();
    },
  };
}
