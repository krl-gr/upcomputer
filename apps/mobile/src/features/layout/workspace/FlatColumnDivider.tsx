import { StyleSheet, View } from "react-native";

/** Up.computer: the line between Android's list and page in split view, which share one colour. */
export function FlatColumnDivider() {
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 bottom-0 left-0 bg-border"
      style={{ width: StyleSheet.hairlineWidth }}
    />
  );
}
