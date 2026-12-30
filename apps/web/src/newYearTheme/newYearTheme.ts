import type { NewYearTheme } from "@t3tools/contracts/settings";

import {
  getClientSettings,
  isClientSettingsHydrated,
  subscribeClientSettings,
  subscribeClientSettingsHydration,
  updateClientSettings,
} from "../hooks/useSettings";
import type { NewYearLook } from "./scene/newYearLook";

/*
 * The always-loaded half of the New Year themes: the choice, and where the app has room for the
 * scene. Palettes, drawing code, styles and pictures are in `scene/`, which loads only once a
 * theme is on.
 */

export type NewYearScene = Exclude<NewYearTheme, "off">;

/** `hero` shows the scene in full; `chat` fades it behind the messages. */
export type NewYearView = "hero" | "chat";

export interface NewYearStageEntry {
  /** The page area the scene shows through. */
  readonly area: HTMLElement;
  readonly view: NewYearView;
  /** The right panel is open beside the chat, so the picture does not end the page. */
  readonly besidePanel: boolean;
}

const stages: NewYearStageEntry[] = [];
const composers = new Set<HTMLElement>();
const stageListeners = new Set<() => void>();
const sendListeners = new Set<() => void>();
let notifyQueued = false;

/** One notice per task, so a view that hands over to the next one never shows a gap. */
function notifyStage(): void {
  if (notifyQueued) return;
  notifyQueued = true;
  queueMicrotask(() => {
    notifyQueued = false;
    for (const listener of stageListeners) listener();
  });
}

export const currentNewYearStage = (): NewYearStageEntry | null => stages.at(-1) ?? null;
export const newYearComposers = (): ReadonlySet<HTMLElement> => composers;

export function registerNewYearStage(
  marker: HTMLElement,
  view: NewYearView,
  besidePanel: boolean,
): () => void {
  const area = marker.closest<HTMLElement>('[data-slot="sidebar-inset"]');
  if (!area) return () => {};
  const entry = { area, view, besidePanel };
  stages.push(entry);
  area.dataset.newYearStage = view;
  notifyStage();
  return () => {
    stages.splice(stages.indexOf(entry), 1);
    delete area.dataset.newYearStage;
    notifyStage();
  };
}

export function registerNewYearComposer(element: HTMLElement | null): (() => void) | undefined {
  // A thread pop-out has no scene, so its composer gets no snow either.
  if (!element || element.ownerDocument !== document) return undefined;
  composers.add(element);
  notifyStage();
  return () => {
    composers.delete(element);
    notifyStage();
  };
}

export function subscribeNewYearStage(listener: () => void): () => void {
  stageListeners.add(listener);
  return () => stageListeners.delete(listener);
}

/** A message was sent, which the scene answers. */
export function noteNewYearSend(): void {
  for (const listener of sendListeners) listener();
}

export function subscribeNewYearSend(listener: () => void): () => void {
  sendListeners.add(listener);
  return () => sendListeners.delete(listener);
}

export function setNewYearTheme(newYearTheme: NewYearTheme): void {
  void updateClientSettings({ newYearTheme });
}

/**
 * A newly set regular theme takes the scene off it, or it would change nothing on screen. Until the
 * saved settings load the choice is unknown, so the update is queued to run after them.
 */
export function leaveNewYearTheme(): void {
  if (isClientSettingsHydrated() && getClientSettings().newYearTheme === "off") return;
  setNewYearTheme("off");
}

/** Puts the saved New Year theme on the document and follows the setting. */
export function startNewYearTheme(): () => void {
  let look: NewYearLook | null = null;
  let loading = false;
  let stopped = false;
  const wanted = (): NewYearTheme =>
    stopped || !isClientSettingsHydrated() ? "off" : getClientSettings().newYearTheme;
  const apply = () => {
    const theme = wanted();
    if (theme === "off") {
      look?.stop();
      look = null;
    } else if (look) {
      look.setScene(theme);
    } else if (!loading) {
      loading = true;
      import("./scene/newYearLook").then(
        ({ startNewYearLook }) => {
          loading = false;
          // Read again: the choice may have changed while the chunk loaded.
          const scene = wanted();
          if (scene !== "off") look = startNewYearLook(scene);
        },
        (cause: unknown) => {
          loading = false;
          console.error("Could not load the New Year theme.", cause);
        },
      );
    }
  };
  const unsubscribe = [subscribeClientSettings(apply), subscribeClientSettingsHydration(apply)];
  apply();
  return () => {
    stopped = true;
    for (const stop of unsubscribe) stop();
    apply();
  };
}
