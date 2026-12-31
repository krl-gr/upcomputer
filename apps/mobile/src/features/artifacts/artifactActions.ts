import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { useGT } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { artifactStore, showVersion } from "./artifactData";

export const messageOf = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

/** Restores a version, or moves the artifact in or out of the archive; a refusal is said aloud. */
export function useArtifactActions(artifact: ScopedArtifact) {
  const gt = useGT();
  const { environmentId, id, currentVersion } = artifact;
  return {
    /** Makes an older version the latest one again, and shows it. */
    restore: (version: number) => {
      void artifactStore.restore({ environmentId, id, version }, currentVersion).then(
        () => showVersion(artifact, null),
        (cause: unknown) => Dialog.alert(gt`Couldn't restore v${{ version }}`, messageOf(cause)),
      );
    },
    toggleArchived: () => {
      const archived = artifact.archivedAt === null;
      void artifactStore
        .setArchived(environmentId, id, archived)
        .catch((cause: unknown) =>
          Dialog.alert(
            archived ? gt`Couldn't archive the artifact` : gt`Couldn't unarchive the artifact`,
            messageOf(cause),
          ),
        );
    },
  };
}
