/** A temporary state of the viewer, which a pill beside the menu button names and leaves. */
export type ArtifactViewerState = "annotating" | "data" | "old" | "updating" | null;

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
}): ArtifactViewerState {
  if (input.annotating) return "annotating";
  if (input.showsData) return "data";
  if (input.shown !== input.current) return "old";
  const waits = input.onScreen !== undefined && input.onScreen !== input.shown;
  return waits && !input.failed ? "updating" : null;
}
