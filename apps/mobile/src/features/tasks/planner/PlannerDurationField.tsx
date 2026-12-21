import { DURATION_PRESETS } from "@t3tools/tasks-client/planner/time";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppTextInput as TextInput } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { RowControl } from "../RowControl";
import { formatDuration } from "./plannerText";

const CUSTOM = "custom";
const NONE = "none";

/**
 * The desktop's duration field: Default, its presets, or Custom with the minutes typed and
 * stepped. Null is "use the default".
 */
export function PlannerDurationField(props: {
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
  readonly disabled?: boolean;
}) {
  const gt = useGT();
  const isPreset =
    props.value === null || DURATION_PRESETS.some((minutes) => minutes === props.value);
  const [custom, setCustom] = useState(!isPreset);
  const [text, setText] = useState(props.value === null ? "" : String(props.value));
  const selected = custom ? CUSTOM : props.value === null ? NONE : String(props.value);
  const label = custom
    ? gt({ context: "a duration typed in minutes" })`Custom`
    : props.value === null
      ? gt({ context: "the default duration" })`Default`
      : formatDuration(props.value, gt);
  const commit = (minutes: number) => {
    const next = Math.max(1, Math.min(1440, Math.round(minutes)));
    setText(String(next));
    props.onChange(next);
  };
  return (
    <View className="flex-row flex-wrap items-center justify-end gap-1">
      <Menu
        title={gt`Duration`}
        actions={[
          {
            id: NONE,
            title: gt({ context: "the default duration" })`Default`,
            state: selected === NONE ? "on" : "off",
          },
          ...DURATION_PRESETS.map((minutes) => ({
            id: String(minutes),
            title: formatDuration(minutes, gt),
            state: selected === String(minutes) ? ("on" as const) : ("off" as const),
          })),
          {
            id: CUSTOM,
            title: gt({ context: "a duration typed in minutes" })`Custom`,
            state: selected === CUSTOM ? "on" : "off",
          },
        ]}
        onPressAction={({ nativeEvent }) => {
          const id = nativeEvent.event;
          if (id === CUSTOM) {
            setCustom(true);
            setText(props.value === null ? "" : String(props.value));
            return;
          }
          setCustom(false);
          props.onChange(id === NONE ? null : Number(id));
        }}
      >
        <RowControl
          outlined
          picker
          label={label}
          accessibilityLabel={gt`Duration, ${{ duration: label }}`}
          disabled={props.disabled}
        />
      </Menu>
      {custom ? (
        <View className="flex-row items-center gap-1">
          <RowControl
            outlined
            icon="minus"
            accessibilityLabel={gt`Shorter`}
            disabled={props.disabled || (props.value ?? 1) <= 1}
            onPress={() => commit((props.value ?? 1) - 1)}
          />
          <TextInput
            accessibilityLabel={gt`Minutes`}
            keyboardType="number-pad"
            value={text}
            editable={!props.disabled}
            onChangeText={(next) => {
              const digits = next.replace(/\D/g, "").slice(0, 4);
              setText(digits);
              if (digits !== "") props.onChange(Math.max(1, Math.min(1440, Number(digits))));
            }}
            onBlur={() => setText(props.value === null ? "" : String(props.value))}
            className="min-h-8 w-14 rounded-full px-2 py-0 text-center text-sm tabular-nums"
          />
          <RowControl
            outlined
            icon="plus"
            accessibilityLabel={gt`Longer`}
            disabled={props.disabled || (props.value ?? 0) >= 1440}
            onPress={() => commit((props.value ?? 0) + 1)}
          />
        </View>
      ) : null}
    </View>
  );
}
