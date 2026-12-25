import * as Effect from "effect/Effect";

import { ToolCallFailure } from "./ToolFailures.ts";

/**
 * Names why a tool call failed when its handler answers with an error result of its own instead of
 * failing. `code` must come from a fixed list in the source, never from a message or a value.
 */
export const noteToolFailure = (code: string) =>
  Effect.map(ToolCallFailure, (failure) => {
    if (failure !== undefined) failure.code = code;
  });
