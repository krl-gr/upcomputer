import type { ThemeAppearance } from "@t3tools/shared/themePalettes";

import {
  getRenderedAppearance,
  refreshTheme,
  subscribeRenderedAppearance,
} from "../../hooks/useTheme";
import { observeResize } from "../../lib/observeResize";
import { setSeasonalPalettes } from "../../themePalette";
import {
  currentNewYearStage,
  newYearComposers,
  type NewYearScene,
  subscribeNewYearSend,
  subscribeNewYearStage,
} from "../newYearTheme";
import { addComposerSnow, type ComposerSnow } from "./composerSnow";
import { clamp, grainTile, layer, sceneCanvas, stillNoiseTile } from "./draw";
import { mountDusk } from "./duskScene";
import { watchIdle } from "./idleWatch";
import "./newYear.css";
import { mountNightTrain, newTrainJourney } from "./nightTrainScene";
import { COMPOSER_SNOW, NEW_YEAR_PALETTES } from "./palettes";
import { SCENE_HEIGHT, SCENE_WIDTH } from "./sceneContext";

/** The middle of the page area in the pictures, which leave room for the sidebar. */
const FOCUS_X = 848;
/** Snow this slow reads the same at half the usual frame rate, for half the work. */
const FRAME_MS = 1000 / 30;
const QUIET_FRAME_MS = 100;
const BURST_MS = 3200;
const CROSS_FADE_MS = 700;
/** A picture that is slow to decode does not hold up the change of light longer than this. */
const DECODE_WAIT_MS = 1500;
/** The scene stands still after this long without a touch, and moves again at the next one. */
const IDLE_MS = 60_000;
/** It slows down to its stop, and speeds up from there, so nothing jerks. */
const SLOW_DOWN_SECONDS = 2;
const SPEED_UP_SECONDS = 0.4;
const ROOT_VARIABLES = [
  "--new-year-sidebar-image",
  "--new-year-scene-size",
  "--new-year-scene-position",
];

export interface NewYearLook {
  readonly setScene: (scene: NewYearScene) => void;
  readonly stop: () => void;
}

interface MountedScene {
  readonly key: string;
  readonly element: HTMLElement;
  readonly ready: Promise<unknown>;
  readonly draw: (t: number) => void;
  readonly quietFrames: ReadonlyArray<(step: number) => void>;
  readonly react: () => void;
  readonly pictures: ReadonlyArray<HTMLImageElement>;
}

/** The scene, small and blurred, for the sidebar: a live blur would run again on every frame. */
function sidebarImage(pictures: ReadonlyArray<HTMLImageElement>): string | null {
  const [backdrop] = pictures;
  if (!backdrop?.naturalWidth) return null;
  const { canvas, context } = sceneCanvas(360, 225, 1);
  context.filter = "blur(6px)";
  // Past the edges, where the blur would fade to transparent.
  context.drawImage(backdrop, -9, -9, 378, 243);
  return canvas.toDataURL("image/jpeg", 0.9);
}

