import * as SecureStore from "expo-secure-store";

import { createPhoneSwitch } from "../../lib/phoneSwitch";

// Up.computer: the phone's own switch over the computer's prompt suggestions, on by default.
const promptSuggestions = createPhoneSwitch(
  SecureStore,
  "upcomputer.prompt-suggestions-shown.v1",
  true,
);

export const setPromptSuggestionsShown = promptSuggestions.set;
/** Whether this phone's composer offers the computer's suggested next prompt. */
export const usePromptSuggestionsShown = promptSuggestions.useValue;
