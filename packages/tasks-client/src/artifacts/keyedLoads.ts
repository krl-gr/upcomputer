export interface Loaded<Value> {
  readonly value: Value | undefined;
  /** The last load failed; `value` is what an earlier one gave. */
  readonly failed: boolean;
}

const NOTHING: Loaded<never> = { value: undefined, failed: false };

interface Entry<Input, Value> {
  readonly input: Input;
  readonly listeners: Set<() => void>;
  loaded: Loaded<Value>;
  loading: boolean;
  /** What it reads changed while it was loading, so it loads once more. */
  stale: boolean;
  attempts: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  /** Aborts when the entry is dropped. */
  readonly dropped: AbortController;
}

/** Values read by key while something shows them; every reader of a key shares one request. */
export function createKeyedLoads<Input, Value>(options: {
  readonly keyOf: (input: Input) => string;
  /**
   * Undefined when there is nothing yet: it counts as a failure, which may be retried. `signal`
   * aborts once nobody waits for the answer.
   */
  readonly load: (input: Input, signal: AbortSignal) => Promise<Value | undefined>;
  /** How many values stay after their last reader leaves. None: a new reader loads again. */
  readonly keep?: number;
  /** Which values may stay at all; without it every one may. */
  readonly mayKeep?: (value: Value | undefined) => boolean;
  /** A reader has the value: it just loaded, or it was `kept` since an earlier reader left. */
  readonly onShow?: (input: Input, kept: boolean) => void;
  /** The wait before asking again after a failure, or null to leave it at that. */
  readonly retryDelay?: (attempts: number) => number | null;
}) {
  const entries = new Map<string, Entry<Input, Value>>();

  const publish = (entry: Entry<Input, Value>, loaded: Loaded<Value>) => {
    entry.loaded = loaded;
    for (const listener of entry.listeners) listener();
  };

  const load = async (entry: Entry<Input, Value>) => {
    if (entry.loading) return;
    clearTimeout(entry.timer);
    entry.loading = true;
    const value = await options.load(entry.input, entry.dropped.signal).catch(() => undefined);
    entry.loading = false;
    if (entry.dropped.signal.aborted) return;
    if (value !== undefined) {
      entry.attempts = 0;
      publish(entry, { value, failed: false });
      if (entry.listeners.size > 0) options.onShow?.(entry.input, false);
    }
    if (entry.stale) {
      entry.stale = false;
      return load(entry);
    }
    if (value !== undefined) return;
    publish(entry, { ...entry.loaded, failed: true });
    const delay = options.retryDelay?.(entry.attempts++) ?? null;
    if (delay !== null && entry.listeners.size > 0)
      entry.timer = setTimeout(() => void load(entry), delay);
  };

  /** Drops what nothing shows, oldest first, down to what may be kept. */
  const trim = () => {
    const idle = [...entries].filter(([, entry]) => entry.listeners.size === 0);
    let room = options.keep ?? 0;
    for (const [key, entry] of idle.reverse()) {
      if (room > 0 && (options.mayKeep?.(entry.loaded.value) ?? true)) {
        room -= 1;
        continue;
      }
      clearTimeout(entry.timer);
      entries.delete(key);
      entry.dropped.abort();
    }
  };

  return {
    read: (input: Input): Loaded<Value> => entries.get(options.keyOf(input))?.loaded ?? NOTHING,
    subscribe: (input: Input, listener: () => void) => {
      const key = options.keyOf(input);
      const entry = entries.get(key) ?? {
        input,
        listeners: new Set(),
        loaded: NOTHING,
        loading: false,
        stale: false,
        attempts: 0,
        timer: undefined,
        dropped: new AbortController(),
      };
      // Set again, so the key counts as the latest used.
      entries.delete(key);
      entries.set(key, entry);
      const first = entry.listeners.size === 0;
      entry.listeners.add(listener);
      if (entry.loaded.value === undefined) void load(entry);
      else if (first) options.onShow?.(entry.input, true);
      return () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size > 0) return;
        clearTimeout(entry.timer);
        // A view that moves to another place in the page subscribes again in the same turn.
        queueMicrotask(trim);
      };
    },
    /** Changes the values that are loaded, without asking for them again. */
    update: (change: (value: Value, input: Input) => Value) => {
      for (const entry of entries.values()) {
        const { value } = entry.loaded;
        if (value === undefined) continue;
        const next = change(value, entry.input);
        if (next !== value) publish(entry, { ...entry.loaded, value: next });
      }
    },
    /** Asks again for what is on screen and changed on the server; the old value stays till then. */
    refresh: (changed: (input: Input) => boolean) => {
      for (const entry of entries.values()) {
        if (entry.listeners.size === 0 || !changed(entry.input)) continue;
        if (entry.loading) entry.stale = true;
        else void load(entry);
      }
    },
    retry: (input: Input) => {
      const entry = entries.get(options.keyOf(input));
      if (entry) void load(entry);
    },
    /** Asks again for what is on screen and did not load, as after a reconnect. */
    retryFailed: () => {
      for (const entry of entries.values())
        if (entry.loaded.failed && entry.listeners.size > 0) void load(entry);
    },
  };
}
