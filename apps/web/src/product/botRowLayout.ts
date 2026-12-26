import * as Schema from "effect/Schema";

import { useLocalStorage } from "../hooks/useLocalStorage";

export const BOT_MESSAGE_PREVIEWS_KEY = "upcomputer:sidebar:bot-message-previews";

/** Whether bot rows take a second line for the last message, per device. Off until turned on. */
export function useBotMessagePreviews() {
  return useLocalStorage(BOT_MESSAGE_PREVIEWS_KEY, false, Schema.Boolean);
}
