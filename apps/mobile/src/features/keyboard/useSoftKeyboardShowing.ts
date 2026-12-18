import { useSyncExternalStore } from "react";
import { KeyboardController, KeyboardEvents } from "react-native-keyboard-controller";

// `useKeyboardState` only flips on willShow and didHide. This follows the will-events, so a
// layout that makes room for the keyboard gives it back as soon as the keyboard starts hiding.
// Android reports a keyboard that appears or goes without an animation (switching keyboards,
// leaving the app) with a did-event alone, so those set the state too.
let keyboardShowing = KeyboardController.isVisible();
const KEYBOARD_EVENTS = [
  ["keyboardWillShow", true],
  ["keyboardDidShow", true],
  ["keyboardWillHide", false],
  ["keyboardDidHide", false],
] as const;
function subscribeKeyboardShowing(onChange: () => void) {
  keyboardShowing = KeyboardController.isVisible();
  const subscriptions = KEYBOARD_EVENTS.map(([event, showing]) =>
    KeyboardEvents.addListener(event, () => {
      keyboardShowing = showing;
      onChange();
    }),
  );
  return () => {
    for (const subscription of subscriptions) subscription.remove();
  };
}
const getKeyboardShowing = () => keyboardShowing;

export function useSoftKeyboardShowing() {
  return useSyncExternalStore(subscribeKeyboardShowing, getKeyboardShowing);
}
