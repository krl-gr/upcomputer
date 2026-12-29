import { View, type ViewProps } from "react-native";

export function WebPageEdge({
  hidesTopEffect: _,
  ...props
}: ViewProps & { readonly hidesTopEffect: boolean }) {
  return <View {...props} />;
}
