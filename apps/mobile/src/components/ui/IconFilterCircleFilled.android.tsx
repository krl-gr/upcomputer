import type { Icon } from "@tabler/icons-react-native/types";
import { forwardRef } from "react";
import { Path, Svg } from "react-native-svg";

// The filter lines cut out of a filled circle: SF Symbols' line.3.horizontal.decrease.circle.fill,
// which iOS shows once a filter is applied. Tabler has no filled filter-2.
const PATH =
  "M12 2A10 10 0 1 1 12 22A10 10 0 1 1 12 2ZM7 7.6A0.9 0.9 0 0 0 7 9.4H17A0.9 0.9 0 0 0 17 7.6ZM8.5 11.1A0.9 0.9 0 0 0 8.5 12.9H15.5A0.9 0.9 0 0 0 15.5 11.1ZM10.5 14.6A0.9 0.9 0 0 0 10.5 16.4H13.5A0.9 0.9 0 0 0 13.5 14.6Z";

/** Drawn like a Tabler filled icon, so AppSymbol can map it beside them. */
export const IconFilterCircleFilled = forwardRef<Svg, { color?: string; size?: number }>(
  function IconFilterCircleFilled({ color = "currentColor", size = 24, ...rest }, ref) {
    return (
      <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill={color} {...rest}>
        <Path d={PATH} />
      </Svg>
    );
  },
) as unknown as Icon;
