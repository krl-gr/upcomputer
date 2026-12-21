import {
  addDays,
  dateKeyOf,
  dateOfKey,
  todayKey,
  weekStartOf,
  type DateKey,
} from "@t3tools/tasks-client/planner/dates";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { cn } from "../../../lib/cn";
import { RowControl } from "../RowControl";

const YEARS_AROUND = 10;

/**
 * The desktop's date calendar, for Go to date, Move and Copy: a month with its month and year
 * pickers, starting the week on the planner's day. One date, or several for Copy.
 */
export function MonthCalendar(props: {
  readonly locale: string;
  readonly weekStartDay: number;
  /** The month shown first. */
  readonly initialMonth: DateKey;
  readonly selected: readonly DateKey[];
  /** Shorter rows so a sheet with controls under the calendar fits without scrolling. */
  readonly compact?: boolean;
  readonly onPress: (date: DateKey) => void;
}) {
  const gt = useGT();
  const today = todayKey();
  const [month, setMonth] = useState(() => {
    const date = dateOfKey(props.initialMonth);
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const first = dateKeyOf(new Date(month.year, month.month, 1));
  const gridStart = weekStartOf(first, props.weekStartDay);
  const days = Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  const monthName = (index: number) =>
    new Date(2024, index, 1).toLocaleDateString(props.locale, { month: "long" });
  const step = (by: number) => {
    const next = new Date(month.year, month.month + by, 1);
    setMonth({ year: next.getFullYear(), month: next.getMonth() });
  };
  const thisYear = dateOfKey(today).getFullYear();
  const years = Array.from({ length: YEARS_AROUND * 2 + 1 }, (_, index) => thisYear - 10 + index);
  if (!years.includes(month.year)) years.push(month.year);
  years.sort((a, b) => a - b);
  return (
    <View className={props.compact ? "gap-1" : "gap-2"}>
      <View className="flex-row items-center gap-1">
        <Menu
          title={gt`Month`}
          actions={Array.from({ length: 12 }, (_, index) => ({
            id: String(index),
            title: monthName(index),
            state: index === month.month ? ("on" as const) : ("off" as const),
          }))}
          onPressAction={({ nativeEvent }) =>
            setMonth({ year: month.year, month: Number(nativeEvent.event) })
          }
        >
          <RowControl
            outlined
            picker
            label={monthName(month.month)}
            accessibilityLabel={gt`Month, ${{ month: monthName(month.month) }}`}
          />
        </Menu>
        <Menu
          title={gt`Year`}
          actions={years.map((year) => ({
            id: String(year),
            title: String(year),
            state: year === month.year ? ("on" as const) : ("off" as const),
          }))}
          onPressAction={({ nativeEvent }) =>
            setMonth({ year: Number(nativeEvent.event), month: month.month })
          }
        >
          <RowControl
            outlined
            picker
            label={String(month.year)}
            accessibilityLabel={gt`Year, ${{ year: month.year }}`}
          />
        </Menu>
        <View className="flex-1" />
        <RowControl
          outlined
          icon="chevron-left"
          accessibilityLabel={gt`Previous month`}
          onPress={() => step(-1)}
        />
        <RowControl
          outlined
          icon="chevron-right"
          accessibilityLabel={gt`Next month`}
          onPress={() => step(1)}
        />
      </View>
      <View className="flex-row pt-1">
        {days.slice(0, 7).map((date) => (
          <Text
            key={date}
            className="flex-1 text-center text-[13px] font-t3-medium text-foreground-muted"
          >
            {dateOfKey(date).toLocaleDateString(props.locale, { weekday: "short" })}
          </Text>
        ))}
      </View>
      <View>
        {Array.from({ length: 6 }, (_, week) => (
          <View key={week} className="flex-row">
            {days.slice(week * 7, week * 7 + 7).map((date) => {
              const day = dateOfKey(date);
              const outside = day.getMonth() !== month.month;
              const selected = props.selected.includes(date);
              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={day.toLocaleDateString(props.locale, {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                  onPress={() => props.onPress(date)}
                  className={cn(
                    "flex-1 items-center justify-center active:opacity-60",
                    props.compact ? "h-[27px]" : "h-11",
                  )}
                >
                  <View
                    className={cn(
                      "items-center justify-center rounded-full",
                      props.compact ? "h-7 w-7" : "h-9 w-9",
                      selected ? "bg-primary" : date === today && "border border-border",
                    )}
                  >
                    <Text
                      className={cn(
                        "tabular-nums",
                        props.compact ? "text-[14px]" : "text-[16px]",
                        selected
                          ? "font-t3-bold text-primary-foreground"
                          : outside
                            ? "text-foreground-muted opacity-50"
                            : date === today
                              ? "font-t3-bold text-foreground"
                              : "text-foreground",
                      )}
                    >
                      {day.getDate()}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
