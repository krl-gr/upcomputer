import type { botColors, botShapes } from "../../../data/botCatalog";

export type FaceState = "idle" | "working" | "attention" | "done";
type Shape = (typeof botShapes)[number]["id"];
type Color = (typeof botColors)[number]["id"];

/** The example bots of the /bots pages: the same job always has the same face. */
export const BOTS = {
  release: { name: "Release Manager", shape: "capsule", color: "teal" },
  developer: { name: "Developer", shape: "squircle", color: "navy" },
  writer: { name: "Writer", shape: "triangle", color: "coral" },
  apartments: { name: "Apartment Hunter", shape: "diamond", color: "yellow" },
  inbox: { name: "Inbox Manager", shape: "circle", color: "blue" },
} as const satisfies Record<string, { name: string; shape: Shape; color: Color }>;
export type BotId = keyof typeof BOTS;

/**
 * Plain words for a bot's states, chosen for these pages. The app's own labels differ for the last
 * two: "Awaiting Input" ("Needs you" only while it waits for an action of yours) and "Completed".
 */
export const STATE_LABELS: Record<FaceState, string> = {
  idle: "Idle",
  working: "Working",
  attention: "Needs you",
  done: "Done",
};

let faces = 0;
/** A gradient needs an id of its own for each face on the page. */
export const faceId = () => `face-${(faces += 1)}`;
