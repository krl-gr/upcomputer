import { useState } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { msg, T, useGT } from "gt-react";

import { useCanShareArtifacts } from "../../../../../apps/web/src/artifactGuestLinks/useCanShareArtifacts.ts";
import { DialogWindow } from "../../../../../apps/web/src/components/DialogWindow.tsx";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../../../../apps/web/src/components/ui/dialog.tsx";
import { Input } from "../../../../../apps/web/src/components/ui/input.tsx";
import { useCopyToClipboard } from "../../../../../apps/web/src/hooks/useCopyToClipboard.ts";
import { errorText } from "../../bots/botData.tsx";
import { artifactStore, type ScopedArtifact, useArtifact } from "../artifactData.ts";
import { artifactKey, type ArtifactRef } from "../artifactTabs.ts";
import { closeShareDialog, useArtifactGuestStatus, useShareRequest } from "./guestShare.ts";

export function ArtifactShareDialogHost() {
  const request = useShareRequest();
  return request === null ? null : (
    <DialogWindow key={artifactKey(request.artifact)} onWindowClosed={closeShareDialog}>
      <FoundArtifact artifactRef={request.artifact} />
    </DialogWindow>
  );
}

function FoundArtifact(props: { readonly artifactRef: ArtifactRef }) {
  const { artifact } = useArtifact(props.artifactRef);
  return artifact ? <ShareDialog artifact={artifact} /> : null;
}

type Creation =
  | { readonly status: "idle" | "creating" }
  | { readonly status: "created"; readonly url: string }
  | { readonly status: "failed"; readonly message: string };

/** The artifact's version of the chat's "Share with guest". */
function ShareDialog({ artifact }: { readonly artifact: ScopedArtifact }) {
  const gt = useGT();
  const status = useArtifactGuestStatus(artifact);
  const canShare = useCanShareArtifacts(artifact.environmentId);
  const [creation, setCreation] = useState<Creation>({ status: "idle" });
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    target: {
      target: "guest link",
      unavailableMessage: msg("Clipboard API is unavailable while copying guest link."),
      failureMessage: msg("Failed to copy guest link to the clipboard."),
    },
  });
  const creating = creation.status === "creating";
  // The new link would drop what the last guest did, so the owner decides on that first.
  const undecided = status?.kind === "changed";
  const create = async () => {
    setCreation({ status: "creating" });
    setCreation(
      await artifactStore.createGuestLink(artifact).then(
        (url): Creation => ({ status: "created", url }),
        (error: unknown): Creation => ({ status: "failed", message: errorText(error, gt) }),
      ),
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !creating) closeShareDialog();
      }}
    >
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            <T>Share with guest</T>
          </DialogTitle>
          <DialogDescription>
            <T>
              The guest opens this artifact in a browser and can use it: tick, choose and type. What
              they do is kept apart from yours until you keep or discard it. They see nothing else
              and can&apos;t start an agent.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          {creation.status === "created" ? (
            <div className="flex items-center gap-2">
              <Input
                data-broadcast-field
                readOnly
                aria-label={gt`Guest link`}
                value={creation.url}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button size="sm" variant="outline" onClick={() => copyToClipboard(creation.url)}>
                {isCopied ? <CheckIcon /> : <CopyIcon />}
                {isCopied ? gt`Copied` : gt({ context: "verb, copy the link" })`Copy`}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {undecided
                ? gt`Keep or discard what the last guest did, then make a new link.`
                : status
                  ? gt`A new link ends the current one.`
                  : gt`The link works once and expires in 24 hours.`}
            </p>
          )}
          {creation.status === "failed" ? (
            <p role="alert" className="text-xs text-destructive">
              {creation.message}
            </p>
          ) : null}
        </DialogPanel>
        <DialogFooter>
          {creation.status === "created" ? (
            <Button size="sm" variant="inverted" onClick={closeShareDialog}>
              <T context="button that closes the dialog">Done</T>
            </Button>
          ) : (
            <>
              <Button variant="outline" size="sm" onClick={closeShareDialog} disabled={creating}>
                <T>Cancel</T>
              </Button>
              <Button
                size="sm"
                variant="inverted"
                onClick={() => void create()}
                disabled={!canShare || creating || undecided}
              >
                {creating ? gt`Creating...` : gt`Create link`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
