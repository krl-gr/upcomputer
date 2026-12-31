import {
  botAccessory,
  defaultBotAppearance,
  type BotAppearance,
} from "@t3tools/tasks-contracts/v1";
import { type Ref, useId } from "react";
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, ClipPath } from "react-native-svg";

import { useControlTheme } from "../../../components/ui/useControlTheme";
import { EyeAccessories, FaceAccessories, Headwear } from "./Accessories";
import { BotStatusProp } from "./BotStatusProps";
import { type BotAccessory, botColors, botShapes, type BotCharacterState } from "./catalog";

/**
 * How the desktop's character settles into each state (ConfigurableBotCharacter.css): the body's
 * pose and the eyes' move, as SVG transforms about the same origins.
 */
const POSES: {
  readonly [State in BotCharacterState]: { readonly body?: string; readonly eyes?: string };
} = {
  idle: {},
  working: { body: "translate(0 -2) rotate(-2 64 106)", eyes: "translate(0 7.5)" },
  waiting: { body: "translate(-7 0)", eyes: "translate(3 -2)" },
  attention: { body: "translate(-6 -2)", eyes: "rotate(-14 64 73)" },
  done: { body: "translate(-6 -2)", eyes: "rotate(-14 64 73)" },
  failed: { body: "translate(-6 -2)", eyes: "rotate(-14 64 73)" },
  limited: {
    body: "translate(0 -7) translate(64 106) scale(0.85) translate(-64 -106)",
    eyes: "translate(0 2)",
  },
};

/** Units above the frame that a tall hat rises into. */
const HAT_ROOM = 12;

const botShape = (look: BotAppearance) =>
  botShapes.find((entry) => entry.id === look.shape) ?? botShapes[4];

function BotFigure(props: { readonly look: BotAppearance; readonly state: BotCharacterState }) {
  const key = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradient = `bot-${key}`;
  const lid = `bot-lid-${key}`;
  const { look, state } = props;
  const pose = POSES[state];
  const accessory = botAccessory(look);
  const shape = botShape(look);
  const color = botColors.find((entry) => entry.id === look.color) ?? botColors[4];
  return (
    <>
      <Defs>
        <LinearGradient id={gradient} x1="0" y1="0" x2=".85" y2="1">
          <Stop offset="0" stopColor={color.fill} />
          <Stop offset="1" stopColor={color.shade} />
        </LinearGradient>
        {/* Tired, half-shut lids while limited; otherwise the eyes are open. */}
        <ClipPath id={lid}>
          <Rect x="40" y="73" width="50" height="80" />
        </ClipPath>
      </Defs>
      <G transform={pose.body}>
        <Path d={shape.path} fill={`url(#${gradient})`} />
        <G transform={pose.eyes}>
          <G clipPath={state === "limited" ? `url(#${lid})` : undefined}>
            <Rect x="49" y="61" width="11" height="24" rx="5" fill="#fff" />
            <Rect x="70" y="61" width="11" height="24" rx="5" fill="#fff" />
          </G>
          <EyeAccessories accessory={accessory} />
        </G>
        <Headwear accessory={accessory} hat={shape.hat} />
        <FaceAccessories accessory={accessory} />
      </G>
    </>
  );
}

/**
 * The desktop's bot character at list size: its shape, color and accessory, framed on the body
 * like the desktop's small avatars. A state shows as the desktop's does once it has settled: the
 * pose, and the laptop, clock, sign or cage beside the bot. A bot that never chose a look draws
 * its id's. It takes a square; a tall hat rises above it.
 */
export function BotCharacter(props: {
  readonly id: string;
  readonly appearance: BotAppearance | null | undefined;
  readonly size: number;
  readonly state?: BotCharacterState;
}) {
  const { colorScheme } = useControlTheme();
  const state = props.state ?? "idle";
  const look = props.appearance ?? defaultBotAppearance(props.id);
  const color = botColors.find((entry) => entry.id === look.color) ?? botColors[4];
  // The desktop draws the character a fifth larger than a portrait to look the same size.
  const size = Math.round(props.size * 1.2);
  // The cage is the whole limited picture, so a small avatar frames the cage, not the body.
  const hatRoom = state === "limited" ? 0 : HAT_ROOM;
  const top = state === "limited" ? 0 : botShape(look).centerY - 64;
  const rise = (size * hatRoom) / 128;
  return (
    <Svg
      width={size}
      height={size + rise}
      viewBox={`0 ${top - hatRoom} 128 ${128 + hatRoom}`}
      style={{ marginTop: -rise }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <BotFigure look={look} state={state} />
      <BotStatusProp state={state} hand={color} dark={colorScheme === "dark"} />
    </Svg>
  );
}

// What these wear is on the body, so their face needs no room above it.
const WITHOUT_HAT: ReadonlySet<BotAccessory> = new Set([
  "none",
  "bowtie",
  "professor",
  "scientist",
  "photographer",
  "cocoa",
]);

/** The bot at the size of a letter: the frame closes in on the body and what it wears. */
export function BotFace(props: {
  readonly ref?: Ref<Svg>;
  readonly look: BotAppearance;
  readonly size: number;
}) {
  const shape = botShape(props.look);
  const bottom = shape.centerY + 48;
  const top = WITHOUT_HAT.has(botAccessory(props.look)) ? bottom - 104 : shape.hat.y - 42;
  const side = bottom - top;
  return (
    <Svg
      ref={props.ref}
      width={props.size}
      height={props.size}
      viewBox={`${64 - side / 2} ${top} ${side} ${side}`}
    >
      <BotFigure look={props.look} state="idle" />
    </Svg>
  );
}
