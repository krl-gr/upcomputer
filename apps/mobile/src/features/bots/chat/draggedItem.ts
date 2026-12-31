import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { taskTitleCitation } from "@t3tools/shared/taskTitleCitation";
import { artifactLinkFrom, artifactMarkdownLink } from "@t3tools/tasks-contracts/v1";

import type { UpIconName } from "../../../components/up-icons/UpIcon";

/** A task being dragged to a phone bot chat's composer, from its Tasks list or its tab. */
export interface DraggedTask {
  readonly environmentId: string;
  readonly taskId: string;
  readonly title: string;
  /** The project whose badge the row shows. */
  readonly project?: EnvironmentProject | null;
}

/** An artifact being dragged there, from the Artifacts list or its tab. */
export interface DraggedArtifact {
  readonly environmentId: string;
  readonly artifactId: string;
  readonly title: string;
  readonly icon: UpIconName;
}

export type DraggedItem = DraggedTask | DraggedArtifact;

export const draggedItemId = (item: DraggedItem) =>
  "taskId" in item ? item.taskId : item.artifactId;

/**
 * What a dropped item puts in the message: a task's quote, or the link agents read an artifact by.
 * The link names no version, so the agent gets the latest one, and names the computer only when it
 * is not the chat's own.
 */
export function draggedItemSource(item: DraggedItem, chatEnvironmentId: string): string | null {
  if (!("taskId" in item)) {
    const { artifactId: id, environmentId } = item;
    const link = artifactLinkFrom(chatEnvironmentId, { id, version: null, environmentId });
    return artifactMarkdownLink(link, item.title);
  }
  const citation = taskTitleCitation(item);
  return citation && serializeAssistantCitation(citation);
}
