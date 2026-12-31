const HANDOFF_WAIT_MS = 2_500;

/**
 * Browsers never report that no app handles a URL scheme. A page that is still in front after the
 * wait is the only sign; the app opening, or the browser asking first, takes focus from it. An app
 * that starts slowly can still report "left" after "not-opened".
 */
export function watchAppHandoff(onOutcome: (outcome: "left" | "not-opened") => void): () => void {
  const listeners = new AbortController();
  const stop = () => {
    clearTimeout(timer);
    listeners.abort();
  };
  const leave = () => {
    stop();
    onOutcome("left");
  };
  const isInFront = () => document.visibilityState === "visible" && document.hasFocus();
  const timer = setTimeout(() => {
    if (isInFront()) onOutcome("not-opened");
    else leave();
  }, HANDOFF_WAIT_MS);
  const { signal } = listeners;
  window.addEventListener("blur", leave, { signal });
  window.addEventListener("pagehide", leave, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") leave();
    },
    { signal },
  );
  return stop;
}
