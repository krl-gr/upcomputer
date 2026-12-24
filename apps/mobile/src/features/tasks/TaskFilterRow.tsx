import type { MenuAction } from "@react-native-menu/menu";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useGT } from "gt-react-native";
import { use, useEffect, useRef, type ReactNode } from "react";
import { Pressable, ScrollView, View, type ScrollViewInstance, type ViewStyle } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Menu } from "../../components/ui/Menu";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { cn } from "../../lib/cn";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { HeaderItemsWidthContext } from "../../native/header-items-width";
import { useBotChatSurface } from "../bots/chat/botChatSurface";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { TASK_CHIP_LABELS } from "./taskFilterDraft";
import { TaskProjectBadge } from "./TaskProjectBadge";
import type { TaskProjectFilter } from "./useTaskProjectFilter";

const CHIP_HEIGHT = 36;
const ROW_TOP = 2;
const ROW_BOTTOM = 8;
/** What the row adds to the list's top inset. */
export const TASK_FILTER_ROW_HEIGHT = ROW_TOP + CHIP_HEIGHT + ROW_BOTTOM;
const EDGE = 16;
const HIT_SLOP = { top: 4, bottom: 4 } as const;

const CAPSULE = {
  height: CHIP_HEIGHT,
  borderRadius: CHIP_HEIGHT / 2,
  flexDirection: "row",
  alignItems: "center",
} as const satisfies ViewStyle;

type Tone = "resting" | "current" | "on";

/**
 * A chip's surface: the raised fill of the phone's other floating controls. `on` is a filter that
 * narrows the list, in the accent the sliders button takes; `current` is All, which does not.
 */
function Capsule(props: { readonly tone: Tone; readonly children: ReactNode }) {
  const surface = useBotChatSurface();
  const theme = useAppearancePreferences().themeVariables;
  const foreground = theme["--color-foreground"];
  if (props.tone === "on")
    return (
      <View style={[CAPSULE, { backgroundColor: theme["--color-primary"] }]}>{props.children}</View>
    );
  const current = props.tone === "current";
  return (
    <View
      style={[
        CAPSULE,
        {
          backgroundColor: current ? themeColorWithAlpha(foreground, 0.14) : surface.fill,
          borderWidth: 1,
          borderColor: current ? "transparent" : surface.edge,
        },
      ]}
    >
      {props.children}
    </View>
  );
}

function ChipText(props: { readonly tone: Tone; readonly children: string }) {
  return (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={1.3}
      className={cn(
        "shrink text-[15px] font-t3-medium",
        props.tone === "on"
          ? "max-w-[190px] text-primary-foreground"
          : "max-w-[116px] text-foreground",
      )}
    >
      {props.children}
    </Text>
  );
}

/** A project's badge on a chip; on the accent it sits on the screen's colour, so it stays legible. */
function ChipBadge(props: { readonly project: EnvironmentProject; readonly on: boolean }) {
  return (
    <View className={cn("overflow-hidden rounded-md", props.on && "bg-screen")}>
      <TaskProjectBadge
        environmentId={props.project.environmentId}
        project={props.project}
        size={20}
      />
    </View>
  );
}

const ALL = "all";

/** The project filter as a menu: All projects, those with tasks, then the rest. */
export function useProjectMenu(filter: TaskProjectFilter) {
  const gt = useGT();
  const action = (project: EnvironmentProject): MenuAction => ({
    id: project.id,
    title: project.title,
    state: project.id === filter.selected?.id ? "on" : "off",
  });
  const actions: MenuAction[] = [
    { id: ALL, title: gt`All projects`, state: filter.selected === null ? "on" : "off" },
    {
      id: "with-tasks",
      title: "",
      displayInline: true,
      subactions: filter.withTasks.map(action),
    },
    ...(filter.others.length > 0
      ? [
          {
            id: "others",
            title: "",
            displayInline: true,
            subactions: filter.others.map(action),
          } satisfies MenuAction,
        ]
      : []),
  ];
  return { actions, onSelect: (id: string) => filter.select(id === ALL ? null : id) };
}

