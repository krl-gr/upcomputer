import type { TurnContext } from "../../../../apps/server/src/orchestration-v2/TurnContext.ts";

/** Something a bot's turn adds to its own context, sent again only for what changed. */
export interface TurnNote {
  /** For a conversation that holds none of it. */
  readonly text: string;
  /** For one that last got the note with this `seen`; empty when nothing changed. */
  readonly since: (seen: string | undefined) => string;
  /** One line. */
  readonly seen: string;
}

/** A turn's marker holds the bot's own, one line of JSON, then a line for each note's `seen`. */
export const splitMarker = (marker: string | undefined) => {
  const [own, ...seen] = marker?.split("\n") ?? [];
  return { own, seen };
};

/** Adds the notes, always given in the same order, and what the conversation now holds of them. */
export const withTurnNotes = (
  context: TurnContext,
  notes: ReadonlyArray<TurnNote | null>,
  seen: ReadonlyArray<string>,
): TurnContext =>
  context.marker === undefined || notes.every((note) => note === null)
    ? context
    : {
        ...context,
        text: `${context.text}${notes.map((note) => note?.text ?? "").join("")}`,
        // A note missing this time keeps its place, so it is not sent again when it is back.
        marker: [
          context.marker,
          ...notes.map((note, index) => note?.seen ?? seen[index] ?? ""),
        ].join("\n"),
        ...(context.update === undefined
          ? {}
          : {
              update: `${context.update}${notes
                .map((note, index) => note?.since(seen[index] || undefined) ?? "")
                .join("")}`,
            }),
      };
