import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { ProjectIconColor } from "@t3tools/contracts/project";
import type { PlannerTask } from "@t3tools/tasks-client/planner/pendingOps";
import type { TaskScheduleEntry, TaskScheduleEntryStatus } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { memo } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { AppText as Text } from "../../../components/ui/AppText";
import { Menu } from "../../../components/ui/Menu";
import { UpIcon } from "../../../components/up-icons/UpIcon";
import { cn } from "../../../lib/cn";
import { projectIconColorClassNames } from "../../../lib/projectIcon";
import { isFinishedTask, plannerProjectColor } from "./plannerState";
import { entryTimingLabel } from "./plannerText";

/** A card's stripe in its project's badge color; classes stay literal for the style compiler. */
const STRIPE_CLASSES: Record<ProjectIconColor, string> = {
  gray: "bg-gray-500",
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-500",
  yellow: "bg-yellow-500",
  lime: "bg-lime-500",
  green: "bg-green-500",
  emerald: "bg-emerald-500",
  teal: "bg-teal-500",
  cyan: "bg-cyan-500",
  sky: "bg-sky-500",
  blue: "bg-blue-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  purple: "bg-purple-500",
  fuchsia: "bg-fuchsia-500",
  pink: "bg-pink-500",
  rose: "bg-rose-500",
};

/** What a card and its menu can do, the same in the queue and in the calendar. */
export interface EntryHandlers {
  readonly onOpen: (entry: TaskScheduleEntry, title: string) => void;
  readonly onToggle: (entry: TaskScheduleEntry) => void;
  readonly onStatus: (entry: TaskScheduleEntry, status: TaskScheduleEntryStatus) => void;
  readonly onMoveNext: (entry: TaskScheduleEntry) => void;
  readonly onCopyNext: (entry: TaskScheduleEntry) => void;
  readonly onTiming: (entry: TaskScheduleEntry) => void;
  readonly onDelete: (entry: TaskScheduleEntry) => void;
  readonly onToggleSelected: (entryId: string) => void;
}

export interface EntryCardLook {
  readonly cardStyle: "classic" | "modern";
  readonly locale: string;
  readonly canEdit: boolean;
  /** The desktop's "Select items": cards carry a select toggle in place of their actions. */
  readonly selectMode: boolean;
}

/** The card's surface: "modern" tints it with the project's color, "classic" is a bordered card. */
export function entrySurfaceClassName(input: {
  readonly cardStyle: "classic" | "modern";
  readonly color: ProjectIconColor | null;
}): string {
  if (input.cardStyle === "classic") return "border border-border bg-card";
  return input.color ? projectIconColorClassNames(input.color).background : "bg-border-subtle";
}

export function entryColor(
  entry: TaskScheduleEntry,
  task: PlannerTask | undefined,
  project: EnvironmentProject | null,
): ProjectIconColor | null {
  const muted = entry.status !== "open" || (task ? isFinishedTask(task) : false);
  return muted || project?.isScratch ? null : plannerProjectColor(project);
}

/**
 * The desktop's entry card: a stripe and tint in the project's color, the title, time and
 * duration, then the check-off and the entry's menu side by side. A handled entry turns gray.
 * In the calendar it fills its time box, and a short one shows its title alone.
 */
