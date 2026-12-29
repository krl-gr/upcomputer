import { View } from "react-native";

import { SymbolView } from "../../../components/ui/AppSymbol";
import { cn } from "../../../lib/cn";

/** A row's checkbox while threads are being selected, in the place of its project icon. */
export function SidebarSelectionMark(props: { readonly checked: boolean; readonly size: number }) {
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      className={cn(
        "shrink-0 items-center justify-center",
        props.checked ? "border-primary bg-primary" : "border-secondary-border bg-transparent",
      )}
      style={{
        width: props.size,
        height: props.size,
        borderRadius: props.size / 2,
        borderWidth: 1.75,
      }}
    >
      {props.checked ? (
        <SymbolView
          name="checkmark"
          size={12}
          tintColorClassName="accent-primary-foreground"
          type="monochrome"
          weight="bold"
        />
      ) : null}
    </View>
  );
}
