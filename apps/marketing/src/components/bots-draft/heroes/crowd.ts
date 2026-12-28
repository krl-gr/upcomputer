/** Round 8: many small bots, drawn as the app draws them. The outfits in accessories.json are the app's own, rendered to plain SVG. */
import { botColors, botShapes } from "../../../data/botCatalog";
import data from "./accessories.json";

export type Shape = (typeof botShapes)[number]["id"];
export type Color = (typeof botColors)[number]["id"];
export type Wear = keyof typeof data.items;
export interface Look { shape: Shape; color: Color; wears?: Wear; gaze?: readonly [number, number] }

/** Colors in the order of the rainbow, so that neighbors in a crowd belong together. */
export const hues: Color[] = ["yellow", "orange", "coral", "red", "purple", "navy", "blue", "teal", "green"];
export const shapes: Shape[] = ["circle", "cloud", "drop", "star", "capsule", "blob", "triangle", "squircle", "diamond", "dome", "peanut", "bean"];
/** The app's outfits without the Christmas ones: this page stays up all year. */
export const outfits: Wear[] = ["chef", "professor", "crown", "builder", "headphones", "wizard", "pirate", "bowtie", "cowboy", "bunny", "nurse", "graduate", "summer", "detective", "pilot", "artist", "firefighter", "gentleman", "scientist", "police", "photographer", "beanie-red", "beanie-mustard", "beanie-green"];

export const centerY = (shape: Shape) => botShapes.find((item) => item.id === shape)!.centerY;
/** Gives a bot another outfit until nobody in the crowd looks the same. */
export function differ(look: Look, crowd: Set<string>): Look {
  const key = (item: Look) => `${item.shape} ${item.color} ${item.wears}`, from = look.wears ? outfits.indexOf(look.wears) : crowd.size * 5;
  for (let n = 1; crowd.has(key(look)) && n <= outfits.length; n += 1) look = { ...look, wears: outfits[(from + n) % outfits.length] };
  crowd.add(key(look)); return look;
}
/** A small fixed random: the same crowd on every build. */
export const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

const eye = (x: number) => `<rect x="${x}" y="61" width="10" height="24" rx="5"/>`;
/** One bot in its 128 box. Needs <Defs /> on the page. */
export function bot({ shape, color, wears, gaze = [0, 0] }: Look) {
  const hat = data.hats[shape], put = (part: "hat" | "eyes" | "face") => (wears && /<(path|rect|circle|ellipse)/.test(data.items[wears][part]) ? `<use href="#w-${wears}-${part}"/>` : "");
  return `<use href="#s-${shape}" fill="url(#c-${color})"/><g transform="translate(${gaze[0]} ${gaze[1]})"><g class="eyes" fill="#fff">${eye(49)}${eye(70)}</g>${put("eyes")}</g>${put("hat") && `<g transform="translate(${hat.x} ${hat.y}) rotate(${hat.tilt}) translate(-64 0)" stroke-linejoin="round" stroke-linecap="round">${put("hat")}</g>`}${put("face")}`;
}
/** The same bot asleep: a shape in one pale color, eyes shut. */
export const asleep = (shape: Shape) => `<use href="#s-${shape}"/><path d="M48 74h12M69 74h12" stroke="var(--bg)" stroke-width="5" stroke-linecap="round" fill="none"/>`;

/** What a page of bots refers to: bodies, colors, outfits. Without names, all of them. */
export function art(bodies?: string, colors?: string, wears?: string) {
  const has = (list: string | undefined, id: string) => !list || list.split(" ").includes(id);
  return botShapes.filter(({ id }) => has(bodies, id)).map(({ id, path }) => `<path id="s-${id}" d="${path}"/>`).join("") +
    botColors.filter(({ id }) => has(colors, id)).map(({ id, fill }) => `<linearGradient id="c-${id}" x1=".3" y1="0" x2=".5" y2="1"><stop stop-color="color-mix(in srgb, ${fill} 86%, #fff)"/><stop offset=".7" stop-color="${fill}"/></linearGradient>`).join("") +
    Object.entries(data.items).filter(([id]) => has(wears, id)).flatMap(([id, parts]) => Object.entries(parts).filter(([, drawing]) => /<(path|rect|circle|ellipse)/.test(drawing)).map(([part, drawing]) => `<g id="w-${id}-${part}">${drawing}</g>`)).join("");
}
export const defs = art();