/** Draft `chips`: one tap filters by a project, one tap on it again or on All clears it. */
export function TaskProjectChips(props: { readonly filter: TaskProjectFilter }) {
  const gt = useGT();
  const { filter } = props;
  const { selected } = filter;
  const menu = useProjectMenu(filter);
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const scroller = useRef<ScrollViewInstance>(null);
  const width = useRef(0);
  const revealed = useRef(false);
  const reveal = (x: number, chipWidth: number) => {
    scroller.current?.scrollTo({
      x: Math.max(0, x - (width.current - chipWidth) / 2),
      animated: revealed.current,
    });
    revealed.current = true;
  };
  const filtered = selected !== null;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scrolls the native row back to All when the project is cleared, here or by Reset
  useEffect(() => {
    if (!filtered && revealed.current) scroller.current?.scrollTo({ x: 0, animated: true });
  }, [filtered]);
  const badgesOnly = TASK_CHIP_LABELS === "badges";
  return (
    <View className="flex-row">
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onLayout={(event) => {
          width.current = event.nativeEvent.layout.width;
        }}
        className="flex-1"
        contentContainerStyle={{
          paddingLeft: EDGE,
          paddingRight: 28,
          paddingTop: ROW_TOP,
          paddingBottom: ROW_BOTTOM,
          gap: 8,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`All projects`}
          accessibilityState={{ selected: selected === null }}
          hitSlop={HIT_SLOP}
          onPress={() => filter.select(null)}
          className="active:opacity-60"
        >
          <Capsule tone={selected === null ? "current" : "resting"}>
            <View className="px-3.5">
              <ChipText tone="resting">
                {gt({ context: "chip that shows the tasks of every project" })`All`}
              </ChipText>
            </View>
          </Capsule>
        </Pressable>
        {filter.withTasks.map((project) => {
          const on = project.id === selected?.id;
          const named = on || !badgesOnly;
          return (
            <Pressable
              key={project.id}
              accessibilityRole="button"
              accessibilityLabel={project.title}
              accessibilityHint={on ? gt`Shows every project` : undefined}
              accessibilityState={{ selected: on }}
              hitSlop={HIT_SLOP}
              onPress={() => filter.select(on ? null : project.id)}
              onLayout={
                on ? ({ nativeEvent: { layout } }) => reveal(layout.x, layout.width) : undefined
              }
              className="active:opacity-60"
            >
              <Capsule tone={on ? "on" : "resting"}>
                <View
                  className="flex-row items-center gap-2"
                  style={{ paddingLeft: 8, paddingRight: on ? 10 : named ? 14 : 8 }}
                >
                  <ChipBadge project={project} on={on} />
                  {named ? <ChipText tone={on ? "on" : "resting"}>{project.title}</ChipText> : null}
                  {on ? (
                    <UpIcon name="close" size={14} tintColorClassName="accent-primary-foreground" />
                  ) : null}
                </View>
              </Capsule>
            </Pressable>
          );
        })}
      </ScrollView>
      {filter.others.length > 0 ? (
        <View style={{ paddingRight: EDGE, paddingTop: ROW_TOP }}>
          <View
            pointerEvents="none"
            className="absolute top-0 bottom-0"
            style={{
              left: -24,
              width: 24,
              experimental_backgroundImage: `linear-gradient(to right, ${themeColorWithAlpha(screen, 0)}, ${themeColorWithAlpha(screen, 1)})`,
            }}
          />
          <Menu
            accessible
            accessibilityRole="button"
            accessibilityLabel={gt`Choose a project`}
            actions={menu.actions}
            onPressAction={({ nativeEvent }) => menu.onSelect(nativeEvent.event)}
          >
            <Capsule tone="resting">
              <View className="items-center justify-center" style={{ width: CHIP_HEIGHT }}>
                <UpIcon name="chevron-down" size={16} tintColorClassName="accent-icon" />
              </View>
            </Capsule>
          </Menu>
        </View>
      ) : null}
    </View>
  );
}

export interface TaskFilterPill {
  readonly key: string;
  /** The filter's name, shown while it is off. */
  readonly label: string;
  /** What it is set to, or null while it is off. */
  readonly value: string | null;
  readonly leading?: ReactNode;
  readonly actions: MenuAction[];
  readonly onSelect: (id: string) => void;
  readonly onClear: () => void;
}

/** Draft `bar`: every filter in view with a menu of its own, and one tap to clear each. */
export function TaskFilterPills(props: { readonly pills: readonly TaskFilterPill[] }) {
  const gt = useGT();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: EDGE,
        paddingTop: ROW_TOP,
        paddingBottom: ROW_BOTTOM,
        gap: 8,
      }}
    >
      {props.pills.map((pill) => {
        const on = pill.value !== null;
        const tone: Tone = on ? "on" : "resting";
        return (
          <Capsule key={pill.key} tone={tone}>
            <Menu
              accessible
              accessibilityRole="button"
              accessibilityLabel={on ? `${pill.label}: ${pill.value}` : pill.label}
              actions={pill.actions}
              onPressAction={({ nativeEvent }) => pill.onSelect(nativeEvent.event)}
            >
              <View
                className="flex-row items-center gap-1.5"
                style={{
                  height: CHIP_HEIGHT,
                  paddingLeft: pill.leading ? 8 : 14,
                  paddingRight: on ? 4 : 10,
                }}
              >
                {pill.leading}
                <ChipText tone={tone}>{pill.value ?? pill.label}</ChipText>
                {on ? null : (
                  <UpIcon name="chevron-down" size={14} tintColorClassName="accent-icon-muted" />
                )}
              </View>
            </Menu>
            {on ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={gt`Clear ${{ filter: pill.label }}`}
                hitSlop={HIT_SLOP}
                onPress={pill.onClear}
                className="items-center justify-center active:opacity-60"
                style={{ height: CHIP_HEIGHT, width: 32 }}
              >
                <UpIcon name="close" size={14} tintColorClassName="accent-primary-foreground" />
              </Pressable>
            ) : null}
          </Capsule>
        );
      })}
    </ScrollView>
  );
}

