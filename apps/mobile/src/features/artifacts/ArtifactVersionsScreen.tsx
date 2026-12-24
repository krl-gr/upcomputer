import { type StaticScreenProps, useNavigation } from "@react-navigation/native";
import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { ArtifactId, type ArtifactVersionInfo } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text } from "../../components/ui/AppText";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { PullRequestSheetContent } from "../pull-requests/PullRequestSheetContent";
import { useArtifactActions } from "./artifactActions";
import { ArtifactAuthor } from "./ArtifactAuthor";
import {
  artifactStore,
  showVersion,
  useArtifact,
  useArtifactHistory,
  useLastValue,
  useShownVersion,
} from "./artifactData";
import { ArtifactNotice } from "./ArtifactViewer";

export type ArtifactVersionsParams = {
  readonly environmentId: string;
  readonly artifactId: string;
};

/** Every version of an artifact, newest first: pick one to look at it, or restore an older one. */
export function ArtifactVersionsScreen({ route }: StaticScreenProps<ArtifactVersionsParams>) {
  const gt = useGT();
  const { artifact } = useArtifact({
    environmentId: EnvironmentId.make(route.params.environmentId),
    id: ArtifactId.make(route.params.artifactId),
  });
  return (
    <PullRequestSheetContent title={gt`Versions`} subtitle={artifact?.title ?? ""}>
      {artifact ? <VersionList artifact={artifact} /> : null}
    </PullRequestSheetContent>
  );
}

function VersionList({ artifact }: { readonly artifact: ScopedArtifact }) {
  const gt = useGT();
  const navigation = useNavigation();
  const { restore } = useArtifactActions(artifact);
  const shown = useShownVersion(artifact) ?? artifact.currentVersion;
  const key = {
    environmentId: artifact.environmentId,
    id: artifact.id,
    version: artifact.currentVersion,
  };
  const loaded = useArtifactHistory(key);
  const versions = useLastValue(loaded?.value);
  if (versions === undefined)
    return loaded?.failed ? (
      <ArtifactNotice
        title={gt`Versions didn't load`}
        onRetry={() => artifactStore.histories.retry(key)}
      />
    ) : (
      <AppActivityIndicator
        className="my-8"
        colorClassName="accent-icon"
        accessibilityLabel={gt`Loading versions`}
      />
    );
  return (
    <View className="-mx-2 gap-0.5">
      {versions.map((version) => (
        <VersionRow
          key={version.version}
          artifact={artifact}
          version={version}
          active={version.version === shown}
          onShow={() => {
            const latest = version.version === artifact.currentVersion;
            showVersion(artifact, latest ? null : version.version);
            navigation.goBack();
          }}
          onRestore={() => {
            restore(version.version);
            navigation.goBack();
          }}
        />
      ))}
    </View>
  );
}

function VersionRow(props: {
  readonly artifact: ScopedArtifact;
  readonly version: ArtifactVersionInfo;
  readonly active: boolean;
  readonly onShow: () => void;
  readonly onRestore: () => void;
}) {
  const gt = useGT();
  const { artifact, version, active } = props;
  const latest = version.version === artifact.currentVersion;
  return (
    <View
      className={cn(
        "flex-row items-center rounded-2xl border-continuous",
        active && "bg-foreground/5",
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        onPress={props.onShow}
        className="min-w-0 flex-1 gap-0.5 px-3 py-3 active:opacity-60"
      >
        <View className="flex-row items-center gap-2">
          <Text className="text-[17px] font-t3-medium tabular-nums text-foreground">
            v{version.version}
          </Text>
          {latest ? <Text className="text-sm text-foreground-muted">{gt`Latest`}</Text> : null}
          {active ? <UpIcon name="check" size={16} tintColorClassName="accent-icon" /> : null}
          <View className="min-w-0 flex-1 flex-row justify-end">
            <ArtifactAuthor
              author={version.author}
              createdAt={version.createdAt}
              environmentId={artifact.environmentId}
            />
          </View>
        </View>
        {version.summary === "" ? null : (
          <Text numberOfLines={2} className="text-[15px] text-foreground-muted">
            {version.summary}
          </Text>
        )}
      </Pressable>
      {latest ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Restore v${{ version: version.version }}`}
          onPress={props.onRestore}
          className="size-11 items-center justify-center active:opacity-60"
        >
          <UpIcon name="undo" size={19} tintColorClassName="accent-icon-muted" />
        </Pressable>
      )}
    </View>
  );
}
