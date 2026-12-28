import type { botColors, botShapes } from "../../../data/botCatalog";
import outfits from "./outfits.json";

/** What a bot wears, as plain SVG. The hat is drawn around x = 0, the rest on the bot itself. */
interface Outfit {
  hat?: string;
  eyes?: string;
  face?: string;
}

interface CrewMember {
  name: string;
  shape: (typeof botShapes)[number]["id"];
  color: (typeof botColors)[number]["id"];
  outfit: Outfit;
  /** Where the hat sits on this shape, from the app's catalog of shapes. */
  hat: { x: number; y: number; tilt: number };
  /** Where it looks: how far the eyes are moved. */
  gaze: readonly [number, number];
  /** The hat is dark and stands on the page itself, so in dark mode it gets a light edge. */
  rim?: true;
  /** Sizes for the row on the cards: the width, how deep it stands behind the card, the gap under its name. */
  width: number;
  down: number;
  cap: number;
}

/**
 * The six bots that look over the first three cards, two per card, from left to right. The outfits
 * are the app's own, rendered to SVG (apps/web/src/components/bot-character-configurable).
 */
export const CREW: readonly CrewMember[] = [
  {
    name: "Lead Engineer",
    shape: "cloud",
    color: "orange",
    outfit: outfits.builder,
    hat: { x: 58, y: 44, tilt: -10 },
    gaze: [3, 5],
    width: 262,
    down: 60,
    cap: -31,
  },
  {
    name: "Product Designer",
    shape: "blob",
    color: "purple",
    outfit: outfits.artist,
    hat: { x: 71, y: 45, tilt: 14 },
    gaze: [-3, 3],
    rim: true,
    width: 252,
    down: 82,
    cap: -38,
  },
  {
    name: "Health Assistant",
    shape: "circle",
    color: "blue",
    outfit: outfits.nurse,
    hat: { x: 72, y: 42, tilt: 14 },
    gaze: [0, 6],
    width: 262,
    down: 78,
    cap: -24,
  },
  {
    name: "Travel Guide",
    shape: "star",
    color: "yellow",
    outfit: outfits.summer,
    hat: { x: 64, y: 43, tilt: 0 },
    gaze: [0, 0],
    width: 262,
    down: 48,
    cap: -31,
  },
  {
    name: "French Tutor",
    shape: "drop",
    color: "teal",
    outfit: outfits.professor,
    hat: { x: 64, y: 42, tilt: 0 },
    gaze: [-4, 2],
    width: 266,
    down: 80,
    cap: -72,
  },
  {
    name: "Meal Planner",
    shape: "squircle",
    color: "red",
    outfit: outfits.chef,
    hat: { x: 64, y: 42, tilt: 0 },
    gaze: [-3, 5],
    width: 254,
    down: 58,
    cap: -31,
  },
];
