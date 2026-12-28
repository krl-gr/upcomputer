import { layer } from "./draw";

/* The app's own bot characters, dressed for winter and lit by the picture around them. */

const SHAPES = {
  triangle: {
    path: "M53 40Q64 24 76 41L106 89Q117 109 93 110H35Q12 110 23 89Z",
    hatY: 43,
    colors: ["#ff806c", "#f36358"],
  },
  diamond: {
    path: "M53 37Q64 26 76 38L104 66Q118 79 104 91L76 113Q64 122 52 110L24 86Q12 75 24 63Z",
    hatY: 42,
    colors: ["#9b84bb", "#8068a4"],
  },
} as const;

const HATS = {
  red: ["#e2434d", "#ff7b7f", "#fff"],
  mustard: ["#d99a17", "#f5c04a", "#fff6df"],
} as const;

export interface BotLight {
  readonly shade: string;
  readonly shadowX: number;
  readonly shadowY?: number;
  readonly shadowHeight?: number;
  readonly dark: string;
  readonly lit: string;
  /** The light comes from the left. */
  readonly flip?: boolean;
}

export interface SceneBot {
  readonly look: (x: number, y: number) => void;
  /** 1 is open, 0 is closed. */
  readonly blink: (open: number) => void;
  readonly hop: () => void;
}

let nextId = 0;

/** `x`, `y`: where the bot stands. */
export function placeBot(
  host: HTMLElement,
  bot: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
    readonly shape: keyof typeof SHAPES;
    readonly hat: keyof typeof HATS;
    readonly light: BotLight;
  },
): SceneBot {
  const { size, light } = bot;
  const shape = SHAPES[bot.shape];
  const [hat, brim, pompom] = HATS[bot.hat];
  const id = `new-year-bot-${(nextId += 1)}`;
  const unit = size / 128;
  const body = layer(
    host,
    `left:${bot.x - size / 2}px;top:${bot.y - 110 * unit}px;width:${size}px;height:${size}px`,
  );
  const svg = `width="${size}" height="${size}" viewBox="0 0 128 128" style="position:absolute;overflow:visible"`;
  body.innerHTML = `<svg ${svg}><defs><radialGradient id="${id}-shadow"><stop stop-color="${light.shade}"/><stop offset=".55" stop-color="${light.shade}" stop-opacity=".5"/><stop offset="1" stop-color="${light.shade}" stop-opacity="0"/></radialGradient></defs><ellipse cx="${64 + light.shadowX * 0.5}" cy="${109 + (light.shadowY ?? 0)}" rx="${40 + Math.abs(light.shadowX) * 0.62}" ry="${light.shadowHeight ?? 9}" fill="url(#${id}-shadow)"/></svg><div class="new-year-bot"><svg ${svg}><defs><linearGradient id="${id}-body" x2=".85" y2="1"><stop stop-color="${shape.colors[0]}"/><stop offset="1" stop-color="${shape.colors[1]}"/></linearGradient><linearGradient id="${id}-light" x1="${light.flip ? 1 : 0}" x2="${light.flip ? 0 : 1}"><stop stop-color="${light.dark}"/><stop offset=".62" stop-color="${light.dark}" stop-opacity=".12"/><stop offset=".78" stop-color="${light.lit}" stop-opacity=".1"/><stop offset="1" stop-color="${light.lit}"/></linearGradient></defs><path d="${shape.path}" fill="url(#${id}-body)"/><path d="${shape.path}" fill="url(#${id}-light)"/><g data-eyes style="transition:transform .5s cubic-bezier(.3,.7,.2,1)"><g data-lids style="transform-origin:64px 73px"><rect x="49" y="61" width="10" height="24" rx="5" fill="#fff"/><rect x="70" y="61" width="10" height="24" rx="5" fill="#fff"/></g></g><g transform="translate(0 ${shape.hatY})" stroke-linejoin="round" stroke-linecap="round"><path d="M29-1Q31-31 64-31Q97-31 99-1Z" fill="${hat}"/><circle cx="64" cy="-32" r="8" fill="${pompom}"/><rect x="25" y="-5" width="78" height="13" rx="5" fill="${brim}"/><path d="M36-3V5M48-3V5M60-3V5M72-3V5M84-3V5M96-3V5" stroke="${hat}" stroke-width="3" stroke-opacity=".55"/></g></svg></div>`;
  const eyes = body.querySelector<SVGGElement>("[data-eyes]")!;
  const lids = body.querySelector<SVGGElement>("[data-lids]")!;
  const jumper = body.querySelector<HTMLElement>(".new-year-bot")!;
  let open = 1;
  return {
    look: (x, y) => {
      eyes.style.transform = `translate(${x}px,${y}px)`;
    },
    blink: (next) => {
      if (next === open) return;
      open = next;
      lids.style.transform = `scaleY(${Math.max(0.08, next)})`;
    },
    hop: () => {
      jumper.classList.remove("new-year-hop");
      void jumper.offsetWidth;
      jumper.classList.add("new-year-hop");
    },
  };
}

/** How open the eyes are at `t` seconds: a blink every five seconds or so. */
export function blinkAt(t: number): number {
  const phase = (t % 5.2) / 5.2;
  return phase < 0.94 ? 1 : Math.abs(phase - 0.97) / 0.03;
}
