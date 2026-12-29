import nightFoxUrl from "./art/fox-night.webp?url";
import dayFoxUrl from "./art/fox.webp?url";
import dayFrontUrl from "./art/grove-front.webp?url";
import nightFrontUrl from "./art/grove-night-front.webp?url";
import nightGlowUrl from "./art/grove-night-glow.webp?url";
import nightTrainUrl from "./art/grove-night-train.webp?url";
import nightUrl from "./art/grove-night.webp?url";
import dayTrainUrl from "./art/grove-train.webp?url";
import dayUrl from "./art/grove.webp?url";
import { clamp, layer } from "./draw";
import { addPicture, SCENE_HEIGHT, SCENE_WIDTH, type SceneContext } from "./sceneContext";
import { addSnowfall } from "./snowfall";
import { addTrainSmoke } from "./trainSmoke";

/** Where the train is. Kept outside a mount, so it rolls on when Light turns to Dark. */
export interface TrainJourney {
  x: number;
  speed: number;
  smokeTime: number;
}

export const newTrainJourney = (): TrainJourney => ({ x: 420, speed: 15, smokeTime: 0 });

/** The locomotive, at the left end, and five carriages. */
const TRAIN_WIDTH = 1480;
/** In a chat the train stands here: the locomotive beside the text, the first carriage by the fox. */
const STAND_X = 327;
const CRUISE_SPEED = 15;
/** The fox that watches the train. Further left it would leave the picture at phone width. */
const FOX = [651, 679, 115, 92] as const;
/** The night train's light travels in a window this wide over a picture that stays still. */
const GLOW_WIDTH = TRAIN_WIDTH + 600;
const GLOW_MASK =
  "linear-gradient(90deg,transparent,rgba(0,0,0,.45) 202px,#000 423px,#000 calc(100% - 423px),rgba(0,0,0,.45) calc(100% - 202px),transparent)";

interface MovingLight {
  readonly layers: ReadonlyArray<HTMLElement>;
  readonly moveTo: (trainCenter: number) => void;
}

function addNightLight(space: HTMLElement): MovingLight {
  const beam = layer(
    space,
    `left:0;top:230px;width:${GLOW_WIDTH}px;height:670px;overflow:hidden;mix-blend-mode:screen;will-change:transform;-webkit-mask:${GLOW_MASK};mask:${GLOW_MASK}`,
  );
  const picture = addPicture(beam, nightGlowUrl, [0, 0, SCENE_WIDTH, 670], "will-change:transform");
  return {
    layers: [beam, picture],
    moveTo: (trainCenter) => {
      const offset = trainCenter - GLOW_WIDTH / 2;
      beam.style.transform = `translateX(${offset}px)`;
      picture.style.transform = `translateX(${-offset}px)`;
    },
  };
}

function addDayLight(space: HTMLElement): MovingLight {
  const width = TRAIN_WIDTH + 160;
  const layers = [
    "top:664px;height:150px;mix-blend-mode:soft-light;background:radial-gradient(50% 100% at 50% 0,rgba(255,150,96,.95),rgba(255,160,120,.4) 50%,rgba(255,170,140,0))",
    "top:666px;height:90px;background:radial-gradient(50% 100% at 50% 0,rgba(255,190,160,.55),rgba(255,190,170,0) 80%)",
  ].map((css) => layer(space, `left:0;width:${width}px;will-change:transform;${css}`));
  return {
    layers,
    moveTo: (trainCenter) => {
      for (const light of layers)
        light.style.transform = `translateX(${trainCenter - width / 2}px)`;
    },
  };
}

/** Fades layers out where they are and in where they are moved next, so nothing drives there. */
function fadeToNextPlace(layers: ReadonlyArray<HTMLElement>): void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const each of layers) {
    const { transform } = each.style;
    each.animate(
      { opacity: [1, 0], transform: [transform, transform] },
      { duration: 250, easing: "ease-in" },
    );
    each.animate({ opacity: [0, 1] }, { duration: 450, delay: 250, easing: "ease-out" });
  }
}

/** Frosted trees with a train behind the trunks: white by day, moonlit after dark. */
export function mountNightTrain(
  scene: SceneContext,
  appearance: "light" | "dark",
  journey: TrainJourney,
): void {
  const { space } = scene;
  const night = appearance === "dark";
  addPicture(space, night ? nightUrl : dayUrl, [0, 0, SCENE_WIDTH, SCENE_HEIGHT]);
  const hazeWidth = TRAIN_WIDTH + 260;
  const haze = layer(
    space,
    `left:0;top:520px;width:${hazeWidth}px;height:180px;will-change:transform;background:${
      night
        ? "radial-gradient(50% 50% at 50% 64%,rgba(255,142,72,.5),rgba(255,138,76,.22) 55%,rgba(255,130,80,0))"
        : "radial-gradient(50% 50% at 50% 64%,rgba(255,170,124,.74),rgba(255,176,140,.42) 55%,rgba(255,184,160,0))"
    }`,
  );
  const train = addPicture(
    space,
    night ? nightTrainUrl : dayTrainUrl,
    [0, 598, TRAIN_WIDTH, 78],
    "will-change:transform",
  );
  const smoke = addTrainSmoke(space, appearance);
  addPicture(space, night ? nightFrontUrl : dayFrontUrl, [0, 540, SCENE_WIDTH, 150]);
  const light = night ? addNightLight(space) : addDayLight(space);
  addPicture(space, night ? nightFoxUrl : dayFoxUrl, FOX);

  let clock: number | null = null;
  let lean = 0;
  const drawSmoke = (step: number) => {
    journey.smokeTime += step;
    lean += (journey.speed - lean) * step * 1.2;
    smoke.draw(journey.smokeTime, lean);
  };
  scene.onQuietFrame(drawSmoke);
  scene.onFrame((t) => {
    const step = clock === null ? 0 : clamp(t - clock, 0, 0.1);
    if (scene.view() === "chat") {
      if (journey.x !== STAND_X && clock !== null)
        fadeToNextPlace([train, smoke.canvas, haze, ...light.layers]);
      journey.x = STAND_X;
      journey.speed = 0;
    } else {
      journey.speed += (CRUISE_SPEED - journey.speed) * step * 1.6;
      journey.x -= journey.speed * step;
      if (journey.x < -TRAIN_WIDTH - 90) journey.x = SCENE_WIDTH + 90;
    }
    if (clock === null) lean = journey.speed;
    clock = t;
    drawSmoke(step);
    smoke.moveTo(journey.x);
    const center = journey.x + TRAIN_WIDTH / 2;
    train.style.transform = `translate(${journey.x}px,${Math.sin(journey.x * 0.11) * 0.25}px)`;
    haze.style.transform = `translateX(${center - hazeWidth / 2}px)`;
    light.moveTo(center);
  });

  addSnowfall(
    scene,
    night
      ? { seed: 13, count: 520, opacity: 0.85, size: 3.5 }
      : { seed: 13, count: 460, opacity: 0.95, size: 3.6 },
  );
}
