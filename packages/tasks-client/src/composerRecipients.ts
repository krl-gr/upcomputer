const MAX_MENU_RECIPIENTS = 8;

interface NamedRecipient {
  readonly id?: string | undefined;
  /** The id a sent message names it by, when the menu's `id` is not that one. */
  readonly sentId?: string | undefined;
  readonly name: string;
}

const fold = (text: string) => text.normalize("NFC").toLowerCase();
const sameName = (left: string, right: string) => fold(left) === fold(right);

/** Whether two recipients' names read the same to the mention parser. */
export const sameComposerRecipientName = sameName;

/**
 * The recipients an `@` query names, best first: names that start with it, then names with a
 * word that does, then names that contain it. Ties keep the given order.
 */
export function matchComposerRecipients<R extends NamedRecipient>(
  recipients: ReadonlyArray<R>,
  query: string,
): R[] {
  const needle = fold(query.trim());
  const rank = (name: string) => {
    const lower = fold(name);
    if (lower.startsWith(needle)) return 0;
    if (lower.split(/\s+/u).some((word) => word.startsWith(needle))) return 1;
    return lower.includes(needle) ? 2 : null;
  };
  return (
    recipients
      .flatMap((recipient, index) => {
        const score = rank(recipient.name);
        return score === null ? [] : [{ recipient, score, index }];
      })
      // `flatMap` returned a new array; Hermes has no `toSorted`.
      .sort((left, right) => left.score - right.score || left.index - right.index)
      .slice(0, MAX_MENU_RECIPIENTS)
      .map(({ recipient }) => recipient)
  );
}

/**
 * Leaves out the environment's threads that are a recipient's own chat, so the `@` menu offers
 * that name once, as the recipient, and never as a thread to attach.
 */
export function withoutComposerRecipientChats<
  S extends { readonly environmentId: string; readonly id: string },
>(
  shells: ReadonlyArray<S>,
  environmentId: string,
  recipients: ReadonlyArray<{ readonly chatThreadId?: string | undefined }>,
): ReadonlyArray<S> {
  const chats = new Set(recipients.flatMap((recipient) => recipient.chatThreadId ?? []));
  if (chats.size === 0) return shells;
  return shells.filter((shell) => shell.environmentId !== environmentId || !chats.has(shell.id));
}

const quotedMention = (value: string) => `@"${value.replace(/["\\]/gu, "\\$&")}"`;

/**
 * What the composer writes for a chosen recipient: quoted when the token has a space, slash, or
 * quote, as the editor's `@"…"` mention, so the whole token shows as one chip.
 */
export const composerRecipientMention = (value: string) =>
  /^[^\s@"/]+$/u.test(value) ? `@${value} ` : `${quotedMention(value)} `;

const idsOf = ({ id, sentId }: NamedRecipient) =>
  [id, sentId].flatMap((value) => (value === undefined ? [] : [value.normalize("NFC")]));

const sameId = (recipient: NamedRecipient, key: string) =>
  idsOf(recipient).includes(key.normalize("NFC"));

/** The recipient a mention names, by id first so duplicate names stay distinct, then by name. */
export const findComposerRecipient = <R extends NamedRecipient>(
  recipients: ReadonlyArray<R>,
  key: string,
) =>
  recipients.find((recipient) => sameId(recipient, key)) ??
  recipients.find((recipient) => sameName(recipient.name, key.normalize("NFC")));

const QUOTED_NAME = /^"((?:\\.|[^"\\])*)"/u;
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;
// Punctuation that ends a sentence after the mention, unless a word follows it, as in a file name.
const JOINING_PUNCTUATION = /[./\\]/u;
// What follows a mention that opens the message, such as "@Nova, check the build".
const LEADING_SEPARATOR = /^[\s,;:.!?]*/u;

const startsMention = (text: string, at: number) =>
  text.charAt(at) === "@" && (at === 0 || !WORD_CHARACTER.test(text.charAt(at - 1)));

const endsMention = (text: string, at: number) => {
  const next = text.charAt(at);
  if (next === "") return true;
  if (WORD_CHARACTER.test(next) || next === "-") return false;
  return !(JOINING_PUNCTUATION.test(next) && WORD_CHARACTER.test(text.charAt(at + 1)));
};

export interface ComposerRecipientMention<R> {
  readonly recipient: R;
  readonly start: number;
  readonly end: number;
  /** Named by id, as the `@` menu writes it, so it is exact even when the name is shared. */
  readonly picked: boolean;
}

