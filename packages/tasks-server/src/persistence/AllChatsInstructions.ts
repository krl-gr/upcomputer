import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import {
  ServerSettingsService,
  setProjectUserInstructions,
} from "../../../../apps/server/src/extensionApi.ts";

/**
 * Core's side of the "all chats" instructions, which it adds to every provider
 * session. The global text lives there, as the `customInstructions` server
 * setting. A project's addition lives in TaskPromptSettingsStore, which hands
 * it over here, and so does the history of both.
 */
export interface AllChatsInstructionsShape {
  readonly get: Effect.Effect<string, AllChatsInstructionsError>;
  readonly set: (text: string) => Effect.Effect<void, AllChatsInstructionsError>;
  /** Gives core a project's addition for the project's next sessions and turns. */
  readonly applyProject: (projectId: string, text: string) => Effect.Effect<void>;
}

export interface AllChatsInstructionsError {
  readonly _tag: "AllChatsInstructionsError";
  readonly message: string;
}

export class AllChatsInstructions extends Context.Service<
  AllChatsInstructions,
  AllChatsInstructionsShape
>()("@t3tools/tasks-server/persistence/AllChatsInstructions") {}

const settingsError = (cause: unknown): AllChatsInstructionsError => ({
  _tag: "AllChatsInstructionsError",
  message: `Could not access the all-chats instructions setting: ${
    cause instanceof Error ? cause.message : String(cause)
  }`,
});

export const AllChatsInstructionsLive = Layer.effect(
  AllChatsInstructions,
  Effect.gen(function* () {
    const settings = yield* ServerSettingsService;
    return {
      get: settings.getSettings.pipe(
        Effect.map((value) => value.customInstructions),
        Effect.mapError(settingsError),
      ),
      set: Effect.fn("AllChatsInstructions.set")(function* (text) {
        yield* settings
          .updateSettings({ customInstructions: text })
          .pipe(Effect.mapError(settingsError));
      }),
      applyProject: Effect.fn("AllChatsInstructions.applyProject")((projectId, text) =>
        Effect.sync(() => setProjectUserInstructions(projectId, text)),
      ),
    };
  }),
);
