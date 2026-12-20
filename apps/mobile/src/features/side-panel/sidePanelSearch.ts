import { createContext } from "react";

/**
 * The search button of the phone bot chat's title row, set around the view's items there: on
 * Android the view's capsule draws it beside its other buttons, so they look alike.
 */
export const SidePanelSearchContext = createContext<{
  readonly label: string;
  readonly open: boolean;
  readonly toggle: () => void;
} | null>(null);
