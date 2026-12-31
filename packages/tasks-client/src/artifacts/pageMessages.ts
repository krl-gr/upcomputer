import { ArtifactStateInput } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

/** What the person picked in the page while annotating, in the frame's own coordinates. */
export interface ArtifactPick {
  readonly label: string;
  readonly selector: string;
  readonly html: string;
  readonly tag: string;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
}

export type ArtifactPageMessage =
  | { readonly type: "ready" }
  | { readonly type: "state"; readonly patch: ArtifactStateInput["patch"] }
  | { readonly type: "pick"; readonly pick: ArtifactPick }
  | { readonly type: "escape" }
  /** Whether the page is dark where the phone's status bar covers it; null when it cannot tell. */
  | { readonly type: "top"; readonly dark: boolean | null }
  | { readonly type: "link"; readonly href: string }
  /** A message for the chat. `refusal` says why it may not go there; the page is told either way. */
  | {
      readonly type: "send";
      readonly id: number;
      readonly text: string;
      readonly refusal: string | null;
    };

/** The longest message a page may send to the chat, in characters. */
export const ARTIFACT_MAX_MESSAGE_LENGTH = 20_000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isPatch = Schema.is(ArtifactStateInput.fields.patch);

const text = (value: unknown, limit: number) =>
  typeof value === "string" ? value.slice(0, limit) : "";
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

function readPick(message: Record<string, unknown>): ArtifactPick {
  const rect = isRecord(message.rect) ? message.rect : {};
  return {
    label: text(message.label, 200),
    selector: text(message.selector, 500),
    html: text(message.html, 600),
    tag: text(message.tag, 40) || "element",
    rect: {
      x: number(rect.x),
      y: number(rect.y),
      width: number(rect.width),
      height: number(rect.height),
    },
  };
}

export const ARTIFACT_SEND_NEEDS_PERSON = "A message is only sent when the person clicks or taps.";

function sendRefusal(message: string, byPerson: boolean): string | null {
  if (!byPerson) return ARTIFACT_SEND_NEEDS_PERSON;
  if (message.trim() === "") return "The message is empty.";
  if (message.length > ARTIFACT_MAX_MESSAGE_LENGTH)
    return `The message is longer than ${ARTIFACT_MAX_MESSAGE_LENGTH} characters.`;
  return null;
}

/**
 * Reads what a page posted through its bridge. A page may send anything, so most of it is null.
 * `byPerson` is the app's own word that someone just clicked or tapped in the page: a script could
 * ask to follow a link or to send a message on its own.
 */
export function readArtifactPageMessage(
  data: unknown,
  byPerson: boolean,
): ArtifactPageMessage | null {
  if (!isRecord(data)) return null;
  switch (data.upArtifact) {
    case "ready":
    case "escape":
      return { type: data.upArtifact };
    case "state":
      return isPatch(data.patch) ? { type: "state", patch: data.patch } : null;
    case "pick":
      return { type: "pick", pick: readPick(data) };
    case "top":
      return typeof data.dark === "boolean" || data.dark === null
        ? { type: "top", dark: data.dark }
        : null;
    case "link":
      return byPerson && typeof data.href === "string" ? { type: "link", href: data.href } : null;
    case "send":
      return typeof data.id === "number" && typeof data.text === "string"
        ? {
            type: "send",
            id: data.id,
            text: data.text,
            refusal: sendRefusal(data.text, byPerson),
          }
        : null;
    default:
      return null;
  }
}

/** Sends a page's message to the chat unless it was refused, and makes the answer for the page. */
export async function answerArtifactSend(
  message: Extract<ArtifactPageMessage, { type: "send" }>,
  send: (text: string) => Promise<void>,
) {
  const answer = (error: string | null) => ({ upArtifact: "sent", id: message.id, error });
  if (message.refusal !== null) return answer(message.refusal);
  try {
    await send(message.text);
    return answer(null);
  } catch (error) {
    return answer(error instanceof Error ? error.message : "The message was not sent.");
  }
}

/** A version's data as Markdown: JSON as a code block, anything else as the Markdown it is. */
export function artifactDataMarkdown(data: string): string {
  try {
    return `\`\`\`json\n${JSON.stringify(JSON.parse(data), null, 2)}\n\`\`\``;
  } catch {
    return data;
  }
}
