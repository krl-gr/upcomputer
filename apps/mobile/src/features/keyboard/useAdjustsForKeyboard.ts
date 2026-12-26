import { useState } from "react";
import { useKeyboardState } from "react-native-keyboard-controller";

/**
 * `automaticallyAdjustKeyboardInsets` for a page that can open while the last page's keyboard is
 * still closing. React Native would animate the page to the offset it had before UIKit applied the
 * top safe area, which leaves its title under the bar, so that keyboard is ignored until it's gone.
 */
export function useAdjustsForKeyboard() {
  // Turns false once the keyboard has hidden, not when it starts to.
  const visible = useKeyboardState((state) => state.isVisible);
  const [adjusts, setAdjusts] = useState(!visible);
  if (!adjusts && !visible) setAdjusts(true);
  return adjusts;
}
