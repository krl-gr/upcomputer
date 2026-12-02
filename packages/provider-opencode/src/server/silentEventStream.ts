import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

// OpenCode 1.x heartbeats every 10-30 seconds; longer silence means stuck, not idle.
const SILENT_STREAM_TIMEOUT = "45 seconds";

export class OpenCodeSilentStreamError extends Schema.TaggedError<OpenCodeSilentStreamError>()(
  "OpenCodeSilentStreamError",
  {},
) {
  override get message(): string {
    return "The OpenCode server sent no events, not even heartbeats, for 45 seconds.";
  }
}

/**
 * Fails the stream once it stays silent for 45 seconds. Servers older than
 * `server.heartbeat` go quiet whenever they idle, so only a stream that has
 * sent a heartbeat is ever judged.
 */
export const failSilentOpenCodeEvents = <A extends { readonly type: string }, E>(
  events: Stream.Stream<A, E>,
): Stream.Stream<A, E | OpenCodeSilentStreamError> =>
  Stream.transformPull(events, (pull) =>
    Effect.sync(() => {
      let heartbeats = false;
      return Effect.suspend(() =>
        heartbeats
          ? pull.pipe(
              Effect.timeoutOrElse({
                duration: SILENT_STREAM_TIMEOUT,
                orElse: () => Effect.fail(new OpenCodeSilentStreamError()),
              }),
            )
          : pull,
      ).pipe(
        Effect.tap((chunk) =>
          Effect.sync(() => {
            heartbeats ||= chunk.some((event) => event.type === "server.heartbeat");
          }),
        ),
      );
    }),
  );

const isSilentStreamError = Schema.is(OpenCodeSilentStreamError);

/** The reason shown in the chat when the event stream ends a turn. */
export const openCodeEventStreamLossReason = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) && isSilentStreamError(Cause.squash(exit.cause))
    ? "it stopped responding for 45 seconds"
    : "it lost its connection to Up.computer";