export const EntryCard = memo(function EntryCard(props: {
  readonly entry: TaskScheduleEntry;
  readonly task: PlannerTask | undefined;
  readonly project: EnvironmentProject | null;
  readonly look: EntryCardLook;
  readonly selected: boolean;
  readonly handlers: EntryHandlers;
  /** In the calendar: the box's height and width, where the card fills it. */
  readonly boxHeight?: number;
  readonly boxWidth?: number;
  /** Lifted for a drag: the card stays in place, dimmed, as on the desktop. */
  readonly lifted?: boolean;
  /** In a narrow queue column: the buttons go under the title, so its words are not split. */
  readonly stacked?: boolean;
}) {
  const gt = useGT();
  const { entry, task, handlers, look } = props;
  const finished = task ? isFinishedTask(task) : false;
  const handled = entry.status !== "open";
  const muted = handled || finished;
  const classic = look.cardStyle === "classic";
  const color = entryColor(entry, task, props.project);
  // An entry just added has no server id until the add returns, so nothing can change it yet.
  const editable = look.canEdit && !entry.id.startsWith("pending-entry-");
  const timing = entryTimingLabel(entry, look.locale, gt);
  const title = task?.title ?? gt`Loading…`;
  const inCalendar = props.boxHeight !== undefined;
  // Larger text leaves room for less, as a shorter box does.
  const textRoom = (props.boxHeight ?? 0) / Math.max(1, useWindowDimensions().fontScale);
  const tiny = inCalendar && textRoom < 24;
  const singleLine = inCalendar && textRoom < 44;
  // Narrow calendar boxes (overlapping lanes, 3 or 7 days) drop inline buttons so the title fits.
  const narrow = inCalendar && props.boxWidth !== undefined && props.boxWidth < 130;
  const ultraNarrow = inCalendar && props.boxWidth !== undefined && props.boxWidth < 72;
  const titleLines = !inCalendar ? undefined : textRoom < 64 ? 1 : 2;
  const statusItems = [
    { id: "status:open", title: gt`Not done`, image: "circle", status: "open" as const },
    {
      id: "status:done",
      title: gt({ context: "status of a planned day entry" })`Done`,
      image: "checkmark.circle",
      status: "done" as const,
    },
    {
      id: "status:skipped",
      title: gt`Skipped`,
      image: "slash.circle",
      status: "skipped" as const,
    },
  ];
  const buttonSize = tiny ? "h-4 w-5" : narrow ? "h-5 w-5" : "h-6 w-6";
  const iconSize = tiny ? 13 : narrow ? 15 : 17;
  const more = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={gt`More options`}
      disabled={!editable}
      hitSlop={{ top: 8, bottom: 8, right: 6 }}
      className={cn(buttonSize, "items-center justify-center", !editable && "opacity-40")}
    >
      <UpIcon name="more-horizontal" size={iconSize} tintColorClassName="accent-icon-muted" />
    </Pressable>
  );
  const content = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, timing].filter(Boolean).join(", ")}
      accessibilityState={look.selectMode ? { selected: props.selected } : undefined}
      onPress={() =>
        look.selectMode ? handlers.onToggleSelected(entry.id) : handlers.onOpen(entry, title)
      }
      className={cn(
        "min-w-0 gap-0.5 active:opacity-70",
        !props.stacked && "flex-1",
        classic ? "pl-2.5" : "pl-2",
        inCalendar ? (singleLine ? "py-0" : "py-1") : "py-1",
      )}
    >
      <Text
        numberOfLines={titleLines}
        className={cn(
          "font-t3-medium",
          tiny
            ? "text-[11px] leading-[14px]"
            : inCalendar
              ? "text-[13px] leading-[16px]"
              : "text-[13px] leading-[17px]",
          muted ? "text-foreground-muted" : "text-foreground",
          (finished || (classic && handled)) && "line-through",
        )}
      >
        {title}
      </Text>
      {timing && !singleLine ? (
        <Text
          numberOfLines={1}
          className={cn(
            "tabular-nums text-foreground-muted",
            inCalendar ? "text-[11px] leading-[14px]" : "text-[12px]",
          )}
        >
          {timing}
        </Text>
      ) : null}
    </Pressable>
  );
  const controls = look.selectMode ? (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={props.selected ? gt`Deselect` : gt`Select`}
      accessibilityState={{ checked: props.selected }}
      onPress={() => handlers.onToggleSelected(entry.id)}
      hitSlop={8}
      className={cn(
        buttonSize,
        "items-center justify-center",
        inCalendar && !singleLine && "mt-0.5",
      )}
    >
      <UpIcon
        name={props.selected ? "circle-check" : "circle"}
        size={tiny ? 14 : 18}
        tintColorClassName={props.selected ? "accent-primary" : "accent-icon-muted"}
      />
    </Pressable>
  ) : ultraNarrow ? null : (
    <View className={cn("flex-row items-center", inCalendar && !singleLine && "mt-0.5")}>
      {narrow ? null : (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={entry.status === "done" ? gt`Mark as not done` : gt`Mark as done`}
          accessibilityState={{ checked: entry.status === "done", disabled: !editable }}
          disabled={!editable}
          onPress={() => handlers.onToggle(entry)}
          hitSlop={{ top: 8, bottom: 8, left: 6 }}
          className={cn(buttonSize, "items-center justify-center")}
        >
          <UpIcon
            name={entry.status === "done" ? "circle-check" : "circle"}
            size={tiny ? 14 : 18}
            tintColorClassName="accent-icon-muted"
          />
        </Pressable>
      )}
      {editable ? (
        <Menu
          title={title}
          actions={[
            {
              id: "status",
              title: "",
              displayInline: true,
              subactions: statusItems.map((item) => ({
                id: item.id,
                title: item.title,
                image: item.image,
                state: entry.status === item.status ? ("on" as const) : ("off" as const),
              })),
            },
            {
              id: "days",
              title: "",
              displayInline: true,
              subactions: [
                { id: "next", title: gt`Move to next day`, image: "arrow.right" },
                { id: "copy", title: gt`Copy to next day`, image: "doc.on.doc" },
                {
                  id: "timing",
                  title: gt`Set time & duration`,
                  subtitle: timing || undefined,
                  image: "clock",
                },
              ],
            },
            {
              id: "delete",
              title: gt`Delete`,
              image: "trash",
              attributes: { destructive: true },
            },
          ]}
          onPressAction={({ nativeEvent }) => {
            const id = nativeEvent.event;
            const status = statusItems.find((item) => item.id === id)?.status;
            if (status) handlers.onStatus(entry, status);
            else if (id === "next") handlers.onMoveNext(entry);
            else if (id === "copy") handlers.onCopyNext(entry);
            else if (id === "timing") handlers.onTiming(entry);
            else if (id === "delete") handlers.onDelete(entry);
          }}
        >
          {more}
        </Menu>
      ) : (
        more
      )}
    </View>
  );
  return (
    <View
      className={cn(
        "flex-row overflow-hidden rounded-lg pr-1",
        inCalendar ? (singleLine ? "items-center" : "items-start") : "items-center py-1",
        entrySurfaceClassName({ cardStyle: look.cardStyle, color }),
        (props.lifted || (look.selectMode && !props.selected)) && "opacity-50",
      )}
      style={inCalendar ? { height: props.boxHeight } : undefined}
    >
      {classic ? null : (
        <View
          className={cn(
            "ml-1 w-1 self-stretch rounded-full",
            inCalendar && (tiny ? "my-0.5" : "my-1"),
            color ? STRIPE_CLASSES[color] : "bg-foreground-muted opacity-30",
          )}
        />
      )}
      {props.stacked ? (
        <View className="min-w-0 flex-1">
          {content}
          {controls ? <View className="self-end">{controls}</View> : null}
        </View>
      ) : (
        <>
          {content}
          {controls}
        </>
      )}
    </View>
  );
});
