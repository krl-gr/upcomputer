import { createAppErrorReporter } from "@t3tools/client-runtime/ui-analytics";

export { createAppErrorReporter };

export const appErrorReporter = createAppErrorReporter();

/**
 * Reports errors nothing else handled. A script from another origin, such as
 * a browser extension on the hosted app, is not ours to report.
 */
export function installGlobalErrorTelemetry(
  target: EventTarget,
  options: {
    readonly origin: string;
    readonly reporter: Pick<ReturnType<typeof createAppErrorReporter>, "report">;
  },
): () => void {
  const onError = (event: Event) => {
    const { error, filename } = event as ErrorEvent;
    // A cross-origin script error arrives without the error.
    if (error === undefined || error === null) return;
    if (filename) {
      try {
        if (new URL(filename, options.origin).origin !== options.origin) return;
      } catch {
        return;
      }
    }
    options.reporter.report(error, "uncaught");
  };
  const onRejection = (event: Event) => {
    options.reporter.report((event as PromiseRejectionEvent).reason, "unhandled_rejection");
  };
  target.addEventListener("error", onError);
  target.addEventListener("unhandledrejection", onRejection);
  return () => {
    target.removeEventListener("error", onError);
    target.removeEventListener("unhandledrejection", onRejection);
  };
}
