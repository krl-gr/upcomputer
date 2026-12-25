import {
  type AssistantCitation,
  isTaskOutputCitation,
} from "@t3tools/contracts/assistantCitations";
import { assistantCitationLabel, splitsSurrogatePair } from "@t3tools/shared/assistantCitations";
import { isTaskTitleCitation } from "@t3tools/shared/taskTitleCitation";

/** What fits in a folded message field; the native chip cuts a wider label out of its middle. */
const LABEL_LENGTH = 26;
const MIN_TASK_TITLE_LENGTH = 12;

function shorten(value: string, length: number): string {
  if (value.length <= length) return value;
  const end = length - 1;
  const kept = value.slice(0, splitsSurrogatePair(value, end) ? end - 1 : end);
  return `${kept.replace(/[\s.…]+$/u, "")}…`;
}

/** A quote's chip: its comment or its text, after the name of the task it comes from, if any. */
export function citationChipLabel(citation: AssistantCitation): string {
  const label = assistantCitationLabel(citation);
  if (!isTaskOutputCitation(citation)) return label;
  if (isTaskTitleCitation(citation) && !citation.comment?.trim()) return label;
  const room = LABEL_LENGTH - ": ".length;
  const title = shorten(
    citation.taskTitle.replace(/\s+/g, " ").trim(),
    Math.max(MIN_TASK_TITLE_LENGTH, room - label.length),
  );
  return `${title}: ${shorten(label, room - title.length)}`;
}
