import { useGT } from "gt-react";

import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { errorText } from "../../bots/botData.tsx";
import { artifactStore, type ScopedArtifact } from "../artifactData.ts";

/** Archives an artifact, or brings an archived one back. */
export function useToggleArchived() {
  const gt = useGT();
  return ({ environmentId, id, archivedAt }: ScopedArtifact) => {
    const archived = archivedAt === null;
    void artifactStore.setArchived(environmentId, id, archived).catch((error: unknown) =>
      toastManager.add({
        type: "error",
        title: archived ? gt`Couldn't archive the artifact` : gt`Couldn't unarchive the artifact`,
        description: errorText(error, gt),
      }),
    );
  };
}
