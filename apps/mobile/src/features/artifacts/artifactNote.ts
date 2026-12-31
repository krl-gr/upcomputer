import type { OrchestrationMessageContext } from "@t3tools/contracts/composerContext";
import {
  formatComposerContextReference,
  sanitizeComposerContextLabel,
  toKindScopedComposerContextId,
} from "@t3tools/shared/composerContextReferences";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import type { ArtifactPick } from "@t3tools/tasks-client/artifacts/pageMessages";
import { artifactHref, artifactLinkFrom } from "@t3tools/tasks-contracts/v1";

/**
 * A note about part of an artifact as the composer's context: the same record the desktop's
 * annotation makes, so the agent reads both the same way. `noteId` tells notes apart.
 */
export function artifactNote(input: {
  readonly artifact: Pick<ScopedArtifact, "environmentId" | "id" | "title">;
  /** The computer of the chat the note goes to. */
  readonly chatEnvironmentId: string;
  readonly version: number;
  readonly pick: ArtifactPick;
  readonly comment: string;
  readonly noteId: string;
}): { readonly text: string; readonly context: OrchestrationMessageContext } {
  const { artifact, version, pick, noteId } = input;
  const comment = input.comment.trim();
  const kind = "preview-annotation" as const;
  const contextId = toKindScopedComposerContextId(kind, noteId);
  const { environmentId, id } = artifact;
  const pageUrl = artifactHref(
    artifactLinkFrom(input.chatEnvironmentId, { id, version, environmentId }),
  );
  const pageTitle = `${artifact.title} v${version}`;
  const label = sanitizeComposerContextLabel(comment || pageTitle, kind);
  return {
    text: formatComposerContextReference({ kind, contextId, label }),
    context: {
      version: 1,
      records: [
        {
          version: 1,
          kind,
          contextId,
          label,
          annotationId: noteId,
          pageUrl,
          pageTitle,
          comment,
          targetSummary: "1 selected element",
          styleChanges: [],
          elements: [
            {
              pageUrl,
              pageTitle: artifact.title,
              tagName: pick.tag,
              selector: pick.selector,
              htmlPreview: pick.html,
              componentName: null,
              source: null,
              styles: "",
            },
          ],
          elementIds: ["element-1"],
        },
      ],
    },
  };
}
