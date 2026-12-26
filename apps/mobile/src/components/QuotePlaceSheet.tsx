import { useGT } from "gt-react-native";
import { useState } from "react";
import { Platform, ScrollView } from "react-native";

import type { collectMobileAssistantTextSelectors } from "../lib/assistantCitationSelection";
import { ListActionRow } from "./ui/ListActionRow";
import { ListSection } from "./ui/ListSection";
import { Sheet } from "./ui/Sheet";

/** On Android the sheet is a window of its own, which gives the keyboard back a moment after it left. */
const WINDOW_BACK_MS = Platform.OS === "android" ? 100 : 0;

type QuotePlace = ReturnType<typeof collectMobileAssistantTextSelectors>[number];

/** Asks which of the places the selected text appears in is the one meant. */
export function QuotePlaceSheet(props: {
  readonly places: ReadonlyArray<QuotePlace>;
  /** Runs once the sheet has left: iOS gives no keyboard to a message field behind a sheet. */
  readonly onPick: (place: QuotePlace) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [picked, setPicked] = useState<QuotePlace | null>(null);
  const closed = () => {
    if (picked === null) props.onClose();
    else setTimeout(() => props.onPick(picked), WINDOW_BACK_MS);
  };
  return (
    <Sheet open={picked === null} title={gt`Choose quote source`} onClose={closed}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 20 }}
      >
        <ListSection title={gt`This text appears more than once. Choose the passage you selected.`}>
          {props.places.map((place) => (
            <ListActionRow
              key={place.selector.start}
              label={gt`Occurrence ${{ index: place.index + 1 }} of ${{ count: place.count }}`}
              description={`${place.selector.prefix}${place.selector.text}${place.selector.suffix}`}
              onPress={() => setPicked(place)}
            />
          ))}
        </ListSection>
      </ScrollView>
    </Sheet>
  );
}
