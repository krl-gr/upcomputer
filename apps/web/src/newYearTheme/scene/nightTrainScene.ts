import dayFrontUrl from "./art/grove-front.webp?url";
import nightFrontUrl from "./art/grove-night-front.webp?url";
import nightGlowUrl from "./art/grove-night-glow.webp?url";
import nightTrainUrl from "./art/grove-night-train.webp?url";
import nightUrl from "./art/grove-night.webp?url";
import dayTrainUrl from "./art/grove-train.webp?url";
import dayUrl from "./art/grove.webp?url";
import { blinkAt, placeBot } from "./bot";
import { clamp, layer, makeNoise } from "./draw";
import { addPicture, SCENE_HEIGHT, SCENE_WIDTH, type SceneContext } from "./sceneContext";
import { addSnowfall } from "./snowfall";

/** Where the train is. Kept outside a mount, so it rolls on when Light turns to Dark. */
export interface TrainJourney {
  x: number;
  speed: number;
}

export const newTrainJourney = (): TrainJourney => ({ x: 420, speed: 15 });

const CRUISE_SPEED = 15;
const HURRY_SPEED = 230;
const BOT_X = 668;
/** The night train's light travels in a window this wide over a picture that stays still. */
const GLOW_WIDTH = 1840;
const GLOW_MASK =
  "linear-gradient(90deg,transparent,rgba(0,0,0,.45) 11%,#000 23%,#000 77%,rgba(0,0,0,.45) 89%,transparent)";

const SUITCASE =
  '<i style="position:absolute;left:6px;top:-4px;width:7px;height:4px;border:1.3px solid #6d3a2a;border-bottom:0;border-radius:3px 3px 0 0"></i><i style="position:absolute;left:4px;top:0;width:1.5px;height:14px;background:rgba(60,28,24,.4)"></i><i style="position:absolute;right:4px;top:0;width:1.5px;height:14px;background:rgba(60,28,24,.4)"></i>';
const LANTERN =
  '<svg width="18" height="30" viewBox="0 0 13 22" style="position:absolute;overflow:visible"><path d="M3.4 6.2Q6.5-1.6 9.6 6.2" fill="none" stroke="#2a2036" stroke-width="1.2"/><path d="M3 7.6L4.6 5.4H8.4L10 7.6Z" fill="#3a2a3a"/><rect x="2.8" y="7.6" width="7.4" height="10.8" rx="1.6" fill="#ffd486"/><rect x="4.6" y="9.6" width="3.8" height="7.2" rx="1.9" fill="#fffbe9"/><path d="M2.8 7.6V18.4M10.2 7.6V18.4" stroke="#3a2a3a" stroke-width="1.1"/><rect x="1.6" y="18.2" width="9.8" height="2.8" rx="1.2" fill="#3a2a3a"/></svg>';

type MovingLight = (trainCenter: number) => void;

function addNightLight(space: HTMLElement): MovingLight {
  const beam = layer(
    space,
    `left:0;top:230px;width:${GLOW_WIDTH}px;height:670px;overflow:hidden;mix-blend-mode:screen;will-change:transform;-webkit-mask:${GLOW_MASK};mask:${GLOW_MASK}`,
  );
  const picture = addPicture(beam, nightGlowUrl, [0, 0, SCENE_WIDTH, 670], "will-change:transform");
  return (trainCenter) => {
    const offset = trainCenter - GLOW_WIDTH / 2;
    beam.style.transform = `translateX(${offset}px)`;
    picture.style.transform = `translateX(${-offset}px)`;
  };
}

function addDayLight(space: HTMLElement): MovingLight {
  const lights = [
    "top:664px;height:150px;mix-blend-mode:soft-light;background:radial-gradient(50% 100% at 50% 0,rgba(255,150,96,.95),rgba(255,160,120,.4) 50%,rgba(255,170,140,0))",
    "top:666px;height:90px;background:radial-gradient(50% 100% at 50% 0,rgba(255,190,160,.55),rgba(255,190,170,0) 80%)",
  ].map((css) => layer(space, `left:0;width:1400px;will-change:transform;${css}`));
  return (trainCenter) => {
    for (const light of lights) light.style.transform = `translateX(${trainCenter - 700}px)`;
  };
}

