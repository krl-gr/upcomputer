import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { AppView, ClientTelemetryEvent } from "@t3tools/contracts/server";

import { appAtomRegistry } from "../../state/atom-registry";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import { serverEnvironment } from "../../state/server";
import {
  appErrorReporter,
  currentAnalyticsView,
  subscribeAnalyticsView,
  uiTapReporter,
} from "./uiAnalytics";

// Redirects and screens that replace themselves on mount settle within this time; only the
// screen the person lands on is reported.
const VIEW_SETTLE_MS = 500;

function recordClientEvent(environmentId: EnvironmentId, input: ClientTelemetryEvent) {
  void runAtomCommand(
    appAtomRegistry,
    serverEnvironment.recordClientEvent,
    { environmentId, input },
    { reportFailure: false, reportDefect: false },
  );
}

/**
 * Reports screen views, taps and unhandled errors to the first connected computer, whose server
 * applies its install's telemetry opt-out and adds the phone's surface and OS. Nothing is sent
 * or held for views and taps while no computer is connected; a new connection hears the current
 * view again.
 */
export function installUiAnalytics(): () => void {
  let environmentId: EnvironmentId | null = null;
  let lastSentView: AppView | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleView = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (environmentId === null || currentAnalyticsView() === lastSentView) return;
    const target = environmentId;
    timer = setTimeout(() => {
      timer = null;
      const view = currentAnalyticsView();
      if (view === lastSentView) return;
      lastSentView = view;
      recordClientEvent(target, { event: "app.view.opened", view });
    }, VIEW_SETTLE_MS);
  };

  const onConnections = () => {
    const next = appAtomRegistry.get(connectedEnvironmentIdsAtom)[0] ?? null;
    if (next === environmentId) return;
    environmentId = next;
    lastSentView = null;
    if (next === null) {
      uiTapReporter.setSender(null);
      appErrorReporter.setSender(null);
    } else {
      uiTapReporter.setSender((event) => recordClientEvent(next, event));
      appErrorReporter.setSender((event) => recordClientEvent(next, event));
    }
    scheduleView();
  };

  const unsubscribeConnections = appAtomRegistry.subscribe(
    connectedEnvironmentIdsAtom,
    onConnections,
    { immediate: true },
  );
  const unsubscribeView = subscribeAnalyticsView(scheduleView);
  return () => {
    unsubscribeConnections();
    unsubscribeView();
    if (timer !== null) clearTimeout(timer);
    uiTapReporter.setSender(null);
    appErrorReporter.setSender(null);
  };
}
