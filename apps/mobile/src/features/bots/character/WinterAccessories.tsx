// The desktop's Winter accessories (apps/web/src/components/bot-character-configurable/WinterAccessories.tsx)
// for react-native-svg, without the details the desktop hides at small sizes.
import { Circle, G, Path, Rect } from "react-native-svg";

import type { BotAccessory } from "./catalog";

const ink = "#263447";
const gold = "#ffc844";
const paper = "#f8fafc";
const red = "#f45157";

/** The Winter hat's shape in other yarns. A light pom-pom has an edge, so it stays visible on white. */
const beanies: {
  readonly [Key in BotAccessory]?: {
    readonly crown: string;
    readonly brim: string;
    readonly rib: string;
    readonly pom: string;
    readonly edge: string;
  };
} = {
  "beanie-red": {
    crown: "#e2434d",
    brim: "#ff7b7f",
    rib: "#ec5a61",
    pom: "#ffe1e2",
    edge: "#f2969b",
  },
  "beanie-mustard": {
    crown: "#d99a17",
    brim: "#f5c04a",
    rib: "#e3a72b",
    pom: "#ffedc2",
    edge: "#e6b95f",
  },
  "beanie-green": {
    crown: "#1c8f6a",
    brim: "#3fc394",
    rib: "#2aa57c",
    pom: "#daf6ea",
    edge: "#7fcbae",
  },
  "beanie-plum": {
    crown: "#7a4fa3",
    brim: "#a87bd0",
    rib: "#8f63b8",
    pom: "#ecdcfe",
    edge: "#bd98e0",
  },
  "beanie-blue": {
    crown: "#2a8df2",
    brim: "#55a9ff",
    rib: "#2985dd",
    pom: "#dceeff",
    edge: "#82bcf8",
  },
};

export function WinterHeadwear({ accessory }: { accessory: BotAccessory }) {
  const beanie = beanies[accessory];
  return (
    <>
      {beanie && (
        <G>
          <Path d="M29-1Q31-31 64-31Q97-31 99-1Z" fill={beanie.crown} />
          <Circle cx="64" cy="-32" r="7.5" fill={beanie.pom} stroke={beanie.edge} strokeWidth="2" />
          <Rect x="25" y="-5" width="78" height="13" rx="5" fill={beanie.brim} />
        </G>
      )}
      {accessory === "elf" && (
        <G>
          <Path d="M31 0Q42-23 66-28Q80-31 89-35Q92-19 97 0Z" fill="#1fa463" />
          <Path d="M27-6H101L94 7L83-1L73 9L64 0L55 9L45-1L34 7Z" fill={red} />
          <Circle cx="90" cy="-30.5" r="6.5" fill={gold} />
        </G>
      )}
      {accessory === "snowman" && (
        <G>
          <Path d="M42-3L40-31H88L86-3Z" fill="#34445a" />
          <Path d="M41.5-9H86.500" stroke={red} strokeWidth="8" strokeLinecap="butt" />
          <Rect x="28" y="-5" width="72" height="8" rx="4" fill={ink} />
          <Path
            d="M36-29Q36-37 46-35Q54-40 65-37Q76-40 82-35Q92-37 92-29Q91-23 85-26Q79-20 73-25Q66-20 59-25Q51-20 45-25Q37-23 36-29Z"
            fill={paper}
            stroke="#c0cfdf"
            strokeWidth="2"
          />
        </G>
      )}
      {accessory === "reindeer" && (
        <G>
          <G fill="none" stroke="#a5714b" strokeWidth="6">
            <Path d="M53 0Q51-12 40-17Q33-21 33-30M45-14Q45-23 49-30M37-19Q31-17 26-20" />
            <Path d="M75 0Q77-12 88-17Q95-21 95-30M83-14Q83-23 79-30M91-19Q97-17 102-20" />
          </G>
          <Path d="M38 4Q64-9 90 4" fill="none" stroke={red} strokeWidth="7" />
        </G>
      )}
      {accessory === "fir" && (
        <G>
          <Path d="M40-1L52-15H46L64-36L82-15H76L88-1Z" fill="#23a06a" />
          <Path d="M26 5L44-9H84L102 5Q64 14 26 5Z" fill="#178253" />
          <Path
            d="M64-41L66.600-35.500L72.500-34.800L68.200-30.700L69.300-24.800L64-27.700L58.700-24.800L59.800-30.700L55.500-34.800L61.400-35.500Z"
            fill={gold}
          />
          <Circle cx="46" cy="0" r="4" fill={red} />
          <Circle cx="64" cy="3" r="4" fill="#64b5ff" />
          <Circle cx="82" cy="0" r="4" fill={gold} />
        </G>
      )}
      {accessory === "trapper" && (
        <G>
          <Path d="M33-8Q31-36 64-36Q97-36 95-8Z" fill="#3f5f93" />
          <Rect x="25" y="-8" width="17" height="35" rx="8.5" fill="#e3cfae" />
          <Rect x="86" y="-8" width="17" height="35" rx="8.5" fill="#e3cfae" />
          <Rect x="26" y="-16" width="76" height="21" rx="10.5" fill="#f4e6cd" />
        </G>
      )}
      {accessory === "skier" && (
        <G>
          <Path d="M27 5Q24-34 64-34Q104-34 101 5Q64-5 27 5Z" fill="#5a67e0" />
          <Path d="M26-9H102" stroke={ink} strokeWidth="6" />
          <Path
            d="M44-22H84Q93-22 93-12Q93-1 83-1H75Q69-1 67-5Q64-8 61-5Q59-1 53-1H45Q35-1 35-12Q35-22 44-22Z"
            fill="#ff9d3d"
            stroke={paper}
            strokeWidth="4"
          />
        </G>
      )}
    </>
  );
}

export function WinterFaceAccessories({ accessory }: { accessory: BotAccessory }) {
  return (
    <>
      {accessory === "snowman" && (
        <G>
          <Path
            d="M61 90Q58 95 61 101Q65 104 69 102L90 97Q93 95 90 93L68 89Q64 88 61 90Z"
            fill="#ff8a2b"
            stroke="#d9620e"
            strokeWidth="2"
          />
        </G>
      )}
      {accessory === "reindeer" && (
        <G>
          <Circle cx="64.500" cy="96" r="7.500" fill="#e8323f" stroke="#ffffff" strokeWidth="2" />
        </G>
      )}

      {accessory === "cocoa" && (
        <G>
          <Path
            d="M108 97Q119 95 118 103Q117 110 106 109"
            fill="none"
            stroke="#e2434d"
            strokeWidth="5"
          />
          <Path d="M82 92H110L107 114Q106 118 102 118H90Q86 118 85 114Z" fill="#e2434d" />
          <Path
            d="M80 92Q80 85 87 86Q90 80 97 83Q104 80 106 86Q113 86 112 92Q96 98 80 92Z"
            fill={paper}
            stroke="#d9c3b4"
            strokeWidth="2"
          />
        </G>
      )}
    </>
  );
}
