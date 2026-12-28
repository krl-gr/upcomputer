import type { BotAccessory, BotAccessoryGroupId, BotAppearance } from "@t3tools/tasks-contracts/v1";
import { msg, type Msg } from "gt-react-native";

// The desktop's picker labels for the character catalog
// (apps/web/src/components/bot-character-configurable/catalog.ts), in its order.

type Labels<K extends string> = { readonly [Key in K]: string | Msg };

export const BOT_SHAPE_LABELS: Labels<BotAppearance["shape"]> = {
  drop: msg({ context: "bot body shape" })`Drop`,
  triangle: msg("Triangle"),
  cloud: msg("Cloud"),
  circle: msg("Circle"),
  capsule: msg("Capsule"),
  peanut: msg("Peanut"),
  diamond: msg("Diamond"),
  bean: msg("Bean"),
  dome: msg("Dome"),
  squircle: msg("Squircle"),
  star: msg("Star"),
  blob: msg("Blob"),
};

export const BOT_COLOR_LABELS: Labels<BotAppearance["color"]> = {
  gray: msg("Gray"),
  blue: msg("Blue"),
  orange: msg("Orange"),
  black: msg("Black"),
  green: msg("Green"),
  brown: msg("Brown"),
  purple: msg("Purple"),
  red: msg("Red"),
  teal: msg("Teal"),
  yellow: msg("Yellow"),
  coral: msg("Coral"),
  navy: msg("Navy"),
};

export const BOT_ACCESSORY_LABELS: Labels<BotAccessory> = {
  none: msg({ context: "no bot accessory" })`None`,
  bowtie: msg("Bow tie"),
  gentleman: msg("Gentleman"),
  detective: msg("Detective"),
  chef: msg("Chef"),
  builder: msg("Builder"),
  artist: msg("Artist"),
  graduate: msg("Graduate"),
  cowboy: msg("Cowboy"),
  wizard: msg("Wizard"),
  professor: msg("Professor"),
  headphones: msg("Headphones"),
  crown: msg("Crown"),
  pirate: msg("Pirate"),
  firefighter: msg("Firefighter"),
  police: msg("Police"),
  nurse: msg("Nurse"),
  scientist: msg("Scientist"),
  pilot: msg("Pilot"),
  santa: msg("Santa"),
  winter: msg("Hat and scarf"),
  summer: msg("Summer"),
  photographer: msg("Photographer"),
  bunny: msg("Bunny"),
  "beanie-red": msg("Red beanie"),
  "beanie-mustard": msg("Mustard beanie"),
  "beanie-green": msg("Green beanie"),
  "beanie-plum": msg("Plum beanie"),
  "beanie-blue": msg("Blue beanie"),
  elf: msg("Elf"),
  snowman: msg("Snowman"),
  reindeer: msg("Reindeer"),
  trapper: msg({ context: "bot accessory: a trapper hat" })`Trapper`,
  skier: msg("Skier"),
  fir: msg("Fir tree"),
  cocoa: msg("Cocoa"),
};

export const BOT_ACCESSORY_GROUP_LABELS: Labels<BotAccessoryGroupId> = {
  classic: msg("Classic"),
  winter: msg("Winter"),
};
