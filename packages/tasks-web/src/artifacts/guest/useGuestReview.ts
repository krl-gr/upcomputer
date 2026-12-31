import { useState } from "react";
import { decideGuestInput } from "@t3tools/tasks-client/artifacts/guestLinks";
import type { ArtifactGuestDecision, ArtifactGuestInput } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";

import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import { errorText } from "../../bots/botData.tsx";
import { artifactStore, type ScopedArtifact } from "../artifactData.ts";

/** The owner's look at what a guest did: the page with it, then Keep or Discard. */
export function useGuestReview(artifact: ScopedArtifact) {
  const gt = useGT();
  const { environmentId, id, currentVersion } = artifact;
  const [input, setInput] = useState<ArtifactGuestInput | null>(null);
  const [busy, setBusy] = useState(false);
  // Decided on another device, or by the server: there is nothing to look at any more.
  const shown = artifact.guestLink?.changed && input?.linkId === artifact.guestLink.id;

  const run = async (title: string, work: () => Promise<void>) => {
    setBusy(true);
    await work().catch((error: unknown) =>
      toastManager.add({ type: "error", title, description: errorText(error, gt) }),
    );
    setBusy(false);
  };
  const open = () =>
    run(gt`Couldn't load what the guest did`, async () =>
      setInput(await artifactStore.readGuestInput({ environmentId, id })),
    );
  const decide = (decision: ArtifactGuestDecision) =>
    run(gt`Couldn't save your decision`, async () => {
      if (input === null) return;
      const { guestName } = input;
      const { newer } = await decideGuestInput(artifactStore, artifact, input, decision);
      setInput(newer);
      if (newer)
        toastManager.add({
          type: "info",
          title: gt`${{ guestName }} did more since you looked`,
          description: gt`The page shows it now. Look again, then decide.`,
        });
      else if (decision === "keep")
        toastManager.add({
          type: "success",
          title: gt`Kept what ${{ guestName }} did`,
          description: gt`v${{ version: currentVersion }} still has your page as it was.`,
        });
    });
  return {
    input: shown ? input : null,
    busy,
    open: () => void open(),
    close: () => setInput(null),
    decide: (decision: ArtifactGuestDecision) => void decide(decision),
  };
}
