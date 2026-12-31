import { useState } from "react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ArtifactPick } from "@t3tools/tasks-client/artifacts/pageMessages";
import { artifactHref, artifactLinkFrom } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react";

import { showLinkedArtifactNotice } from "../../../../../apps/web/src/components/chat/linkedArtifactNotice.ts";
import { Button } from "../../../../../apps/web/src/components/ui/button.tsx";
import { useComposerDraftStore } from "../../../../../apps/web/src/composerDraftStore.ts";
import type { ScopedArtifact } from "../artifactData.ts";

const EDITOR_HEIGHT = 50;

/** The preview's annotation editor, over the picked element: the note goes to the composer. */
export function ArtifactAnnotation(props: {
  readonly artifact: ScopedArtifact;
  readonly version: number;
  readonly pick: ArtifactPick;
  readonly bounds: { readonly width: number; readonly height: number };
  readonly threadRef: ScopedThreadRef;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [comment, setComment] = useState("");
  const { pick, bounds } = props;
  const width = Math.min(360, bounds.width - 16);
  const below = pick.rect.y + pick.rect.height + 10;
  const top =
    below + EDITOR_HEIGHT < bounds.height
      ? below
      : Math.max(8, Math.min(pick.rect.y, bounds.height) - EDITOR_HEIGHT - 10);
  const attach = () => {
    const now = new Date().toISOString();
    const { id, environmentId } = props.artifact;
    const url = artifactHref(
      artifactLinkFrom(props.threadRef.environmentId, {
        id,
        version: props.version,
        environmentId,
      }),
    );
    useComposerDraftStore.getState().addPreviewAnnotation(props.threadRef, {
      id: `artifact-${Date.now()}`,
      pageUrl: url,
      pageTitle: `${props.artifact.title} v${props.version}`,
      comment: comment.trim(),
      elements: [
        {
          id: "element-1",
          element: {
            pageUrl: url,
            pageTitle: props.artifact.title,
            tagName: pick.tag,
            selector: pick.selector,
            htmlPreview: pick.html,
            componentName: null,
            source: null,
            stack: [],
            styles: "",
            pickedAt: now,
          },
          rect: pick.rect,
        },
      ],
      regions: [],
      strokes: [],
      styleChanges: [],
      screenshot: null,
      createdAt: now,
    });
    void showLinkedArtifactNotice(props.threadRef.environmentId, [environmentId]);
    props.onClose();
  };
  return (
    <form
      className="absolute z-10 flex items-start gap-2 rounded-xl border border-border bg-popover/96 p-2 text-popover-foreground shadow-2xl backdrop-blur-xl"
      style={{
        width,
        top,
        left: Math.max(8, Math.min(pick.rect.x, bounds.width - width - 8)),
      }}
      onSubmit={(event) => {
        event.preventDefault();
        attach();
      }}
      data-artifact-annotation=""
    >
      <textarea
        autoFocus
        rows={1}
        value={comment}
        placeholder={gt`Describe the change…`}
        aria-label={gt`Note about ${{ element: pick.label }}`}
        className="field-sizing-content max-h-24 min-h-8 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-sm leading-5 outline-none placeholder:text-muted-foreground"
        onChange={(event) => setComment(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose();
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          attach();
        }}
      />
      <Button type="submit" size="sm">{gt`Attach`}</Button>
    </form>
  );
}
