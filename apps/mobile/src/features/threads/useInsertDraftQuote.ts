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
 * Adds a chip's source to a draft: at its caret, or after its text (`atEnd`) for a draft no composer
 * shows. False, with the draft unchanged, when the message would be too long to send.
 */
export function insertDraftReference(
  draftKey: string,
  source: string,
  options?: { readonly atEnd: boolean },
): boolean {
  const end = getComposerDraftSnapshot(draftKey).text.length;
  const target = captureComposerDraftInsertion(
    draftKey,
    options?.atEnd ? { start: end, end } : undefined,
  );
  const prefix = target.start > 0 && !/\s/.test(target.text[target.start - 1]!) ? " " : "";
  const value = `${prefix}${source} `;
  const text = target.text.slice(0, target.start) + value + target.text.slice(target.end);
  if (!assistantCitationDraftWithinLimit(text)) return false;
  insertComposerDraftText(draftKey, value, target);
  return true;
}

/** Adds a quote to a draft. One that does not fit is not added; an alert says so. */
export function useInsertDraftQuote() {
  const gt = useGT();
  return (
    draftKey: string,
    citation: AssistantCitation,
    options?: { readonly atEnd: boolean },
  ): boolean => {
    if (insertDraftReference(draftKey, serializeAssistantCitation(citation), options)) return true;
    Dialog.alert(
      gt`Could not add quote`,
      gt`This quote would make the message too long to send. Shorten the draft or select less text.`,
    );
    return false;
  };
}
