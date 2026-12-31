import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  ASSISTANT_CITATION_TASK_TITLE_LENGTH,
  type AssistantCitation,
} from "@t3tools/contracts/assistantCitations";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { Task } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";

import { QuotePlaceSheet } from "../../components/QuotePlaceSheet";
import * as Dialog from "../../components/ui/Dialog";
import {
  collectMobileAssistantTextSelectors,
  type ShownTextSelection,
} from "../../lib/assistantCitationSelection";
import { TaskMarkdown } from "./TaskMarkdown";

/** A task's output whose selected text can be cited, as a chat's reply can (`ThreadFeed`). */
export function CitableTaskOutput(props: {
  readonly output: string;
  readonly environmentId: EnvironmentId;
  readonly cwd: string | null;
  readonly task: Task;
  /** Absent while the composer the quote is for takes none. */
  readonly onCite: ((citation: AssistantCitation) => void) | undefined;
}) {
  const { output, environmentId, task, onCite } = props;
  const gt = useGT();
  const m = useMessages();
  // The places the selected text appears in, while the person picks the one they meant.
  const [places, setPlaces] = useState<{
    readonly output: string;
    readonly found: ReturnType<typeof collectMobileAssistantTextSelectors>;
  } | null>(null);
  if (places !== null && places.output !== output) setPlaces(null);
  const cite = ({ selector }: NonNullable<typeof places>["found"][number]) => {
    setPlaces(null);
    onCite?.({
      version: 1,
      environmentId,
      taskId: task.id,
      taskTitle: task.title.slice(0, ASSISTANT_CITATION_TASK_TITLE_LENGTH),
      ...selector,
    });
  };
  const citeText = (text: string, selection?: ShownTextSelection) => {
    if (!text.trim()) return;
    if (text.length > ASSISTANT_CITATION_MAX_TEXT_LENGTH) {
      Dialog.alert(
        gt`Quote is too long`,
        gt`Select up to ${{ max: ASSISTANT_CITATION_MAX_TEXT_LENGTH.toLocaleString() }} characters to cite.`,
      );
      return;
    }
    const found = collectMobileAssistantTextSelectors(output, null, text, m, selection);
    const [only] = found;
    if (only === undefined) {
      Dialog.alert(
        gt`Unable to locate quote`,
        gt`Select more surrounding text to cite its source accurately.`,
      );
    } else if (found.length === 1) cite(only);
    else setPlaces({ output, found });
  };
  return (
    <>
      <TaskMarkdown
        markdown={output}
        environmentId={environmentId}
        cwd={props.cwd}
        onCiteText={onCite && citeText}
      />
      {places !== null && onCite ? (
        <QuotePlaceSheet places={places.found} onPick={cite} onClose={() => setPlaces(null)} />
      ) : null}
    </>
  );
}
