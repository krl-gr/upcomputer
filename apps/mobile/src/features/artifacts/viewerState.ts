import type { ArtifactGuestStatus } from "@t3tools/tasks-client/artifacts/guestLinks";

/** A temporary state of the viewer, which a pill beside the menu button names and leaves. */
export type ArtifactViewerState =
  | "annotating"
  | "data"
  | "guest-review"
  | "old"
  | "updating"
  | "guest-changed"
  | "guest-open"
  | null;

/** The one state to name: what the person started comes before what the versions are doing. */
export function artifactViewerState(input: {
  readonly annotating: boolean;
  readonly showsData: boolean;
  /** The version asked for, and the latest there is. */
  readonly shown: number;
  readonly current: number;
  /** The version on screen, which stays until the one asked for has loaded. */
  readonly onScreen: number | undefined;
  readonly failed: boolean;
  /** The owner looks at what a guest did. */
  readonly reviewing: boolean;
  readonly guest: ArtifactGuestStatus["kind"] | undefined;
}): ArtifactViewerState {
  if (input.annotating) return "annotating";
  if (input.showsData) return "data";
  if (input.reviewing) return "guest-review";
  if (input.shown !== input.current) return "old";
  const waits = input.onScreen !== undefined && input.onScreen !== input.shown;
  if (waits && !input.failed) return "updating";
  return input.guest ? `guest-${input.guest}` : null;
}

/** A page up for this long works: what stops it later is the phone taking its memory back. */
const SETTLED_MS = 30_000;

export interface ArtifactPageRun {
  readonly id: number;
  /** The run before this one stopped before it settled. */
  readonly retry: boolean;
}

export const FIRST_PAGE_RUN: ArtifactPageRun = { id: 1, retry: false };

/** The run after a page's process stopped, or null when the page itself keeps stopping it. */
export function nextPageRun(run: ArtifactPageRun, upFor: number): ArtifactPageRun | null {
  const settled = upFor >= SETTLED_MS;
  return !settled && run.retry ? null : { id: run.id + 1, retry: !settled };
}

/** Long enough for a large page on a slow phone; a page that takes longer still gets its place. */
export const PAGE_QUIET_MS = 20_000;

/**
 * Tells when a page has been silent for too long before it was ready, and when it speaks after
 * all: a page that never starts says nothing, and a slow one cannot say that it is slow.
 */
export function watchPage(onQuiet: (quiet: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ready = false;
  const stop = () => clearTimeout(timer);
  return {
    /** The page or the document around it said something; `isReady` when nothing more is awaited. */
    heard: (isReady: boolean) => {
      stop();
      ready ||= isReady;
      onQuiet(false);
      if (!ready) timer = setTimeout(() => onQuiet(true), PAGE_QUIET_MS);
    },
    stop,
  };
}