/** The recipient mentioned at `at`, quoted or not; unquoted, the longest NFC token wins. */
function mentionAt<R extends NamedRecipient>(
  text: string,
  at: number,
  recipients: ReadonlyArray<R>,
): ComposerRecipientMention<R> | null {
  const quoted = QUOTED_NAME.exec(text.slice(at + 1));
  if (quoted) {
    const end = at + 1 + quoted[0].length;
    const key = quoted[1]!.replace(/\\(.)/gu, "$1");
    const recipient = findComposerRecipient(recipients, key);
    return recipient === undefined || !endsMention(text, end)
      ? null
      : { recipient, start: at, end, picked: sameId(recipient, key) };
  }
  const matches: Array<{ readonly recipient: R; readonly length: number; readonly byId: boolean }> =
    [];
  for (const candidate of recipients) {
    const id = idsOf(candidate).find(
      (value) => text.startsWith(value, at + 1) && endsMention(text, at + 1 + value.length),
    );
    if (id !== undefined) {
      matches.push({ recipient: candidate, length: id.length, byId: true });
      continue;
    }
    const normalizedName = candidate.name.normalize("NFC");
    const nameEnd = at + 1 + normalizedName.length;
    if (sameName(text.slice(at + 1, nameEnd), normalizedName) && endsMention(text, nameEnd)) {
      matches.push({ recipient: candidate, length: normalizedName.length, byId: false });
    }
  }
  // The phone runs this too, and Hermes has no `toSorted`.
  const best = matches.sort(
    (left, right) => right.length - left.length || Number(right.byId) - Number(left.byId),
  )[0];
  return best === undefined
    ? null
    : { recipient: best.recipient, start: at, end: at + 1 + best.length, picked: best.byId };
}

/** Every mention in the text that names a recipient, picked or typed, in order. */
export function collectComposerRecipientMentions<R extends NamedRecipient>(
  text: string,
  recipients: ReadonlyArray<R>,
): ReadonlyArray<ComposerRecipientMention<R>> {
  const mentions: Array<ComposerRecipientMention<R>> = [];
  if (recipients.length === 0) return mentions;
  for (let at = text.indexOf("@"); at !== -1; at = text.indexOf("@", at + 1)) {
    if (!startsMention(text, at)) continue;
    const mention = mentionAt(text, at, recipients);
    if (mention === null) continue;
    mentions.push(mention);
    at = mention.end - 1;
  }
  return mentions;
}

/**
 * The mentions that can show the recipient's picture: a typed name that two recipients share
 * could be either of them, so it stays text.
 */
export const clearComposerRecipientMentions = <R extends NamedRecipient>(
  text: string,
  recipients: ReadonlyArray<R>,
) =>
  collectComposerRecipientMentions(text, recipients).filter(
    ({ recipient, picked }) =>
      picked || recipients.filter((other) => sameName(other.name, recipient.name)).length === 1,
  );

/**
 * The recipient an editor's `@` token names with all of its text. The token shows as one chip,
 * so with more in it, as in "@Nova's", a chip with only the name would hide the rest.
 */
export const clearComposerRecipientOfToken = <R extends NamedRecipient>(
  value: string,
  recipients: ReadonlyArray<R>,
): R | null => {
  const token = composerRecipientMention(value).trimEnd();
  const mention = clearComposerRecipientMentions(token, recipients)[0];
  return mention?.start === 0 && mention.end === token.length ? mention.recipient : null;
};

/**
 * The text as it is sent: a recipient picked from the `@` menu reads as its `@Name`, or as
 * `@` and `sentId` when another recipient shares the name, so whoever reads it can tell which.
 */
export function writeComposerRecipients<R extends NamedRecipient>(
  text: string,
  recipients: ReadonlyArray<R>,
  sentId: (recipient: R) => string,
): string {
  let written = "";
  let from = 0;
  for (const { recipient, start, end, picked } of collectComposerRecipientMentions(
    text,
    recipients,
  )) {
    if (!picked) continue;
    const shared = recipients.some(
      (other) => other !== recipient && sameName(other.name, recipient.name),
    );
    // Unquoted, "@Release" before "helper" would read as the recipient "Release helper".
    const plain = `@${recipient.name}`;
    const read = shared ? null : mentionAt(plain + text.slice(end), 0, recipients);
    written += text.slice(from, start);
    if (shared) written += composerRecipientMention(sentId(recipient)).trimEnd();
    else if (read?.recipient === recipient && read.end === plain.length) written += plain;
    else written += quotedMention(recipient.name);
    from = end;
  }
  return written + text.slice(from);
}

export interface ComposerRecipientMessage<R> {
  readonly recipient: R;
  readonly text: string;
}

/**
 * The recipient a prompt is addressed to: only the one whose mention, picked or typed, opens the
 * message. That mention is dropped with the punctuation after it. Recipients named later are
 * what the message is about, so they stay in the text and never change where it goes.
 */
export function parseComposerRecipientMessage<R extends NamedRecipient>(
  prompt: string,
  recipients: ReadonlyArray<R>,
): ComposerRecipientMessage<R> | null {
  const text = prompt.normalize("NFC").trim();
  const opening = text.startsWith("@") ? mentionAt(text, 0, recipients) : null;
  if (opening === null) return null;
  const rest = text.slice(opening.end);
  return {
    recipient: opening.recipient,
    text: rest.slice(LEADING_SEPARATOR.exec(rest)![0].length),
  };
}
