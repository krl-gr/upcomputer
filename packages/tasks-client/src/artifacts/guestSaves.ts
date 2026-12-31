import type { ArtifactGuestSave } from "@t3tools/tasks-contracts/artifactGuestPage";

/** `retry`: the save did not arrive, or came too soon. `refused`: it never will. */
export type GuestSaveOutcome = "saved" | "retry" | "refused";

type Patch = ArtifactGuestSave["patch"];

/**
 * What a guest did in the page, on its way to the owner's computer: one request at a time, with a
 * pause between them, so a page that saves on every key stays under the server's limit.
 */
export function createGuestSaves(options: {
  readonly send: (save: ArtifactGuestSave) => Promise<GuestSaveOutcome>;
  readonly pauseMs?: number;
  readonly retryMs?: number;
}) {
  const { send, pauseMs = 500, retryMs = 3_000 } = options;
  let waiting: ArtifactGuestSave | null = null;
  let sending: ArtifactGuestSave | null = null;
  let running: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = true;
  const listeners = new Set<(round: number) => void>();

  const run = (): Promise<void> => {
    if (running !== null || waiting === null || stopped) return running ?? Promise.resolve();
    clearTimeout(timer);
    timer = undefined;
    const save = waiting;
    waiting = null;
    sending = save;
    running = send(save)
      .catch((): GuestSaveOutcome => "retry")
      .then((outcome) => {
        sending = null;
        running = null;
        if (outcome === "refused") for (const listener of listeners) listener(save.round);
        // A newer patch may be there already; what did not arrive goes under it.
        if (outcome === "retry" && (waiting === null || waiting.round === save.round))
          waiting = { round: save.round, patch: { ...save.patch, ...waiting?.patch } };
        if (!stopped)
          timer = setTimeout(
            () => {
              timer = undefined;
              void run();
            },
            outcome === "retry" ? retryMs : pauseMs,
          );
      });
    return running;
  };

  return {
    add: (round: number, patch: Patch) => {
      waiting = { round, patch: waiting?.round === round ? { ...waiting.patch, ...patch } : patch };
      if (timer === undefined) void run();
    },
    /** What the server may not have yet, for a page that is built again. */
    unsaved: (round: number): Patch => ({
      ...(sending?.round === round ? sending.patch : {}),
      ...(waiting?.round === round ? waiting.patch : {}),
    }),
    /**
     * Everything unsaved, for the last request before the browser leaves the page: leaving also
     * cancels a save that is on its way, and the same patch twice does no harm.
     */
    take: (): ArtifactGuestSave | null => {
      const round = waiting?.round ?? sending?.round;
      if (round === undefined) return null;
      const save = {
        round,
        patch: { ...(sending?.round === round ? sending.patch : {}), ...waiting?.patch },
      };
      waiting = null;
      return save;
    },
    /** Calls back with the round of a save that was refused, so it is lost. */
    onRefused: (listener: (round: number) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Sends until the returned function stops it. */
    start: () => {
      stopped = false;
      void run();
      return () => {
        stopped = true;
        clearTimeout(timer);
        timer = undefined;
      };
    },
  };
}
