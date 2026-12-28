import dayHouseUrl from "./art/dusk-day-house.webp?url";
import dayUrl from "./art/dusk-day.webp?url";
import houseUrl from "./art/dusk-house.webp?url";
import nightUrl from "./art/dusk.webp?url";
import { type BotLight, blinkAt, placeBot } from "./bot";
import {
  clamp,
  type GradientStops,
  layer,
  makeNoise,
  rng,
  sceneCanvas,
  softDot,
  TAU,
} from "./draw";
import { addPicture, SCENE_HEIGHT, SCENE_WIDTH, type SceneContext } from "./sceneContext";
import { addSnowfall } from "./snowfall";

/** Where the render put the chimney, the top of the lit tree, and its lamps: x, y, kind, phase. */
const CHIMNEY = [599.78, 535.12] as const;
const TREE_TOP = [652, 595.32] as const;
// prettier-ignore
const LAMPS: ReadonlyArray<readonly [number, number, 0 | 1, number]> = [
  [654.46, 600.11, 0, 0.511], [650, 601.36, 1, 0.081], [651.86, 602.53, 0, 0.376], [654.78, 603.46, 1, 0.175],
  [647.61, 604.47, 0, 0.544], [655.69, 605.41, 1, 0.477], [648.81, 607.18, 1, 0.37], [657.74, 607.91, 0, 0.929],
  [647.23, 608.72, 1, 0.609], [653.92, 609.64, 0, 0.943], [645.86, 611.15, 0, 0.494], [658.52, 611.88, 1, 0.959],
  [650.09, 613.47, 1, 0.641], [644.45, 614.76, 1, 0.93], [657.03, 615.59, 0, 0.676], [645.42, 617.01, 0, 0.771],
  [660.48, 617.53, 1, 0.46], [652.84, 619.1, 1, 0.963], [641.97, 620.31, 1, 0.042], [661.06, 621, 0, 0.537],
  [647.29, 622.43, 0, 0.348], [641.93, 623.4, 0, 0.956], [657.09, 624.37, 1, 0.395], [642.64, 625.54, 1, 0.392],
  [664.12, 626.01, 0, 0.918], [650.43, 627.58, 0, 0.622], [640.32, 628.47, 0, 0.7], [661.13, 629.28, 1, 0.705],
  [643.79, 630.58, 1, 0.499], [664.78, 630.74, 0, 0.634], [654.88, 632.41, 0, 0.225], [638.66, 633.4, 0, 0.112],
  [665.29, 633.93, 1, 0.487], [646.77, 635.46, 1, 0.589], [637.15, 636.04, 1, 0.323], [660.62, 637.09, 0, 0.511],
  [640.36, 638.18, 0, 0.285], [667.07, 638.35, 1, 0.415], [652.18, 640.11, 1, 0.631], [635.73, 640.76, 1, 0.898],
  [664.97, 641.48, 0, 0.551], [642.69, 642.89, 0, 0.595], [658.55, 644.57, 1, 0.97], [635.67, 645.41, 1, 0.771],
  [667.92, 645.67, 0, 0.789],
];

const ICE_Y = 822;
const FIELD_LEFT = 262;
const FIELD_WIDTH = 1000;

const LIGHTS: Record<"light" | "dark", { bot: BotLight; smoke: GradientStops }> = {
  light: {
    bot: {
      shade: "rgba(58,88,150,.5)",
      shadowX: 46,
      shadowY: 1,
      shadowHeight: 6,
      dark: "rgba(120,92,170,.34)",
      lit: "rgba(255,240,214,.62)",
      flip: true,
    },
    smoke: [
      [0, "rgba(255,255,255,.92)"],
      [0.45, "rgba(252,250,252,.42)"],
      [1, "rgba(246,246,252,0)"],
    ],
  },
  dark: {
    bot: {
      shade: "rgba(30,28,74,.5)",
      shadowX: 0,
      dark: "rgba(66,62,132,.55)",
      lit: "rgba(255,196,160,.62)",
      flip: true,
    },
    smoke: [
      [0, "rgba(214,204,236,.62)"],
      [0.45, "rgba(200,190,228,.26)"],
      [1, "rgba(190,184,224,0)"],
    ],
  },
};

/** One crystal in the morning sun: a soft core with a thin cross. */
function glintSprite(): HTMLCanvasElement {
  const { canvas, context } = sceneCanvas(32, 32, 1);
  context.drawImage(
    softDot(14, [
      [0, "rgba(255,255,255,1)"],
      [0.34, "rgba(255,250,232,.8)"],
      [1, "rgba(255,246,224,0)"],
    ]),
    9,
    9,
  );
  context.fillStyle = "#fff";
  for (const [radiusX, radiusY] of [
    [12, 0.7],
    [0.7, 12],
  ] as const) {
    context.beginPath();
    context.ellipse(16, 16, radiusX, radiusY, 0, 0, TAU);
    context.fill();
  }
  return canvas;
}