/** After dark the bot has a small lantern beside it, or it would be lost in the dark. */
function addLantern(space: HTMLElement): {
  readonly pool: HTMLElement;
  readonly glow: HTMLElement;
} {
  const pool = layer(
    space,
    "left:478px;top:682px;width:300px;height:126px;background:radial-gradient(50% 50%,rgba(255,178,98,.8),rgba(255,152,78,.36) 38%,rgba(255,140,70,.1) 70%,rgba(255,140,70,0));mix-blend-mode:screen",
  );
  const lantern = layer(space, "z-index:1;left:619px;top:715px;width:18px;height:30px");
  lantern.innerHTML = LANTERN;
  const glow = layer(
    lantern,
    "left:-46px;top:-36px;width:110px;height:110px;border-radius:50%;background:radial-gradient(rgba(255,222,150,.95),rgba(255,178,92,.42) 24%,rgba(255,150,70,.14) 48%,rgba(255,140,64,0) 70%);mix-blend-mode:screen",
  );
  return { pool, glow };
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
  const haze = layer(
    space,
    `left:0;top:520px;width:1500px;height:180px;will-change:transform;background:${
      night
        ? "radial-gradient(50% 50% at 50% 64%,rgba(255,142,72,.5),rgba(255,138,76,.22) 55%,rgba(255,130,80,0))"
        : "radial-gradient(50% 50% at 50% 64%,rgba(255,170,124,.74),rgba(255,176,140,.42) 55%,rgba(255,184,160,0))"
    }`,
  );
  const train = addPicture(
    space,
    night ? nightTrainUrl : dayTrainUrl,
    [0, 598, 1240, 78],
    "will-change:transform",
  );
  addPicture(space, night ? nightFrontUrl : dayFrontUrl, [0, 540, SCENE_WIDTH, 150]);
  const moveLight = night ? addNightLight(space) : addDayLight(space);
  const lantern = night ? addLantern(space) : null;
  const bot = placeBot(space, {
    x: BOT_X,
    y: 744,
    size: 56,
    shape: "diamond",
    hat: "mustard",
    light: night
      ? {
          shade: "rgba(6,10,36,.62)",
          shadowX: 16,
          shadowY: 5,
          shadowHeight: 12,
          dark: "rgba(22,24,72,.42)",
          lit: "rgba(255,196,122,.66)",
          flip: true,
        }
      : {
          shade: "rgba(52,74,146,.5)",
          shadowX: -14,
          shadowY: 6,
          shadowHeight: 14,
          dark: "rgba(70,84,160,.38)",
          lit: "rgba(255,196,150,.45)",
        },
  });
  layer(
    space,
    `left:700px;top:729px;width:19px;height:14px;border-radius:2.5px;background:linear-gradient(90deg,#8a4b34,#a9613f);box-shadow:inset 0 0 0 1px rgba(60,28,24,.35),${
      night ? "3px 3px 5px rgba(6,10,36,.5)" : "-3px 3px 5px rgba(52,74,146,.35)"
    }`,
  ).innerHTML = SUITCASE;

  const noise = makeNoise(21);
  let clock: number | null = null;
  let sentAt = -9;
  scene.onSend(() => {
    sentAt = clock ?? 0;
    bot.hop();
  });
  scene.onFrame((t) => {
    const step = clock === null ? 0 : clamp(t - clock, 0, 0.1);
    clock = t;
    const target = t - sentAt < 2.6 ? HURRY_SPEED : CRUISE_SPEED;
    journey.speed += (target - journey.speed) * step * 1.6;
    journey.x -= journey.speed * step;
    if (journey.x < -1330) journey.x = 1480;
    const center = journey.x + 620;
    train.style.transform = `translate(${journey.x}px,${Math.sin(journey.x * 0.11) * 0.25}px)`;
    haze.style.transform = `translateX(${center - 750}px)`;
    moveLight(center);
    bot.look(clamp((center - BOT_X) / 70, -10, 10), -7);
    bot.blink(blinkAt(t));
    if (lantern) {
      const flicker = String(0.8 + 0.4 * noise(t * 1.4, 4, 2));
      lantern.pool.style.opacity = flicker;
      lantern.glow.style.opacity = flicker;
    }
  });

  addSnowfall(
    scene,
    night
      ? { seed: 13, count: 520, opacity: 0.85, size: 3.5 }
      : { seed: 13, count: 460, opacity: 0.95, size: 3.6 },
  );
}
