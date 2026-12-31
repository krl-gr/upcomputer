import * as SecureStore from "expo-secure-store";

const STORAGE_KEY = "upcomputer.bot-chat-pull-hints.v1";
/** How many times the row of tabs shows by itself that a pull goes back. */
const MOST_HINTS = 3;

let shown: number | null = null;

function read() {
  if (shown === null) {
    try {
      shown = Number(SecureStore.getItem(STORAGE_KEY) ?? 0) || 0;
    } catch {
      shown = 0;
    }
  }
  return shown;
}

function write(count: number) {
  shown = count;
  void SecureStore.setItemAsync(STORAGE_KEY, String(count)).catch(() => {});
}

/** Whether the row still shows its hint, counting this time. */
export function countPullHint() {
  if (read() >= MOST_HINTS) return false;
  write(read() + 1);
  return true;
}

/** The person has pulled: they know. */
export function stopPullHints() {
  if (read() < MOST_HINTS) write(MOST_HINTS);
}
