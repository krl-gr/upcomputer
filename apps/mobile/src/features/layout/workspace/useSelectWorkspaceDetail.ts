import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { StackActions, useNavigation } from "@react-navigation/native";
import { createContext, use } from "react";
import { Platform } from "react-native";
import { useAdaptiveWorkspaceLayout } from "../adaptive-workspace-context";
import { startOpeningEnvironmentThread } from "../../../state/threads";
import {
  selectWorkspaceDetail,
  type WorkspaceDetail,
  type WorkspaceDetailSheet,
} from "./workspace-detail-selection";

const first = (value: string | readonly string[] | undefined) =>
  typeof value === "string" ? value : value?.[0];

/**
 * True inside a page's own panel, such as a chat's side panel: a row there opens its page over
 * that page, so Back returns to it instead of the workspace's list.
 */
export const SelectsDetailOverPageContext = createContext(false);

/** Over the page on iOS and on an Android phone; Android's split panes keep the detail column. */
export function useSelectsDetailOverPage() {
  const { layout } = useAdaptiveWorkspaceLayout();
  return use(SelectsDetailOverPageContext) && (Platform.OS === "ios" || !layout.usesSplitView);
}

/** Starts loading a selected thread before navigation commits; see `startOpeningEnvironmentThread`. */
export function startOpeningDetail(detail: WorkspaceDetail) {
  if (detail.name !== "Thread") return;
  const environmentId = first(detail.params?.environmentId);
  const threadId = first(detail.params?.threadId);
  if (environmentId && threadId) {
    startOpeningEnvironmentThread(EnvironmentId.make(environmentId), ThreadId.make(threadId));
  }
}

/**
 * Shows a page in the detail column the way selecting its list row does. Inside the workspace
 * layout this also settles its panes; outside it, the root stack's router still does the rest.
 */
export function useSelectWorkspaceDetail() {
  const navigation = useNavigation();
  const { selectDetail } = useAdaptiveWorkspaceLayout();
  const overPage = useSelectsDetailOverPage();
  if (overPage)
    return (detail: WorkspaceDetail, sheet?: WorkspaceDetailSheet) => {
      startOpeningDetail(detail);
      if (sheet) navigation.navigate(sheet.name, sheet.params);
      else navigation.dispatch(StackActions.push(detail.name, detail.params));
    };
  return (
    selectDetail ??
    ((detail: WorkspaceDetail, sheet?: WorkspaceDetailSheet) => {
      startOpeningDetail(detail);
      navigation.dispatch(selectWorkspaceDetail(detail, sheet));
    })
  );
}
