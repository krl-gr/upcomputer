import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  clearComposerRecipientMentions,
  composerRecipientMention,
} from "@t3tools/tasks-client/composerRecipients";
import { useNavigate } from "@tanstack/react-router";
import { NodeViewWrapper } from "@tiptap/react";
import { useGT } from "gt-react";
import { createContext, type ReactNode, use } from "react";

import { ComposerContextActionsContext } from "../components/composerContextActions";
import { ContextChip, ContextChipLabel } from "../components/ContextChip";
import type { ExperimentalWebComposerRecipient } from "../product/WebFeature";
import { useProductComposerRecipients } from "./composerRecipients";

type Recipient = Pick<ExperimentalWebComposerRecipient, "name" | "description" | "icon">;

function RecipientChipContent({ recipient }: { readonly recipient: Recipient }) {
  const Icon = recipient.icon;
  return (
    <>
      {Icon ? <Icon className="size-[1.2em]" /> : null}
      <ContextChipLabel>{recipient.name}</ContextChipLabel>
    </>
  );
}

/** A recipient named in a draft, drawn inert, as the collapsed composer shows it. */
export function RecipientChip({ recipient }: { readonly recipient: Recipient }) {
  return (
    <ContextChip shape="mention" title={recipient.description}>
      <RecipientChipContent recipient={recipient} />
    </ContextChip>
  );
}

/** The recipient a file-like `@` mention names; a file from the `@` menu is a link, not `@name`. */
export const useMentionedRecipient = (environmentId: EnvironmentId | null, path: string) =>
  clearComposerRecipientMentions(
    composerRecipientMention(path),
    useProductComposerRecipients(environmentId, null),
  )[0]?.recipient ?? null;

/**
 * Reactive recipient chip node for the Tiptap mention view: subscribes to the environment's
 * recipients so restored drafts update once bots load.
 */
export function useComposerRecipientChipNode(path: string, source: string, className: string) {
  const { environmentId } = use(ComposerContextActionsContext);
  const recipient = useMentionedRecipient(source.startsWith("[") ? null : environmentId, path);
  if (recipient === null) return null;
  return (
    <NodeViewWrapper as="span" className={className}>
      <ContextChip
        shape="mention"
        title={recipient.description}
        contentEditable={false}
        spellCheck={false}
      >
        <RecipientChipContent recipient={recipient} />
      </ContextChip>
    </NodeViewWrapper>
  );
}

/** The environment whose recipients a sent message can name; null where `@` names nobody. */
export const RecipientMentionsContext = createContext<EnvironmentId | null>(null);

/** Whether text could name a recipient, before anyone knows which recipients there are. */
export const mayMentionRecipient = (text: string) =>
  /(?:^|[^\p{L}\p{N}_])@["\p{L}\p{N}]/u.test(text);

function SentRecipientChip(props: {
  readonly recipient: ExperimentalWebComposerRecipient;
  readonly source: string;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  return (
    <ContextChip
      shape="mention"
      render={<button type="button" />}
      aria-label={gt`Open ${{ name: props.recipient.name }}'s chat`}
      data-markdown-copy={props.source}
      onClick={() => props.recipient.open({ navigate })}
    >
      <RecipientChipContent recipient={props.recipient} />
    </ContextChip>
  );
}

/** The chips for the recipients a sent or queued message names. */
export function useRecipientMentionChips(
  text: string,
  environmentId: EnvironmentId | null,
): ReadonlyArray<{ readonly start: number; readonly end: number; readonly node: ReactNode }> {
  const recipients = useProductComposerRecipients(
    environmentId !== null && mayMentionRecipient(text) ? environmentId : null,
    null,
  );
  return clearComposerRecipientMentions(text, recipients).map(({ recipient, start, end }) => ({
    start,
    end,
    node: (
      <SentRecipientChip
        key={`${start}:recipient`}
        recipient={recipient}
        source={text.slice(start, end)}
      />
    ),
  }));
}
