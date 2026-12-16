import { Image } from "expo-image";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { SymbolView, type AppSymbolName } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { cn } from "../../lib/cn";

// The icon people see on their home screen, whichever build variant is running.
const APP_ICON = require("../../../../../assets/prod/upcomputer-ios-1024.png");

/** The artwork leaves a transparent margin around its rounded square. */
const ICON_ARTWORK_INSET = 0.035;
const ICON_CORNER = 0.235;

export type UpdateIconBadge = "ready" | "problem" | "offline";

const BADGE_SYMBOL: Record<UpdateIconBadge, AppSymbolName> = {
  ready: "checkmark",
  problem: "exclamationmark.triangle",
  offline: "wifi.slash",
};

/** A rounded square drawn clockwise from the middle of its top edge, so progress starts at 12. */
function roundedSquarePath(size: number, inset: number, radius: number) {
  const a = inset;
  const b = size - inset;
  const mid = size / 2;
  const r = radius;
  return [
    `M ${mid} ${a}`,
    `H ${b - r}`,
    `A ${r} ${r} 0 0 1 ${b} ${a + r}`,
    `V ${b - r}`,
    `A ${r} ${r} 0 0 1 ${b - r} ${b}`,
    `H ${a + r}`,
    `A ${r} ${r} 0 0 1 ${a} ${b - r}`,
    `V ${a + r}`,
    `A ${r} ${r} 0 0 1 ${a + r} ${a}`,
    "Z",
  ].join(" ");
}

/**
 * The app icon as the subject of an update. While downloading, the progress runs around the
 * icon's own outline instead of a separate ring.
 */
export function UpdateAppIcon(props: {
  /** The icon's edge, in points. The progress outline adds to it. */
  readonly size: number;
  /** 0 to 1 draws the outline; undefined leaves the icon bare. */
  readonly progress?: number;
  /** Leaves out the room kept for the outline, where the icon never shows progress. */
  readonly flush?: boolean;
  readonly badge?: UpdateIconBadge;
  /** The surface behind the icon, which the badge's rim is cut from. */
  readonly surface?: "card" | "update" | "sheet" | "screen";
}) {
  const { colors } = useControlTheme();
  const stroke = Math.max(2.5, props.size * 0.055);
  const gap = Math.max(2, props.size * 0.045);
  const outline = props.progress !== undefined;
  // The room for the outline is kept in every state, so the layout holds still between them.
  const pad = props.flush ? 0 : gap + stroke;
  const box = props.size + pad * 2;
  const artworkInset = props.size * ICON_ARTWORK_INSET;
  const radius = props.size * ICON_CORNER - artworkInset + gap + stroke / 2;
  const pathInset = stroke / 2 + artworkInset;
  const side = box - pathInset * 2;
  const perimeter = 4 * (side - 2 * radius) + 2 * Math.PI * radius;
  const fraction = Math.max(0, Math.min(1, props.progress ?? 0));
  const badgeSize = Math.max(18, Math.round(props.size * 0.38));
  const rim =
    props.surface === "update"
      ? "border-update"
      : props.surface === "sheet"
        ? "border-sheet-solid"
        : props.surface === "screen"
          ? "border-screen"
          : "border-grouped-card";

  return (
    <View style={{ width: box, height: box }} className="items-center justify-center">
      {outline ? (
        <Svg width={box} height={box} style={{ position: "absolute" }}>
          <Path
            d={roundedSquarePath(box, pathInset, radius)}
            stroke={colors["--color-primary"]}
            strokeOpacity={0.18}
            strokeWidth={stroke}
            fill="none"
          />
          {fraction > 0 ? (
            <Path
              d={roundedSquarePath(box, pathInset, radius)}
              stroke={colors["--color-primary"]}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={`${perimeter} ${perimeter}`}
              strokeDashoffset={perimeter * (1 - fraction)}
              fill="none"
            />
          ) : null}
        </Svg>
      ) : null}
      <Image
        source={APP_ICON}
        accessibilityIgnoresInvertColors
        style={{ width: props.size, height: props.size }}
      />
      {props.badge ? (
        <View
          className={cn(
            "absolute items-center justify-center rounded-full border-2",
            rim,
            props.badge === "ready" ? "bg-primary" : "bg-danger-foreground",
          )}
          style={{
            width: badgeSize,
            height: badgeSize,
            top: pad - badgeSize * 0.22,
            right: pad - badgeSize * 0.22,
          }}
        >
          <SymbolView
            name={BADGE_SYMBOL[props.badge]}
            size={Math.round(badgeSize * 0.52)}
            tintColorClassName={
              props.badge === "ready" ? "accent-primary-foreground" : "accent-danger"
            }
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The lead image of the update sheet: the icon on a tonal plate, with what is happening to it
 * (the new version, the percent downloaded) on a tag that overlaps the plate's lower edge.
 */
export function UpdateHero(props: {
  readonly tag: string;
  readonly progress?: number;
  readonly badge?: UpdateIconBadge;
}) {
  return (
    <View className="items-center" style={{ paddingBottom: 14 }}>
      <View
        className="items-center justify-center bg-update"
        style={{ width: 148, height: 132, borderRadius: 44 }}
      >
        <UpdateAppIcon size={76} progress={props.progress} badge={props.badge} surface="update" />
      </View>
      <View className="absolute bottom-0 rounded-full border-[3px] border-sheet-solid bg-primary px-3.5 py-1">
        <Text
          textRole="footnote"
          className="font-t3-bold text-primary-foreground"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {props.tag}
        </Text>
      </View>
    </View>
  );
}
