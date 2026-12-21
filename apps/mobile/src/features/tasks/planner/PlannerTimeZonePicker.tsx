import { LegendList } from "@legendapp/list/react-native";
import { useGT } from "gt-react-native";
import { useRef, useState } from "react";
import { Platform, View, type TextInputInstance } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Button } from "../../../components/ui/Button";
import { SearchField } from "../../../components/ui/SearchField";
import { SelectionRow } from "../../../components/ui/SelectionRow";
import { NativeScrollView } from "../../../native/NativeScrollViewMarker";
import { matchingTimeZones, timeZoneLabel } from "./plannerState";

/** The server's own zone, which the schedule follows until one is picked. */
const SERVER_ZONE = "server";

/**
 * The schedule's time zone as a searchable list in the Settings sheet: a native menu of every
 * zone is too long to scroll on a phone, and slow to open on Android.
 */
export function PlannerTimeZonePicker(props: {
  /** The picked zone; null follows the server's. */
  readonly value: string | null;
  readonly serverZone: string;
  readonly deviceZone: string;
  readonly zones: readonly string[];
  readonly onPick: (zone: string | null) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const inputRef = useRef<TextInputInstance>(null);
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  // The server's zone and this device's come first; a search looks through every zone.
  const rows = [
    ...(searching
      ? []
      : [
          {
            id: SERVER_ZONE,
            title: gt`Server's (${{ zone: props.serverZone }})`,
            subtitle: undefined,
          },
          ...(props.deviceZone !== props.serverZone
            ? [
                {
                  id: props.deviceZone,
                  title: timeZoneLabel(props.deviceZone),
                  subtitle: gt`This device`,
                },
              ]
            : []),
        ]),
    ...matchingTimeZones(props.zones, query)
      .filter((zone) => searching || zone !== props.deviceZone)
      .map((zone) => ({ id: zone, title: timeZoneLabel(zone), subtitle: undefined })),
  ];
  return (
    <LegendList
      renderScrollComponent={Platform.OS === "ios" ? NativeScrollView : undefined}
      data={rows}
      keyExtractor={(row) => row.id}
      extraData={props.value}
      estimatedItemSize={56}
      recycleItems
      style={{ flex: 1 }}
      // Starts below the sheet's translucent header, which otherwise covers the search field.
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 }}
      ListHeaderComponent={
        <View className="flex-row items-center gap-2 pb-3">
          <SearchField
            inputRef={inputRef}
            autoFocus={false}
            accessibilityLabel={gt`Search time zones`}
            clearAccessibilityLabel={gt`Clear search`}
            placeholder={gt`Search time zones`}
            value={query}
            onChangeText={setQuery}
          />
          <Button size="compact" tone="text" label={gt`Cancel`} onPress={props.onCancel} />
        </View>
      }
      renderItem={({ item, index }) => (
        <SelectionRow
          title={item.title}
          {...(item.subtitle ? { subtitle: item.subtitle } : {})}
          selected={item.id === SERVER_ZONE ? props.value === null : item.id === props.value}
          isFirst={index === 0}
          isLast={index === rows.length - 1}
          onPress={() => props.onPick(item.id === SERVER_ZONE ? null : item.id)}
        />
      )}
      ListEmptyComponent={
        <Text className="py-6 text-center text-sm text-foreground-muted">
          {gt`No matching time zones`}
        </Text>
      }
    />
  );
}
