import type { AssistantCitation } from "@t3tools/contracts/assistantCitations";
import { serializeAssistantCitation } from "@t3tools/shared/assistantCitations";
import { useGT } from "gt-react-native";

import * as Dialog from "../../components/ui/Dialog";
import { assistantCitationDraftWithinLimit } from "../../lib/composerContext";
import {
  captureComposerDraftInsertion,
  getComposerDraftSnapshot,
  insertComposerDraftText,
} from "../../state/use-composer-drafts";

/**
 * Adds a quote to a draft: at its caret, or after its text (`atEnd`) for a draft no composer shows.
 * A quote that would make the message too long to send is not added; an alert says so.
 */
export function useInsertDraftQuote() {
  const gt = useGT();
  return (
    draftKey: string,
    citation: AssistantCitation,
    options?: { readonly atEnd: boolean },
  ): boolean => {
    const end = getComposerDraftSnapshot(draftKey).text.length;
    const target = captureComposerDraftInsertion(
      draftKey,
      options?.atEnd ? { start: end, end } : undefined,
    );
    const prefix = target.start > 0 && !/\s/.test(target.text[target.start - 1]!) ? " " : "";
    const value = `${prefix}${serializeAssistantCitation(citation)} `;
    const text = target.text.slice(0, target.start) + value + target.text.slice(target.end);
    if (!assistantCitationDraftWithinLimit(text)) {
      Dialog.alert(
        gt`Could not add quote`,
        gt`This quote would make the message too long to send. Shorten the draft or select less text.`,
      );
      return false;
    }
    insertComposerDraftText(draftKey, value, target);
    return true;
  };
}