/** Paints the New Year palette and scene until `stop`, which gives the app its own look back. */
export function startNewYearLook(initial: NewYearScene): NewYearLook {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const journey = newTrainJourney();
  const snow = new Map<HTMLElement, ComposerSnow>();

  const host = document.createElement("div");
  host.className = "new-year-scene";
  host.ariaHidden = "true";
  const scenes = layer(host, "inset:0");
  const headlineShade = layer(host, "inset:0");
  headlineShade.className = "new-year-shade";
  const veil = layer(host, "inset:0");
  veil.className = "new-year-veil";
  const stillNoise = layer(host, "inset:0");
  stillNoise.className = "new-year-noise";
  document.body.prepend(host);

  let scene = initial;
  let mounted: MountedScene | null = null;
  let density = 0;
  let time = 6;
  /** How fast `time` runs: 1 while the scene moves, 0 once it stands still. */
  let pace = 1;
  let lastFrame = 0;
  let frame = 0;
  let quietTimer = 0;
  let fadeTimer = 0;
  /** Until when a chat keeps moving: while it fades in, and while it answers a sent message. */
  let liveUntil = 0;
  let burstUntil = 0;
  let area: HTMLElement | null = null;
  let stopped = false;

  const appearance = (): ThemeAppearance => getRenderedAppearance();

  const placeScene = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const box = area?.getBoundingClientRect() ?? { left: 0, top: 0, width, height };
    const scale = Math.max(width / SCENE_WIDTH, height / SCENE_HEIGHT);
    const left = clamp(box.left + box.width / 2 - FOCUS_X * scale, width - SCENE_WIDTH * scale, 0);
    // The ground stays in view; a wide window crops the sky.
    const top = height - SCENE_HEIGHT * scale;
    // Windows keeps a few pixels at the window's right edge free for resizing it. The picture has
    // no controls, so it covers them too, unless the right panel is between it and them.
    const appBox = document.getElementById("root");
    const inset = appBox ? Number.parseFloat(getComputedStyle(appBox).paddingRight) || 0 : 0;
    const beside = width - box.left - box.width;
    const reachesEdge = !currentNewYearStage()?.besidePanel && beside > 0 && beside <= inset;
    const shownWidth = reachesEdge ? width - box.left : box.width;
    host.style.left = `${box.left}px`;
    host.style.top = `${box.top}px`;
    host.style.width = `${shownWidth}px`;
    host.style.height = `${box.height}px`;
    host.style.setProperty(
      "--new-year-space",
      `translate(${left - box.left}px,${top - box.top}px) scale(${scale})`,
    );
    root.style.setProperty("--new-year-scene-size", `${SCENE_WIDTH * scale}px`);
    root.style.setProperty("--new-year-scene-position", `${left}px ${top}px`);
    return clamp(scale * (window.devicePixelRatio || 1), 0.75, 2);
  };

  const buildScene = (key: string, light: ThemeAppearance): MountedScene => {
    const element = layer(scenes, "inset:0");
    const space = layer(
      element,
      `left:0;top:0;width:${SCENE_WIDTH}px;height:${SCENE_HEIGHT}px;overflow:hidden;transform-origin:0 0;transform:var(--new-year-space)`,
    );
    const { canvas, context } = sceneCanvas(SCENE_WIDTH, SCENE_HEIGHT, density);
    canvas.style.cssText = `position:absolute;left:0;top:0;width:${SCENE_WIDTH}px;height:${SCENE_HEIGHT}px`;
    const frames: Array<(t: number) => void> = [];
    const quietFrames: Array<(step: number) => void> = [];
    const reactions: Array<() => void> = [];
    const target = {
      space,
      canvas: context,
      onFrame: (draw: (t: number) => void) => void frames.push(draw),
      onQuietFrame: (draw: (step: number) => void) => void quietFrames.push(draw),
      onSend: (react: () => void) => void reactions.push(react),
      // Without a page to show on, it is ready for the last one, which may open again.
      view: () => currentNewYearStage()?.view ?? (host.dataset.view === "chat" ? "chat" : "hero"),
    };
    if (scene === "dusk") mountDusk(target, light);
    else mountNightTrain(target, light, journey);
    const tile = window.devicePixelRatio > 1.4 ? 2 : 1;
    layer(
      space,
      `inset:0;background:url(${grainTile(tile)}) 0 0/${640 / tile}px;mix-blend-mode:overlay;opacity:${light === "dark" ? 0.1 : 0.08}`,
    );
    space.append(canvas);
    const pictures = [...space.querySelectorAll("img")];
    const draw = (t: number) => {
      context.clearRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
      for (const each of frames) each(t);
    };
    draw(time);
    return {
      key,
      element,
      pictures,
      draw,
      quietFrames,
      react: () => {
        for (const each of reactions) each();
      },
      ready: Promise.race([
        Promise.all(pictures.map((picture) => picture.decode().catch(() => undefined))),
        new Promise((resolve) => setTimeout(resolve, DECODE_WAIT_MS)),
      ]),
    };
  };

  const showScene = ({ fade }: { readonly fade: boolean }) => {
    const light = appearance();
    const key = `${scene}-${light}`;
    if (mounted?.key === key && fade) return;
    const previous = mounted;
    const next = buildScene(key, light);
    mounted = next;
    host.dataset.scene = key;
    stillNoise.style.background = `url(${stillNoiseTile()}) 0 0/${window.devicePixelRatio > 1.4 ? 128 : 256}px`;
    for (const each of snow.values()) each.setLook(COMPOSER_SNOW[scene][light]);
    const dropOlder = () => {
      while (scenes.firstElementChild && scenes.firstElementChild !== next.element) {
        scenes.firstElementChild.remove();
      }
    };
    const animated = fade && previous !== null && !reducedMotion.matches;
    next.element.style.opacity = "0";
    void next.ready.then(() => {
      if (stopped || mounted !== next) {
        if (mounted !== next) next.element.remove();
        return;
      }
      const image = sidebarImage(next.pictures);
      if (image) root.style.setProperty("--new-year-sidebar-image", `url(${image})`);
      if (animated) next.element.style.transition = `opacity ${CROSS_FADE_MS}ms ease`;
      next.element.style.opacity = "1";
      clearTimeout(fadeTimer);
      fadeTimer = window.setTimeout(dropOlder, animated ? CROSS_FADE_MS + 40 : 0);
    });
  };

  const tick = (now: number) => {
    frame = 0;
    if (!shouldMove(now)) {
      updateMotion();
      return;
    }
    frame = requestAnimationFrame(tick);
    // A turn a little early still counts, or jitter on a 60 Hz display would drop it to 20.
    if (now < burstUntil || now - lastFrame >= FRAME_MS - 4) {
      const step = Math.min(0.1, (now - lastFrame) / 1000);
      const rests = idle.isIdle() && now >= liveUntil;
      pace = clamp(pace + (rests ? -step / SLOW_DOWN_SECONDS : step / SPEED_UP_SECONDS));
      time += step * pace;
      lastFrame = now;
      mounted?.draw(time);
    }
  };
  const isWatched = () =>
    !stopped &&
    currentNewYearStage() !== null &&
    !reducedMotion.matches &&
    !document.hidden &&
    document.hasFocus();
  const shouldMove = (now: number) =>
    isWatched() &&
    // Behind messages the scene is too faint for its motion to show, so it stands still.
    (now < liveUntil || (currentNewYearStage()?.view === "hero" && !(idle.isIdle() && pace === 0)));
  const drawQuietly = () => {
    for (const each of mounted?.quietFrames ?? []) each(QUIET_FRAME_MS / 1000);
  };
  const updateMotion = () => {
    const moves = shouldMove(performance.now());
    const quiet =
      !moves &&
      isWatched() &&
      currentNewYearStage()?.view === "chat" &&
      (mounted?.quietFrames.length ?? 0) > 0;
    host.dataset.motion = reducedMotion.matches
      ? "still"
      : moves
        ? "running"
        : quiet
          ? "quiet"
          : "paused";
    clearInterval(quietTimer);
    if (quiet) quietTimer = window.setInterval(drawQuietly, QUIET_FRAME_MS);
    if (moves && frame === 0) {
      lastFrame = performance.now();
      frame = requestAnimationFrame(tick);
    } else if (!moves && frame !== 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const idle = watchIdle(IDLE_MS, () => {
    if (idle.isIdle()) for (const each of snow.values()) each.finish();
    updateMotion();
  });
  const onFocus = () => {
    idle.note();
    updateMotion();
  };

  const syncComposers = () => {
    const composers = newYearComposers();
    for (const [element, each] of snow) {
      if (composers.has(element)) continue;
      each.remove();
      snow.delete(element);
    }
    for (const element of composers) {
      if (!snow.has(element)) {
        snow.set(element, addComposerSnow(element, COMPOSER_SNOW[scene][appearance()]));
      }
    }
  };

  let stopWatchingArea = () => {};
  const onStage = () => {
    const stage = currentNewYearStage();
    if (stage?.area !== area) {
      stopWatchingArea();
      area = stage?.area ?? null;
      stopWatchingArea = area ? observeResize(area, () => onResize()) : () => {};
    }
    placeScene();
    if (stage) {
      const changed = host.dataset.view !== stage.view;
      host.dataset.view = stage.view;
      if (changed) {
        liveUntil = performance.now() + 1200;
        // Also while nothing moves, or a scene in the background would keep the other view's place.
        mounted?.draw(time);
      }
    }
    host.hidden = stage === null;
    syncComposers();
    updateMotion();
  };

  let resizeTimer = 0;
  const onResize = () => {
    const wanted = placeScene();
    clearTimeout(resizeTimer);
    // The canvas keeps its pixels while the window is dragged and gets sharp again after.
    if (Math.abs(wanted - density) / density > 0.1) {
      resizeTimer = window.setTimeout(() => {
        density = wanted;
        showScene({ fade: false });
      }, 200);
    }
  };
  const onSend = () => {
    if (reducedMotion.matches) return;
    const now = performance.now();
    idle.note();
    burstUntil = liveUntil = now + BURST_MS;
    mounted?.react();
    for (const each of snow.values()) each.shake();
    updateMotion();
  };
  const onReducedMotion = () => {
    mounted?.draw(time);
    updateMotion();
  };

  const paint = () => {
    setSeasonalPalettes(NEW_YEAR_PALETTES[scene]);
    refreshTheme({ preservePreview: true });
  };

  density = placeScene();
  paint();
  showScene({ fade: true });
  onStage();

  const unsubscribe = [
    subscribeRenderedAppearance(() => showScene({ fade: true })),
    subscribeNewYearStage(onStage),
    subscribeNewYearSend(onSend),
  ];
  window.addEventListener("resize", onResize);
  window.addEventListener("focus", onFocus);
  window.addEventListener("blur", updateMotion);
  document.addEventListener("visibilitychange", updateMotion);
  reducedMotion.addEventListener("change", onReducedMotion);

  return {
    setScene: (next) => {
      if (next === scene) return;
      scene = next;
      paint();
      showScene({ fade: true });
      updateMotion();
    },
    stop: () => {
      stopped = true;
      for (const each of unsubscribe) each();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("blur", updateMotion);
      document.removeEventListener("visibilitychange", updateMotion);
      reducedMotion.removeEventListener("change", onReducedMotion);
      idle.stop();
      stopWatchingArea();
      cancelAnimationFrame(frame);
      clearInterval(quietTimer);
      clearTimeout(resizeTimer);
      clearTimeout(fadeTimer);
      for (const each of snow.values()) each.remove();
      snow.clear();
      host.remove();
      for (const name of ROOT_VARIABLES) root.style.removeProperty(name);
      setSeasonalPalettes(null);
      refreshTheme({ preservePreview: true });
    },
  };
}