/** The project pill of the `bar` draft. */
export function projectPillBadge(project: EnvironmentProject | null): ReactNode {
  return project ? <ChipBadge project={project} on /> : undefined;
}

/** Draft `title`: the view's name and, under it, the project, which together open the projects. */
export function TaskProjectTitle(props: {
  readonly title: string;
  readonly filter: TaskProjectFilter;
  /** In the native header, the room its buttons leave. */
  readonly maxWidth?: number | undefined;
}) {
  const gt = useGT();
  const { filter } = props;
  const { selected } = filter;
  const menu = useProjectMenu(filter);
  const project = selected?.title ?? gt`All projects`;
  return (
    <View className="flex-row items-center" style={{ maxWidth: props.maxWidth }}>
      <Menu
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${props.title}, ${project}`}
        actions={menu.actions}
        onPressAction={({ nativeEvent }) => menu.onSelect(nativeEvent.event)}
        style={{ flexShrink: 1 }}
      >
        <View className="min-h-11 justify-center pl-1">
          <Text
            numberOfLines={1}
            className="text-[17px] leading-[21px] font-t3-bold text-foreground"
          >
            {props.title}
          </Text>
          <View className="flex-row items-center gap-1.5">
            {selected ? (
              <TaskProjectBadge
                environmentId={selected.environmentId}
                project={selected}
                size={16}
              />
            ) : null}
            <Text
              numberOfLines={1}
              className={cn(
                "shrink text-[15px] leading-[20px] font-t3-medium",
                selected ? "text-primary-text" : "text-foreground-muted",
              )}
            >
              {project}
            </Text>
            <UpIcon
              name="chevron-down"
              size={13}
              tintColorClassName={selected ? "accent-primary-text" : "accent-icon-muted"}
            />
          </View>
        </View>
      </Menu>
      {selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Show all projects`}
          onPress={() => filter.select(null)}
          className="h-11 w-10 items-center justify-end active:opacity-60"
        >
          <View className="h-[22px] items-center justify-center">
            <UpIcon name="close" size={15} tintColorClassName="accent-icon-muted" />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Up.computer's native header leaves this much of the column to its title. */
export function useHeaderTitleMaxWidth(columnWidth: number) {
  return Math.max(0, columnWidth - (use(HeaderItemsWidthContext) ?? 160));
}

const EDGE_REACH = 14;

/**
 * What the list scrolls into under the title and the filter row, `cover` points tall. Solid,
 * unlike the bot chat's light fade: the title is text, which rows showing through made unreadable.
 */
export function TaskListTopEdge(props: { readonly cover: number; readonly sidebar: boolean }) {
  const theme = useAppearancePreferences().themeVariables;
  const screen = theme[props.sidebar ? "--color-drawer" : "--color-screen"];
  const solid = themeColorWithAlpha(screen, 1);
  return (
    <View
      pointerEvents="none"
      className="absolute top-0 right-0 left-0"
      style={{
        height: props.cover + EDGE_REACH,
        experimental_backgroundImage: `linear-gradient(to bottom, ${solid} 0%, ${solid} ${
          (100 * (props.cover - 4)) / (props.cover + EDGE_REACH)
        }%, ${themeColorWithAlpha(screen, 0)} 100%)`,
      }}
    />
  );
}
