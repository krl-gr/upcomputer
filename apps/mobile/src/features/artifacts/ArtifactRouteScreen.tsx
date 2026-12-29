import type { StaticScreenProps } from "@react-navigation/native";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { artifactKey } from "@t3tools/tasks-client/artifacts/artifactKeys";
import { ArtifactId } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { useEffect, useEffectEvent } from "react";
import { Platform, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { useAdaptiveWorkspaceLayout } from "../layout/adaptive-workspace-context";
import { useAndroidWorkspaceBack } from "../layout/workspace/useAndroidWorkspaceNavigation";
import { useArtifact } from "./artifactData";
import { ArtifactNotice } from "./ArtifactNotice";
import { ArtifactViewer } from "./ArtifactViewer";

export type ArtifactRouteParams = {
  readonly environmentId: string;
  readonly artifactId: string;
  /** The name shown while the artifact loads. */
  readonly title?: string;
  /** The chat it was opened from, `environment:thread`, where notes about it go. */
  readonly chat?: string;
};

/**
 * One artifact: a page of its own, or with `onArtifact` a tab of a chat's side panel, which names
 * it and so needs no bar here.
 */
export function ArtifactRouteScreen(
  props: StaticScreenProps<ArtifactRouteParams> & {
    readonly onArtifact?: (artifact: ArtifactRouteParams & { readonly title: string }) => void;
  },
) {
  const gt = useGT();
  const { params } = props.route;
  const inTab = props.onArtifact !== undefined;
  const { layout } = useAdaptiveWorkspaceLayout();
  // In the side panel, system Back closes the panel, not this tab.
  const returnToList = useAndroidWorkspaceBack({ enabled: !inTab });
  const ref = {
    environmentId: EnvironmentId.make(params.environmentId),
    id: ArtifactId.make(params.artifactId),
  };
  const { artifact, missing, failed, retry } = useArtifact(ref);
  const title = artifact?.title;
  // Not always the one in the params: a link does not say which computer has the artifact.
  const environmentId = artifact?.environmentId;
  const report = useEffectEvent((found: ArtifactRouteParams & { readonly title: string }) =>
    props.onArtifact?.(found),
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the tab strip reads a tab's title and computer from the side panel's store, outside this page
  useEffect(() => {
    if (title !== undefined && environmentId !== undefined)
      report({ environmentId, artifactId: params.artifactId, title });
  }, [title, environmentId, params.artifactId]);
  return (
    <View className="flex-1 bg-screen">
      {inTab ? null : (
        <AppBar
          title={title ?? params.title ?? gt`Artifact`}
          // The page draws under the iPhone's bar and starts with its own title there.
          hideTitle={Platform.OS === "ios"}
          onBack={layout.usesSplitView ? undefined : returnToList}
        />
      )}
      {artifact ? (
        <ArtifactViewer key={artifactKey(ref)} artifact={artifact} chatKey={params.chat ?? null} />
      ) : failed ? (
        <ArtifactNotice title={gt`This artifact didn't load`} onRetry={retry} />
      ) : missing ? (
        <ArtifactNotice
          title={gt`This artifact isn't here`}
          detail={gt`It may belong to another computer, or that computer needs an update.`}
        />
      ) : (
        <View className="flex-1 items-center justify-center">
          <AppActivityIndicator
            colorClassName="accent-icon"
            accessibilityLabel={gt`Loading artifact`}
          />
        </View>
      )}
    </View>
  );
}
