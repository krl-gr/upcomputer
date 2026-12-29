import { StackActions, useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback } from "react";
import { BackHandler, Keyboard, Platform } from "react-native";
import { returnToAndroidWorkspaceList } from "../../../lib/android-workspace-navigation";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { useWorkspaceTabControls } from "./WorkspaceTabsContext";

export function useWorkspaceBackNavigation() {
  const navigation = useNavigation();
  return () => {
    if (Platform.OS === "android") returnToAndroidWorkspaceList(navigation);
    else if (navigation.canGoBack()) navigation.goBack();
    else navigation.dispatch(StackActions.replace("Home"));
  };
}

/** `enabled: false` leaves system Back to an outer handler, such as the bot chat's side panel. */
export function useAndroidWorkspaceBack(options?: { readonly enabled?: boolean }) {
  const goBack = useWorkspaceBackNavigation();
  const enabled = options?.enabled ?? true;
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android" || !enabled) return;
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (Keyboard.isVisible()) Keyboard.dismiss();
        else goBack();
        return true;
      });
      return () => subscription.remove();
    }, [enabled, goBack]),
  );
  return goBack;
}

/**
 * The Back button of a page that has no list of its own beside it, such as a task or an artifact.
 * iPadOS draws its columns' own bar.
 */
export function useWorkspacePageBackButton(goBack: () => void) {
  const { layout } = useAdaptiveWorkspaceLayout();
  return Platform.OS === "android" || !layout.usesSplitView ? goBack : undefined;
}

/** How far a wide Android window's floating tab bar covers the end of a page opened from a tab. */
export function useFloatingTabsPageInset() {
  const { layout } = useAdaptiveWorkspaceLayout();
  const clearance = useWorkspaceTabControls()?.bottomClearance ?? 0;
  return Platform.OS === "android" && layout.usesSplitView ? clearance : 0;
}
