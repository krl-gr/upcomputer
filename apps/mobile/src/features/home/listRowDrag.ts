import type { LegendListRef } from "@legendapp/list/react-native";
import { createContext, useState, type RefObject } from "react";
import { useWindowDimensions } from "react-native";

/** The scrolling list around rows that a finger can drag, for the rows in its header. */
export interface ListRowDrag {
  /** Stops the list following the finger while a row is held. */
  readonly holdScroll: (held: boolean) => void;
  readonly scrollOffset: () => number;
  readonly scrollTo: (offset: number) => void;
  /** Where the list shows its rows, in the window: between the bars that float over it. */
  readonly top: number;
  readonly bottom: number;
}

export const ListRowDragContext = createContext<ListRowDrag | null>(null);

export function useListRowDrag(
  list: RefObject<LegendListRef | null>,
  insets: { readonly top: number; readonly bottom: number },
) {
  const { height } = useWindowDimensions();
  const [held, setHeld] = useState(false);
  const value: ListRowDrag = {
    holdScroll: setHeld,
    scrollOffset: () => list.current?.getState().scroll ?? 0,
    scrollTo: (offset) => void list.current?.scrollToOffset({ offset, animated: false }),
    top: insets.top,
    bottom: height - insets.bottom,
  };
  return { scrollEnabled: !held, value };
}
