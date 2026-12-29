import { Platform, useWindowDimensions } from "react-native";

import { useScaledTextRole } from "../../features/settings/appearance/useScaledTextRole";
import { AppText } from "./AppText";

/** A bar's height is fixed, so past this the name would be cut at the top and bottom. */
const MAX_FONT_SCALE = 1.4;

/**
 * The name in a bar's pill. It grows with the text size while the pill has room, and a long name
 * goes back toward its default size before it truncates.
 */
export function TitlePillLabel(props: { readonly label: string; readonly large?: boolean }) {
  const { fontScale } = useWindowDimensions();
  const { lineHeight } = useScaledTextRole("title");
  return (
    <AppText
      textRole={props.large ? "title" : undefined}
      numberOfLines={1}
      ellipsizeMode="tail"
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      adjustsFontSizeToFit={fontScale > 1}
      minimumFontScale={1 / Math.min(MAX_FONT_SCALE, Math.max(1, fontScale))}
      // Android scales lineHeight by the full font scale, past maxFontSizeMultiplier.
      style={
        props.large && Platform.OS === "android" && fontScale > MAX_FONT_SCALE
          ? { lineHeight: (lineHeight * MAX_FONT_SCALE) / fontScale }
          : undefined
      }
      className={
        props.large
          ? "shrink text-header-foreground"
          : "shrink text-[17px] font-t3-medium text-header-foreground"
      }
    >
      {props.label}
    </AppText>
  );
}
