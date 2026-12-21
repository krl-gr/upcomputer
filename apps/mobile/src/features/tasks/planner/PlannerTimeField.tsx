import { DatePicker } from "@expo/ui/swift-ui";
import { datePickerStyle, fixedSize, labelsHidden, tint } from "@expo/ui/swift-ui/modifiers";
import { minutesToTime, parseTimeToMinutes } from "@t3tools/tasks-client/planner/time";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { NativeThemeHost } from "../../../components/ui/NativeThemeHost";
import { useControlTheme } from "../../../components/ui/useControlTheme";
import { RowControl } from "../RowControl";
import { startingTime, type PlannerTimeFieldProps } from "./PlannerTimeField.types";

/**
 * The desktop's time field: iOS's own compact time picker, an empty capsule while there is no
 * time, and a button that takes the time away again.
 */
export function PlannerTimeField(props: PlannerTimeFieldProps) {
  const gt = useGT();
  const { colors } = useControlTheme();
  const minutes = parseTimeToMinutes(props.value);
  if (minutes === null)
    return (
      <RowControl
        outlined
        label="--:--"
        accessibilityLabel={gt`Start time`}
        accessibilityHint={gt`Sets a start time`}
        disabled={props.disabled}
        onPress={() => props.onChange(startingTime())}
      />
    );
  return (
    <View className="flex-row items-center gap-1">
      <NativeThemeHost matchContents>
        <DatePicker
          title={gt`Start time`}
          selection={new Date(2024, 0, 1, Math.floor(minutes / 60), minutes % 60)}
          displayedComponents={["hourAndMinute"]}
          onDateChange={(date) =>
            props.onChange(minutesToTime(date.getHours() * 60 + date.getMinutes()))
          }
          modifiers={[
            datePickerStyle("compact"),
            labelsHidden(),
            fixedSize(),
            tint(colors["--color-primary"]),
          ]}
        />
      </NativeThemeHost>
      <RowControl
        icon="close"
        accessibilityLabel={gt`Clear the start time`}
        disabled={props.disabled}
        onPress={() => props.onChange(null)}
      />
    </View>
  );
}
