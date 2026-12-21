import { useRoute } from "@react-navigation/native";
import type { ReactNode } from "react";
import { Platform, View } from "react-native";

import type { AppBarProps } from "../../../components/ui/AppBar.types";
import { AppBar } from "../../../components/ui/AppBar";
import { ScreenContent as SettingsScreenContent } from "../../../components/ui/ScreenContent";
import { useWorkspaceTabControls } from "../../layout/workspace/WorkspaceTabsContext";
import { useDeviceType } from "../../../native/native-layout-metrics";
import { useCompactWorkspaceTabs } from "../../layout/workspace/useSystemWorkspaceTabBar";
import { useSelectWorkspaceTab } from "../../layout/workspace/useSelectWorkspaceTab";
import { MORE_TAB } from "../../layout/workspace/moreTab";
import { useSettingsPageBack } from "../useSettingsPageBack";
import { FlatSettingsChrome } from "../../layout/workspace/flatScreenChrome";
import {
  ScreenScrollViewBottomInset,
  ScreenScrollViewSurface,
} from "../../../components/ui/ScreenScrollView";

export { SettingsScreenContent };

type SettingsScreenProps = Parameters<typeof SettingsScreenView>[0];

export function SettingsScreen(props: SettingsScreenProps) {
  return (
    <FlatSettingsChrome>
      <SettingsScreenView {...props} />
    </FlatSettingsChrome>
  );
}

function SettingsScreenView(
  props: Pick<
    AppBarProps,
    "title" | "actions" | "refresh" | "trailing" | "search" | "menus" | "guardBack" | "onClose"
  > & {
    readonly children: ReactNode;
    readonly workspaceRoot?: boolean;
  },
) {
  const route = useRoute();
  const workspace = useWorkspaceTabControls();
  const deviceType = useDeviceType();
  const compactTabs = useCompactWorkspaceTabs();
  const back = useSettingsPageBack();
  const selectTab = useSelectWorkspaceTab();
  const cover = deviceType === "duo-folded";
  // Opened as a workspace tab, the Settings list goes back to More, which opens it. iOS draws that
  // Back in the workspace root's own bar.
  const workspaceRoot = props.workspaceRoot || (workspace !== null && route.name === "Settings");
  const backToMore =
    Platform.OS === "android" && workspaceRoot && !props.workspaceRoot
      ? () => selectTab(MORE_TAB)
      : undefined;

  const surfaceClassName = workspaceRoot || cover ? "bg-screen" : "bg-sheet";

  return (
    <View collapsable={false} className={`flex-1 ${surfaceClassName}`}>
      <AppBar
        title={props.title}
        actions={props.actions}
        refresh={props.refresh}
        search={props.search}
        trailing={props.trailing}
        menus={props.menus}
        onBack={workspaceRoot ? backToMore : back}
        guardBack={props.guardBack}
        onClose={props.onClose}
        hideBottomBorder
      />
      <ScreenScrollViewBottomInset value={deviceType === "pad" || compactTabs ? 80 : 0}>
        <ScreenScrollViewSurface value={surfaceClassName}>
          <SettingsScreenContent>{props.children}</SettingsScreenContent>
        </ScreenScrollViewSurface>
      </ScreenScrollViewBottomInset>
    </View>
  );
}
