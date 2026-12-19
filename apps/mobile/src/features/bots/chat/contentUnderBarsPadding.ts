import { Platform } from "react-native";

import { useContentBottomInset, useContentTopInset } from "../../../components/ui/useBarInset";

/**
 * A scroll view's padding on Android, which has no content inset: clear of a phone bot chat's
 * floating controls, none elsewhere. Undefined on iOS, which insets the content instead.
 */
export function useAndroidContentUnderBarsPadding() {
  const top = useContentTopInset();
  const bottom = useContentBottomInset();
  return Platform.OS === "android" ? { paddingTop: top, paddingBottom: bottom } : undefined;
}
