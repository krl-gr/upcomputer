import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { ArchiveIcon, ArchiveRestoreIcon, PencilIcon, UserPlusIcon, UserXIcon } from "lucide-react";
import { ARTIFACT_MAX_TITLE_LENGTH } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";

import { useCanShareArtifacts } from "../../../../../apps/web/src/artifactGuestLinks/useCanShareArtifacts.ts";
import { MenuItem, MenuPopup } from "../../../../../apps/web/src/components/ui/menu.tsx";
import { toastManager } from "../../../../../apps/web/src/components/ui/toast.tsx";
import {
  SidebarRowContextMenu,
  SidebarRowContextMenuTrigger,
} from "../../../../../apps/web/src/sidebarThreadRow/SidebarRowContextMenu.ts";
import { errorText } from "../../bots/botData.tsx";
import { useTasksWebAccess } from "../../environmentApi.ts";
import { artifactStore, type ScopedArtifact } from "../artifactData.ts";
import { openShareDialog, useArtifactGuestStatus, useStopSharing } from "../guest/guestShare.ts";
import { useToggleArchived } from "./useToggleArchived.ts";

/** Mounted only while renaming, so each rename starts from the title of that moment. */
function RenameField(props: { readonly artifact: ScopedArtifact; readonly onClose: () => void }) {
  const gt = useGT();
  const { environmentId, id, currentVersion } = props.artifact;
  const [original] = useState(props.artifact.title);
  const [draft, setDraft] = useState(original);
  // Enter and Escape blur the field as it unmounts; that blur must not save again.
  const settled = useRef(false);
  const close = () => {
    settled.current = true;
    props.onClose();
  };
  const commit = () => {
    if (settled.current) return;
    close();
    const title = draft.trim();
    if (title === "") {
      toastManager.add({ type: "warning", title: gt`Title cannot be empty` });
      return;
    }
    if (title === original) return;
    void artifactStore
      .rename({ environmentId, id, version: currentVersion }, title)
      .catch((error: unknown) =>
        toastManager.add({
          type: "error",
          title: gt`Couldn't rename the artifact`,
          description: errorText(error, gt),
        }),
      );
  };
  return (
    <input
      autoFocus
      value={draft}
      maxLength={ARTIFACT_MAX_TITLE_LENGTH}
      dir="auto"
      aria-label={gt`Artifact title`}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key !== "Enter" && event.key !== "Escape") return;
        event.preventDefault();
        if (event.key === "Enter") commit();
        else close();
      }}
      onBlur={commit}
      className="block h-5 w-full min-w-0 rounded-sm bg-card px-1 text-sm font-medium text-card-foreground outline-none ring-1 ring-inset ring-input focus:ring-foreground"
    />
  );
}

/**
 * Right-click on an artifact in a list. The card or row draws itself with the field that stands
 * in for its title while it is renamed, null otherwise. With the field it neither opens nor drags:
 * a text selection that starts in the field may end on the card, and the browser clicks the card.
 */
export function ArtifactContextMenu(props: {
  readonly artifact: ScopedArtifact;
  readonly children: (renameField: ReactNode) => ReactElement;
}) {
  const gt = useGT();
  const { artifact } = props;
  const [renaming, setRenaming] = useState(false);
  const canEdit = useTasksWebAccess(artifact.environmentId).canMutateTasks;
  const toggleArchived = useToggleArchived();
  const canShare = useCanShareArtifacts(artifact.environmentId);
  const shared = useArtifactGuestStatus(artifact)?.open === true;
  const stopSharing = useStopSharing();
  return (
    <SidebarRowContextMenu disabled={renaming || !canEdit}>
      <SidebarRowContextMenuTrigger
        render={props.children(
          renaming ? <RenameField artifact={artifact} onClose={() => setRenaming(false)} /> : null,
        )}
      />
      {/* A sibling of the row: clicks in the portaled menu do not bubble to the row. */}
      <MenuPopup align="start" sideOffset={2}>
        <MenuItem onClick={() => setRenaming(true)}>
          <PencilIcon />
          {gt`Rename`}
        </MenuItem>
        {canShare && artifact.archivedAt === null ? (
          <MenuItem onClick={() => openShareDialog(artifact)}>
            <UserPlusIcon />
            {gt`Share with guest`}
          </MenuItem>
        ) : null}
        {shared ? (
          <MenuItem onClick={() => stopSharing(artifact)}>
            <UserXIcon />
            {gt`Stop sharing`}
          </MenuItem>
        ) : null}
        <MenuItem onClick={() => toggleArchived(artifact)}>
          {artifact.archivedAt === null ? <ArchiveIcon /> : <ArchiveRestoreIcon />}
          {artifact.archivedAt === null ? gt`Archive` : gt`Unarchive`}
        </MenuItem>
      </MenuPopup>
    </SidebarRowContextMenu>
  );
}
