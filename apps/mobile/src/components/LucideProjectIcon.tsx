import type { ColorValue, StyleProp, ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Polyline, Rect } from "react-native-svg";
import { withUniwind } from "uniwind";

import {
  resolveLucideProjectIconElements,
  type LucideProjectIconElement,
} from "../lib/lucideProjectIcons";

/** Side of the square grid every Lucide icon is drawn on. */
export const LUCIDE_ICON_GRID = 24;

function LucideElementView(props: {
  readonly element: LucideProjectIconElement;
  readonly color: ColorValue;
}) {
  const { element, color } = props;
  switch (element[0]) {
    case "p":
      return <Path d={element[1]} fill={element[2] ? color : "none"} />;
    case "c":
      return (
        <Circle cx={element[1]} cy={element[2]} r={element[3]} fill={element[4] ? color : "none"} />
      );
    case "r":
      return (
        <Rect
          x={element[1]}
          y={element[2]}
          width={element[3]}
          height={element[4]}
          rx={element[5]}
          ry={element[6]}
        />
      );
    case "l":
      return <Line x1={element[1]} y1={element[2]} x2={element[3]} y2={element[4]} />;
    case "e":
      return <Ellipse cx={element[1]} cy={element[2]} rx={element[3]} ry={element[4]} />;
    case "pg":
      return <Polygon points={element[1]} />;
    case "pl":
      return <Polyline points={element[1]} />;
  }
}

/** The icon's shapes on Lucide's 24-unit grid, for an `Svg` the caller owns and scales. */
export function LucideProjectIconElements(props: {
  readonly name: string;
  readonly color: ColorValue;
}) {
  const elements = resolveLucideProjectIconElements(props.name);
  if (elements === null) return null;
  return (
    <G
      stroke={props.color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      {elements.map((element) => (
        <LucideElementView key={element.join(" ")} element={element} color={props.color} />
      ))}
    </G>
  );
}

function LucideProjectIconView(props: {
  readonly name: string;
  readonly size?: number;
  readonly tintColor?: ColorValue;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const size = props.size ?? LUCIDE_ICON_GRID;
  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${LUCIDE_ICON_GRID} ${LUCIDE_ICON_GRID}`}
      style={props.style}
    >
      <LucideProjectIconElements name={props.name} color={props.tintColor ?? "black"} />
    </Svg>
  );
}

/** A project's Lucide icon. Tint it like `UpIcon`: `tintColor` or `tintColorClassName`. */
export const LucideProjectIcon = withUniwind(LucideProjectIconView);
