import { parseTimeToMinutes } from "@t3tools/tasks-client/planner/time";
import { useGT } from "gt-react-native";
import { View } from "react-native";

import { Menu } from "../../../components/ui/Menu";
import { RowControl } from "../RowControl";
import { startingTime, type PlannerTimeFieldProps } from "./PlannerTimeField.types";

const pad = (value: number) => String(value).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** The desktop's time field steps five minutes. */
const MINUTES = Array.from({ length: 12 }, (_, index) => index * 5);

/**
 * The desktop's time field on Android, drawn from two menus until it gets Material's time
 * picker dialog: the hour, the minute, and a button that takes the time away again.
 */
export function PlannerTimeField(props: PlannerTimeFieldProps) {
  const gt = useGT();
  const total = parseTimeToMinutes(props.value);
  if (total === null)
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
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  const hourLabel = (value: number) =>
    new Date(2024, 0, 1, value, 0).toLocaleTimeString(props.locale, { hour: "numeric" });
  const minuteChoices = MINUTES.includes(minute)
    ? MINUTES
    : [...MINUTES, minute].sort((a, b) => a - b);
  return (
    <View className="flex-row items-center gap-1">
      <Menu
        title={gt`Hour`}
        actions={HOURS.map((value) => ({
          id: String(value),
          title: hourLabel(value),
          state: value === hour ? ("on" as const) : ("off" as const),
        }))}
        onPressAction={({ nativeEvent }) =>
          props.onChange(`${pad(Number(nativeEvent.event))}:${pad(minute)}`)
        }
      >
        <RowControl
          outlined
          picker
          label={hourLabel(hour)}
          accessibilityLabel={gt`Hour, ${{ hour: hourLabel(hour) }}`}
          disabled={props.disabled}
        />
      </Menu>
      <Menu
        title={gt`Minute`}
        actions={minuteChoices.map((value) => ({
          id: String(value),
          title: `:${pad(value)}`,
          state: value === minute ? ("on" as const) : ("off" as const),
        }))}
        onPressAction={({ nativeEvent }) =>
          props.onChange(`${pad(hour)}:${pad(Number(nativeEvent.event))}`)
        }
      >
        <RowControl
          outlined
          picker
          label={`:${pad(minute)}`}
          accessibilityLabel={gt`Minute, ${{ minute }}`}
          disabled={props.disabled}
        />
      </Menu>
      <RowControl
        icon="close"
        accessibilityLabel={gt`Clear the start time`}
        disabled={props.disabled}
        onPress={() => props.onChange(null)}
      />
    </View>
  );
}
