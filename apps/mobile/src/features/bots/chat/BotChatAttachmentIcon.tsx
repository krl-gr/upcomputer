import { View } from "react-native";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { useAndroidControlSizing } from "../../../components/ui/useAndroidControlSizing";

/** A phone bot chat's attachment button: the desktop's paperclip in a filled 40pt circle. */
export function BotChatAttachmentIcon() {
  const { scale } = useAndroidControlSizing();
  return (
    <View
      className="items-center justify-center rounded-full bg-foreground/7"
      style={{ width: Math.round(40 * scale), height: Math.round(40 * scale) }}
    >
      <SymbolView
        name="up.paperclip"
        size={Math.round(22 * scale)}
        weight="regular"
        tintColorClassName="accent-icon"
        type="monochrome"
      />
    </View>
  );
}
