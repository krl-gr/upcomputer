/* oxlint-disable shadcn/no-unknown-classes, shadcn/no-raw-colors -- SVG artwork uses colocated CSS and fixed illustration colors independent of UI tokens. */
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
        <g>
          <path d="M29-1Q31-31 64-31Q97-31 99-1Z" fill={beanie.crown} />
          <circle cx="64" cy="-32" r="7.5" fill={beanie.pom} stroke={beanie.edge} strokeWidth="2" />
          <rect x="25" y="-5" width="78" height="13" rx="5" fill={beanie.brim} />
          <path
            d="M36-3V5M48-3V5M60-3V5M72-3V5M84-3V5M96-3V5"
            stroke={beanie.rib}
            strokeWidth="3"
            className="cbc-detail"
          />
        </g>
      )}
      {accessory === "elf" && (
        <g>
          <path d="M31 0Q42-23 66-28Q80-31 89-35Q92-19 97 0Z" fill="#1fa463" />
          <path
            d="M60-18Q71-18 79-23.5"
            fill="none"
            stroke="#14824c"
            strokeWidth="3"
            className="cbc-detail"
          />
          <path d="M27-6H101L94 7L83-1L73 9L64 0L55 9L45-1L34 7Z" fill={red} />
          <circle cx="90" cy="-30.5" r="6.5" fill={gold} />
          <path
            d="M87-29.5H93M90-29.5V-25.5"
            stroke="#b97a10"
            strokeWidth="2"
            className="cbc-detail"
          />
        </g>
      )}
      {accessory === "snowman" && (
        <g>
          <path d="M42-3L40-31H88L86-3Z" fill="#34445a" />
          <path d="M41.5-9H86.500" stroke={red} strokeWidth="8" strokeLinecap="butt" />
          <rect x="28" y="-5" width="72" height="8" rx="4" fill={ink} />
          <path
            d="M36-29Q36-37 46-35Q54-40 65-37Q76-40 82-35Q92-37 92-29Q91-23 85-26Q79-20 73-25Q66-20 59-25Q51-20 45-25Q37-23 36-29Z"
            fill={paper}
            stroke="#c0cfdf"
            strokeWidth="2"
          />
        </g>
      )}
      {accessory === "reindeer" && (
        <g>
          <g fill="none" stroke="#a5714b" strokeWidth="6">
            <path d="M53 0Q51-12 40-17Q33-21 33-30M45-14Q45-23 49-30M37-19Q31-17 26-20" />
            <path d="M75 0Q77-12 88-17Q95-21 95-30M83-14Q83-23 79-30M91-19Q97-17 102-20" />
          </g>
          <path d="M38 4Q64-9 90 4" fill="none" stroke={red} strokeWidth="7" />
        </g>
      )}
      {accessory === "fir" && (
        <g>
          <path d="M40-1L52-15H46L64-36L82-15H76L88-1Z" fill="#23a06a" />
          <path d="M26 5L44-9H84L102 5Q64 14 26 5Z" fill="#178253" />
          <path
            d="M46-15Q64-8 82-15"
            fill="none"
            stroke={gold}
            strokeWidth="2.5"
            className="cbc-detail"
          />
          <path
            d="M64-41L66.600-35.500L72.500-34.800L68.200-30.700L69.300-24.800L64-27.700L58.700-24.800L59.800-30.700L55.500-34.800L61.400-35.500Z"
            fill={gold}
          />
          <circle cx="46" cy="0" r="4" fill={red} />
          <circle cx="64" cy="3" r="4" fill="#64b5ff" />
          <circle cx="82" cy="0" r="4" fill={gold} />
        </g>
      )}
      {accessory === "trapper" && (
        <g>
          <path d="M33-8Q31-36 64-36Q97-36 95-8Z" fill="#3f5f93" />
          <path d="M64-35V-18" stroke="#2f4a77" strokeWidth="3" className="cbc-detail" />
          <rect x="25" y="-8" width="17" height="35" rx="8.5" fill="#e3cfae" />
          <rect x="86" y="-8" width="17" height="35" rx="8.5" fill="#e3cfae" />
          <rect x="26" y="-16" width="76" height="21" rx="10.5" fill="#f4e6cd" />
          <path
            d="M40-9L43-2M54-10L56-3M68-10L70-3M82-9L84-2"
            stroke="#d3bb97"
            strokeWidth="3"
            className="cbc-detail"
          />
        </g>
      )}
      {accessory === "skier" && (
        <g>
          <path d="M27 5Q24-34 64-34Q104-34 101 5Q64-5 27 5Z" fill="#5a67e0" />
          <path d="M57-33H71V-20H57Z" fill="#7c88f2" className="cbc-detail" />
          <path d="M26-9H102" stroke={ink} strokeWidth="6" />
          <path
            d="M44-22H84Q93-22 93-12Q93-1 83-1H75Q69-1 67-5Q64-8 61-5Q59-1 53-1H45Q35-1 35-12Q35-22 44-22Z"
            fill="#ff9d3d"
            stroke={paper}
            strokeWidth="4"
          />
          <path
            d="M45-10L52-16M57-10L61-14"
            stroke="#ffd9a8"
            strokeWidth="3"
            className="cbc-detail"
          />
        </g>
      )}
    </>
  );
}

export function WinterFaceAccessories({ accessory }: { accessory: BotAccessory }) {
  return (
    <>
      {accessory === "snowman" && (
        <g>
          <path
            d="M61 90Q58 95 61 101Q65 104 69 102L90 97Q93 95 90 93L68 89Q64 88 61 90Z"
            fill="#ff8a2b"
            stroke="#d9620e"
            strokeWidth="2"
          />
          <path d="M70 90V94M78 96V99" stroke="#d9620e" strokeWidth="2" className="cbc-detail" />
        </g>
      )}
      {accessory === "reindeer" && (
        <g>
          <circle cx="64.500" cy="96" r="7.500" fill="#e8323f" stroke="#ffffff" strokeWidth="2" />
          <circle cx="62" cy="93.500" r="2" fill="#ffb3b6" className="cbc-detail" />
        </g>
      )}

      {accessory === "cocoa" && (
        <g>
          <path
            d="M108 97Q119 95 118 103Q117 110 106 109"
            fill="none"
            stroke="#e2434d"
            strokeWidth="5"
          />
          <path d="M82 92H110L107 114Q106 118 102 118H90Q86 118 85 114Z" fill="#e2434d" />
          <path
            d="M80 92Q80 85 87 86Q90 80 97 83Q104 80 106 86Q113 86 112 92Q96 98 80 92Z"
            fill={paper}
            stroke="#d9c3b4"
            strokeWidth="2"
          />
          <path
            d="M96 101L98 105L102 105.500L99 108.500L100 112L96 110L92 112L93 108.500L90 105.500L94 105Z"
            fill={paper}
            className="cbc-detail"
          />
        </g>
      )}
    </>
  );
}
