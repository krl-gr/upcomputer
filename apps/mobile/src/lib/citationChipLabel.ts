import { type AssistantCitation, isTaskOutputCitation } from "@t3tools/contracts";
import { assistantCitationLabel, splitsSurrogatePair } from "@t3tools/shared/assistantCitations";
import { isTaskTitleCitation } from "@t3tools/shared/taskTitleCitation";

const TASK_TITLE_LENGTH = 24;

/** A quote's chip: its comment or its text, after the name of the task it comes from, if any. */
export function citationChipLabel(citation: AssistantCitation): string {
  if (!isTaskOutputCitation(citation)) return assistantCitationLabel(citation);
  if (isTaskTitleCitation(citation) && !citation.comment?.trim())
    return assistantCitationLabel(citation);
  const title = citation.taskTitle.replace(/\s+/g, " ").trim();
  const cut = splitsSurrogatePair(title, TASK_TITLE_LENGTH)
    ? TASK_TITLE_LENGTH - 1
    : TASK_TITLE_LENGTH;
  const name = title.length <= TASK_TITLE_LENGTH ? title : `${title.slice(0, cut).trimEnd()}…`;
  return `${name}: ${assistantCitationLabel(citation)}`;
}