/** A house on a hill and a frozen pond, at the last pink of the evening or on a clear morning. */
export function mountDusk(scene: SceneContext, appearance: "light" | "dark"): void {
  const { space, canvas } = scene;
  const day = appearance === "light";
  const { bot: light, smoke } = LIGHTS[appearance];
  addPicture(space, day ? dayUrl : nightUrl, [0, 0, SCENE_WIDTH, SCENE_HEIGHT]);
  const lamplight = addPicture(
    space,
    day ? dayHouseUrl : houseUrl,
    [300, 440, 700, 460],
    "mix-blend-mode:screen",
  );

  const skater = layer(space, `left:0;top:0;width:0;height:0;transform-origin:0 ${ICE_Y}px`);
  const reflection = layer(
    skater,
    `left:0;top:0;width:0;height:0;opacity:${day ? 0.3 : 0.26};filter:blur(1.2px);transform-origin:0 826px;transform:scaleY(-.86)`,
  );
  const place = { x: 0, y: ICE_Y, size: 48, shape: "triangle", hat: "red" } as const;
  const mirrored = placeBot(reflection, { ...place, light: { ...light, shade: "rgba(0,0,0,0)" } });
  const bot = placeBot(skater, { ...place, light });
  mirrored.look(-9, -4);
  bot.look(-9, -4);

  const glow = softDot(64, [
    [0, "rgba(255,244,214,1)"],
    [0.14, "rgba(255,214,140,.8)"],
    [0.4, "rgba(255,170,90,.24)"],
    [1, "rgba(255,150,70,0)"],
  ]);
  const puff = softDot(96, smoke);
  const noise = makeNoise(9);
  const smokeRandom = rng(6);
  const puffs = Array.from({ length: 44 }, (_, index) => ({
    start: index / 44,
    opacity: smokeRandom(),
    offset: smokeRandom() - 0.5,
  }));
  const glint = day ? glintSprite() : null;
  const glintRandom = rng(41);
  const glints = Array.from({ length: day ? 210 : 0 }, () => {
    const near = glintRandom();
    return {
      x: FIELD_LEFT + glintRandom() * FIELD_WIDTH,
      y: 690 + near * 82,
      speed: 0.5 + glintRandom() * 0.9,
      phase: glintRandom() * TAU,
      size: 0.6 + near * 0.7,
    };
  });

  let clock = 0;
  let sentAt = -9;
  scene.onSend(() => {
    sentAt = clock;
    setTimeout(bot.hop, 200);
    bot.look(-4, -10);
    setTimeout(() => bot.look(-9, -4), 1800);
  });
  scene.onFrame((t) => {
    clock = t;
    const elapsed = t - sentAt;
    const lift = elapsed < 3 ? Math.sin(clamp(elapsed / 3) ** 0.6 * Math.PI) : 0;
    lamplight.style.opacity = String(
      clamp((day ? 0.7 : 0.84) + 0.26 * (noise(t * 0.9, 3, 2) - 0.5) + lift * 0.25),
    );
    const swing = t * 0.16 + 0.35;
    skater.style.transform = `translateX(${932 + Math.sin(swing) * 116}px) skewX(${-Math.cos(swing) * 5}deg)`;
    bot.blink(blinkAt(t));

    for (const { start, opacity, offset } of puffs) {
      const age = (start + t * 0.022) % 1;
      const size = 9 + age ** 0.8 * 70;
      canvas.globalAlpha = clamp(age * 14) * (1 - age) ** 1.5 * 0.95 * (0.6 + opacity * 0.4);
      canvas.drawImage(
        puff,
        CHIMNEY[0] + 215 * age ** 1.35 + offset * 14 * age - size / 2,
        CHIMNEY[1] -
          21 * (1 - Math.exp(-age * 9)) -
          5 * age +
          Math.sin(age * 9 - t * 0.35 + offset + 0.5) * 2.5 * age -
          size * 0.23,
        size,
        size * 0.46,
      );
    }

    if (glint) {
      for (const { x, y, speed, phase, size } of glints) {
        // A sent message runs a wave of light over the field.
        const wave =
          elapsed < 2.4
            ? Math.exp(-(((x - FIELD_LEFT) / FIELD_WIDTH - elapsed * 0.55) ** 2) * 90)
            : 0;
        const shine = Math.max(
          Math.max(0, Math.sin(t * speed + phase)) ** 26,
          wave * (0.5 + 0.5 * Math.sin(phase * 9 + t * 14)),
        );
        if (shine < 0.03) continue;
        const width = (5 + 6 * shine) * size;
        canvas.globalAlpha = shine;
        canvas.drawImage(glint, x - width / 2, y - width / 2, width, width);
      }
    }

    canvas.globalCompositeOperation = "lighter";
    const strength = day ? 0.62 : 1;
    for (const [x, y, kind, phase] of LAMPS) {
      const shine = clamp(0.6 + 0.4 * Math.sin(t * (kind ? 1.2 : 0.9) + phase * TAU) + lift * 0.5);
      const size = 5 + 3 * shine;
      canvas.globalAlpha = (0.4 + 0.55 * shine) * strength;
      canvas.drawImage(glow, x - size / 2, y - size / 2, size, size);
    }
    canvas.globalAlpha = 0.9 * strength;
    canvas.drawImage(glow, TREE_TOP[0] - 8, TREE_TOP[1] - 8, 16, 16);
    canvas.globalCompositeOperation = "source-over";
    canvas.globalAlpha = 1;
  });

  addSnowfall(
    scene,
    day
      ? { seed: 9, count: 340, opacity: 0.95, size: 3.4 }
      : { seed: 9, count: 380, opacity: 0.7, size: 3 },
  );
}
