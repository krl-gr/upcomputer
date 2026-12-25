import { EnvironmentAuthorizationError } from "@t3tools/contracts/auth";
import { DEFAULT_TASK_LIST_SETTINGS, type TaskListSettings } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import type { TasksWebRpcClient } from "../rpc/index.ts";

export interface TaskListSettingsSnapshot {
  /** Failed: the computer could not say, so the defaults and this device's choices apply. */
  readonly status: "loading" | "ready" | "failed";
  readonly settings: TaskListSettings;
}

const isAuthorizationError = Schema.is(EnvironmentAuthorizationError);

/**
 * One computer's task list settings, shared with the desktop. A group opened or folded here shows
 * at once; if the computer does not save it, the group goes back to how the computer has it.
 */
export class TaskListSettingsStore {
  private snapshot: TaskListSettingsSnapshot = {
    status: "loading",
    settings: DEFAULT_TASK_LIST_SETTINGS,
  };
  /** The computer's settings as last read or saved. */
  private saved: TaskListSettings | null = null;
  private failed = false;
  /** Groups tapped here that the computer has not confirmed yet. */
  private readonly choices = new Map<string, { readonly open: boolean; failed: boolean }>();
  /** Bumped by every read and saved choice, so a read that started before one is dropped. */
  private generation = 0;
  private readonly listeners = new Set<() => void>();
  private unsubscribe: (() => void) | null = null;
  private retained = 0;
  private readonly client: TasksWebRpcClient;

  constructor(client: TasksWebRpcClient) {
    this.client = client;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): TaskListSettingsSnapshot => this.snapshot;

  /** Follows the computer's settings while a list is on screen; they are kept in between. */
  retain(): () => void {
    this.retained += 1;
    if (this.retained === 1) {
      this.load();
      this.unsubscribe = this.client.tasks.subscribe((change) => {
        if (change.kind === "sync" || change.listSettingsChanged) this.load();
      });
    }
    return () => {
      this.retained -= 1;
      if (this.retained > 0) return;
      this.unsubscribe?.();
      this.unsubscribe = null;
    };
  }

  setGroupOpen(key: string, open: boolean) {
    if (this.snapshot.status === "loading") return;
    const choice = { open, failed: false };
    this.choices.set(key, choice);
    this.emit();
    const settle = (answer: TaskListSettings | null) => {
      this.generation += 1;
      // Only this group: answers to two taps can arrive out of order.
      if (answer !== null) {
        const saved = this.saved ?? answer;
        this.saved = { ...saved, statusGroupOpen: { ...saved.statusGroupOpen, [key]: open } };
      }
      // A newer tap on the same group has its own answer coming.
      if (this.choices.get(key) === choice) this.choices.delete(key);
      this.emit();
      this.load();
    };
    this.client.tasks
      .updateListSettings({ statusGroupOpen: { [key]: open } })
      .then(settle, (error: unknown) => {
        // Without a say in the computer's settings, the choice stays on this device.
        if (isAuthorizationError(error)) return;
        if (this.saved !== null) return settle(null);
        // Nothing to go back to yet: it stays until the computer's settings are read.
        choice.failed = true;
        this.load();
      });
  }

  private load() {
    const request = ++this.generation;
    this.client.tasks.getListSettings({}).then(
      (settings) => {
        if (request !== this.generation) return;
        this.saved = settings;
        for (const [key, choice] of this.choices) if (choice.failed) this.choices.delete(key);
        this.emit();
      },
      () => {
        if (request !== this.generation || this.saved !== null) return;
        this.failed = true;
        this.emit();
      },
    );
  }

  private emit() {
    const base = this.saved ?? DEFAULT_TASK_LIST_SETTINGS;
    const settings: TaskListSettings =
      this.choices.size === 0
        ? base
        : {
            ...base,
            statusGroupOpen: {
              ...base.statusGroupOpen,
              ...Object.fromEntries([...this.choices].map(([key, { open }]) => [key, open])),
            },
          };
    this.snapshot = {
      status: this.saved !== null ? "ready" : this.failed ? "failed" : "loading",
      settings:
        JSON.stringify(settings) === JSON.stringify(this.snapshot.settings)
          ? this.snapshot.settings
          : settings,
    };
    for (const listener of this.listeners) listener();
  }
}
