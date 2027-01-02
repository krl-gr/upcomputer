import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  type ArtifactGuestStatus,
  artifactGuestStatus,
  canShareArtifacts,
  decideGuestInput,
} from "@t3tools/tasks-client/artifacts/guestLinks";
import type { ArtifactGuestDecision, ArtifactGuestInput } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { useState } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { useDeadlinePassed } from "../../lib/clock";
import { environmentServerConfigsAtom, serverEnvironment } from "../../state/server";
import { messageOf } from "./artifactActions";
import { artifactStore } from "./artifactData";

export function useCanShareArtifacts(environmentId: EnvironmentId): boolean {
  const permitted = useAtomValue(serverEnvironment.createGuestShare.permissionAtom(environmentId));
  return useAtomValue(environmentServerConfigsAtom, (configs) =>
    canShareArtifacts(permitted, configs.get(environmentId)),
  );
}

export function useArtifactGuestStatus(artifact: ScopedArtifact): ArtifactGuestStatus | null {
  const { guestLink } = artifact;
  const expired = useDeadlinePassed(guestLink ? Date.parse(guestLink.expiresAt) : null);
  return artifactGuestStatus(artifact, expired);
}

/** What an artifact's guest link says where the owner sees it; null without one. */
export function useGuestLabel(status: ArtifactGuestStatus | null): string | null {
  const gt = useGT();
  if (status === null) return null;
  const { kind, guestName } = status;
  if (kind === "changed") return gt`${{ guestName: guestName ?? gt`Guest` }} changed this page`;
  return guestName === null ? gt`Guest link active` : gt`Shared with ${{ guestName }}`;
}

export function useStopSharing({ environmentId, id }: ScopedArtifact) {
  const gt = useGT();
  return () =>
    Dialog.confirm({
      title: gt`Stop sharing?`,
      message: gt`The guest loses access and the link stops working.`,
      confirmText: gt`Stop sharing`,
      destructive: true,
      onConfirm: () =>
        void artifactStore
          .endGuestLink({ environmentId, id })
          .catch((cause: unknown) =>
            Dialog.alert(gt`Couldn't stop sharing the artifact`, messageOf(cause)),
          ),
    });
}

/** The owner's look at what a guest did: the page with it, then Keep or Discard. */
export function useGuestReview(artifact: ScopedArtifact) {
  const gt = useGT();
  const [input, setInput] = useState<ArtifactGuestInput | null>(null);
  const [busy, setBusy] = useState(false);
  // Decided on another device, or by the server: there is nothing to look at any more.
  const shown = artifact.guestLink?.changed && input?.linkId === artifact.guestLink.id;

  const run = async (failure: string, work: () => Promise<void>) => {
    setBusy(true);
    await work().catch((cause: unknown) => Dialog.alert(failure, messageOf(cause)));
    setBusy(false);
  };
  return {
    input: shown ? input : null,
    busy,
    open: () =>
      void run(gt`Couldn't load what the guest did`, async () =>
        setInput(await artifactStore.readGuestInput(artifact)),
      ),
    close: () => setInput(null),
    decide: (decision: ArtifactGuestDecision) =>
      void run(gt`Couldn't save your decision`, async () => {
        if (input === null) return;
        const { newer } = await decideGuestInput(artifactStore, artifact, input, decision);
        setInput(newer);
        if (newer)
          Dialog.alert(
            gt`${{ guestName: newer.guestName }} did more since you looked`,
            gt`The page shows it now. Look again, then decide.`,
          );
      }),
  };
}
