import type { FirstRunAgentFailureReason } from "@t3tools/contracts/server";
import { useSyncExternalStore } from "react";

import type { FirstRunAgentStatus } from "./upComputerOnboarding.logic";

/*
 * Design preview, development builds only. In the console, `firstRunAgentPreview("line", "timeout")`
 * forces one setup state, a third argument "screen" shows it before the app opens, and no arguments end it.
 */

/** `line`: under the message box. `page`: in its place. `today`: the look before this design. */
export type FirstRunAgentDesign = "line" | "page" | "today";

const STATES = {
  downloading: { kind: "preparing", progress: 0.42, slow: false },
  starting: { kind: "preparing", progress: null, slow: false },
  slow: { kind: "preparing", progress: null, slow: true },
  retrying: { kind: "preparing", progress: null, slow: false },
  timeout: failed("startup_timeout", "Your agent is taking too long to start."),
  download: failed("install_download", "Could not download OpenCode."),
  install: failed("install_write", "Could not install OpenCode."),
  locked: failed("install_locked", "OpenCode's files are in use."),
  blocked: failed("blocked", "OpenCode was blocked or removed."),
  settings: failed("config_invalid", "OpenCode's settings file is not valid."),
  data: failed("data_unusable", "OpenCode cannot open its data."),
  models: failed("models_missing", "OpenCode reported no models."),
  auth: failed("auth", "OpenCode is not signed in."),
  stopped: failed("exited", "OpenCode exited while starting."),
  ready: null,
} satisfies Record<string, FirstRunAgentStatus | null>;

function failed(reason: FirstRunAgentFailureReason, message: string): FirstRunAgentStatus {
  return { kind: "failed", reason, message };
}

export type FirstRunAgentPreviewState = keyof typeof STATES;

export interface FirstRunAgentPreview {
  readonly design: FirstRunAgentDesign;
  readonly state: FirstRunAgentPreviewState;
  /** `screen` is the page before the app opens, after "Install a free agent". */
  readonly place: "chat" | "screen";
}

const STORAGE_KEY = "upcomputer:first-run-agent-preview";
const listeners = new Set<() => void>();
let current: FirstRunAgentPreview | null = read();

function read(): FirstRunAgentPreview | null {
  if (!import.meta.env.DEV || typeof localStorage === "undefined") return null;
  const [design, state, place] = (localStorage.getItem(STORAGE_KEY) ?? "").split(" ");
  if (design !== "line" && design !== "page" && design !== "today") return null;
  if (state === undefined || !Object.hasOwn(STATES, state)) return null;
  return {
    design,
    state: state as FirstRunAgentPreviewState,
    place: place === "screen" ? "screen" : "chat",
  };
}

function setPreview(next: FirstRunAgentPreview | null) {
  current = next;
  if (next === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, `${next.design} ${next.state} ${next.place}`);
  for (const listener of listeners) listener();
}

if (import.meta.env.DEV && typeof window !== "undefined") {
  Object.assign(window, {
    firstRunAgentPreview: (
      design?: FirstRunAgentDesign,
      state: FirstRunAgentPreviewState = "timeout",
      place: FirstRunAgentPreview["place"] = "chat",
    ) => setPreview(design === undefined ? null : { design, state, place }),
  });
}

export function useFirstRunAgentPreview(): FirstRunAgentPreview | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    () => null,
  );
}

/** What `useFirstRunAgentStatus` returns while a state is forced. Try again plays through to ready. */
export function previewFirstRunAgentStatus(preview: FirstRunAgentPreview) {
  return {
    status: STATES[preview.state],
    installed: preview.state !== "downloading" && preview.state !== "retrying",
    retrying: preview.state === "retrying",
    retry: () => {
      const steps = ["retrying", "downloading", "starting", "ready"] as const;
      steps.forEach((state, index) =>
        window.setTimeout(() => setPreview({ ...preview, state }), index * 1_400),
      );
    },
  };
}
