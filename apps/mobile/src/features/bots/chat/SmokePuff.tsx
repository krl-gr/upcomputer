import { View } from "react-native";
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated";

import { useAppearancePreferences } from "../../settings/appearance/AppearancePreferencesProvider";

/** How long the smoke takes to burst, rise and thin out. */
export const SMOKE_MS = 520;

/** Where the smoke rises: the middle of what went, and how wide that was. */
export interface SmokePlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

/** One soft cloud of the puff. It bursts out from its start, slows down, turns and thins out. */
interface Cloud {
  readonly tone: "shade" | "body" | "light";
  /** Where it starts: across as a share of the width, down in points. */
  readonly across: number;
  readonly down: number;
  readonly driftX: number;
  readonly driftY: number;
  readonly size: number;
  /** Its height as a share of its width, and how it lies and turns, in degrees. */
  readonly flat: number;
  readonly lie: number;
  readonly turn: number;
  /** When in the puff it is gone. */
  readonly end: number;
}

// From the back: shade under the smoke, its body bursting to all sides, then light on top.
const CLOUDS: ReadonlyArray<Cloud> = [
  {
    tone: "shade",
    across: -0.15,
    down: 9,
    driftX: -14,
    driftY: 10,
    size: 92,
    flat: 0.78,
    lie: 10,
    turn: -14,
    end: 0.74,
  },
  {
    tone: "shade",
    across: 0.16,
    down: 10,
    driftX: 15,
    driftY: 9,
    size: 90,
    flat: 0.76,
    lie: -10,
    turn: 16,
    end: 0.76,
  },
  {
    tone: "body",
    across: -0.25,
    down: 2,
    driftX: -26,
    driftY: 1,
    size: 68,
    flat: 0.9,
    lie: 20,
    turn: -40,
    end: 0.88,
  },
  {
    tone: "body",
    across: 0.26,
    down: 1,
    driftX: 27,
    driftY: -2,
    size: 70,
    flat: 0.88,
    lie: -16,
    turn: 36,
    end: 0.9,
  },
  {
    tone: "body",
    across: -0.12,
    down: 8,
    driftX: -15,
    driftY: 18,
    size: 62,
    flat: 0.86,
    lie: -24,
    turn: 30,
    end: 0.8,
  },
  {
    tone: "body",
    across: 0.13,
    down: 9,
    driftX: 14,
    driftY: 17,
    size: 60,
    flat: 0.88,
    lie: 22,
    turn: -34,
    end: 0.82,
  },
  {
    tone: "body",
    across: -0.07,
    down: -3,
    driftX: -8,
    driftY: -16,
    size: 88,
    flat: 0.94,
    lie: -10,
    turn: -26,
    end: 0.86,
  },
  {
    tone: "body",
    across: 0.08,
    down: -2,
    driftX: 9,
    driftY: -14,
    size: 90,
    flat: 0.92,
    lie: 14,
    turn: 28,
    end: 0.88,
  },
  {
    tone: "light",
    across: 0.01,
    down: -3,
    driftX: 1,
    driftY: -12,
    size: 80,
    flat: 0.8,
    lie: 4,
    turn: 20,
    end: 0.72,
  },
  {
    tone: "light",
    across: -0.17,
    down: -9,
    driftX: -20,
    driftY: -24,
    size: 54,
    flat: 0.86,
    lie: 24,
    turn: -54,
    end: 0.94,
  },
  {
    tone: "light",
    across: 0.16,
    down: -10,
    driftX: 19,
    driftY: -28,
    size: 56,
    flat: 0.84,
    lie: -22,
    turn: 50,
    end: 1,
  },
  {
    tone: "light",
    across: -0.02,
    down: -12,
    driftX: -3,
    driftY: -35,
    size: 58,
    flat: 0.8,
    lie: 8,
    turn: 34,
    end: 0.97,
  },
  {
    tone: "body",
    across: -0.27,
    down: -2,
    driftX: -29,
    driftY: -13,
    size: 56,
    flat: 0.84,
    lie: 32,
    turn: -60,
    end: 0.92,
  },
  {
    tone: "body",
    across: 0.28,
    down: -3,
    driftX: 30,
    driftY: -16,
    size: 54,
    flat: 0.86,
    lie: -30,
    turn: 64,
    end: 0.95,
  },
  {
    tone: "body",
    across: 0.03,
    down: 10,
    driftX: 4,
    driftY: 22,
    size: 54,
    flat: 0.82,
    lie: 12,
    turn: -30,
    end: 0.78,
  },
];

/**
 * The puff of smoke a closed tab leaves, as an icon dragged off the Dock does: a few soft clouds
 * that move once and are gone. `progress` runs from 0 to 1 and rests at 1, drawing nothing.
 */
export function SmokePuff(props: {
  readonly place: SharedValue<SmokePlace>;
  readonly progress: SharedValue<number>;
}) {
  const dark = useAppearancePreferences().themeAppearance === "dark";
  const tones = dark ? ON_DARK : ON_LIGHT;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="absolute top-0 left-0"
    >
      {CLOUDS.map((cloud) => (
        <SmokeCloud
          key={`${cloud.tone} ${cloud.across}`}
          cloud={cloud}
          image={tones[cloud.tone]}
          {...props}
        />
      ))}
    </View>
  );
}

function SmokeCloud(props: {
  readonly cloud: Cloud;
  readonly image: string;
  readonly place: SharedValue<SmokePlace>;
  readonly progress: SharedValue<number>;
}) {
  const { cloud, image, place, progress } = props;
  const style = useAnimatedStyle(() => {
    const life = progress.value / cloud.end;
    if (life <= 0 || life >= 1) return HIDDEN;
    const burst = 1 - (1 - life) ** 3;
    const { x, y, width } = place.value;
    const scale = 0.5 + 0.7 * burst;
    return {
      opacity: Math.min(1, life * 9) * (1 - life ** 1.7),
      transform: [
        { translateX: x + cloud.across * width + cloud.driftX * burst - cloud.size / 2 },
        { translateY: y + cloud.down + cloud.driftY * burst - cloud.size / 2 },
        { rotate: `${cloud.lie + cloud.turn * burst}deg` },
        { scaleX: scale },
        { scaleY: scale * cloud.flat },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          width: cloud.size,
          height: cloud.size,
          experimental_backgroundImage: image,
        },
        style,
      ]}
    />
  );
}

const HIDDEN = {
  opacity: 0,
  transform: [
    { translateX: 0 },
    { translateY: 0 },
    { rotate: "0deg" },
    { scaleX: 1 },
    { scaleY: 1 },
  ],
};

/** A colour that is thick in the middle and clear at the rim, with no edge to be seen. */
function soft(color: string, strength: number) {
  const at = (share: number) => `rgba(${color}, ${(strength * share).toFixed(3)})`;
  return `radial-gradient(circle closest-side at 50% 50%, ${at(1)} 0%, ${at(0.9)} 28%, ${at(0.62)} 52%, ${at(0.24)} 76%, ${at(0.07)} 90%, ${at(0)} 100%)`;
}

const ON_DARK = {
  shade: soft("112, 116, 126", 0.62),
  body: soft("184, 188, 197", 0.82),
  light: soft("238, 240, 245", 0.78),
};
// On a white screen white smoke is not seen, so there even its lightest part is a soft grey.
const ON_LIGHT = {
  shade: soft("138, 144, 158", 0.55),
  body: soft("176, 181, 192", 0.72),
  light: soft("205, 209, 218", 0.86),
};
