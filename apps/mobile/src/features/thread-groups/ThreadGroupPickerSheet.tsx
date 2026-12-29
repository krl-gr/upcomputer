import { useAtomValue } from "@effect/atom-react";
import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import * as Haptics from "expo-haptics";
import { part, plural, useGT } from "gt-react-native";
import { useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, View, type TextInputInstance } from "react-native";

import { AppBar } from "../../components/ui/AppBar";
import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { KeyboardPaddedBody } from "../../components/ui/KeyboardPaddedBody";
import { ListSection } from "../../components/ui/ListSection";
import { SearchField } from "../../components/ui/SearchField";
import { SheetScrollView } from "../../components/ui/SheetScrollView";
import { cn } from "../../lib/cn";
import { environmentThreadShells } from "../../state/threads";
import { ThreadGroupIcon } from "../threads/ThreadGroupEditSheet";
import { useRecentThreadGroupIds } from "./recentThreadGroups";
import type { ThreadGroupTarget } from "./threadGroupEditMode";
import { moveThreadsToGroup, removeThreadsFromGroup } from "./threadGroupMoves";
import {
  threadGroupMemberCounts,
  threadGroupPickerSections,
  uniformThreadGroupId,
} from "./threadGroupPicker";

/** With this many groups, finding one by typing beats scrolling. */
const SEARCH_FIRST_GROUPS = 8;

export type ThreadGroupPickerParams = {
  /** The threads to move, as they were when the person chose them. */
  readonly threads: ReadonlyArray<ThreadGroupTarget>;
};

/** Moves one or many threads into a group, a new group, or out of their groups. */
export function ThreadGroupPickerSheet({ route }: StaticScreenProps<ThreadGroupPickerParams>) {
  const gt = useGT();
  const navigation = useNavigation();
  const { threads } = route.params;
  const groups = useAtomValue(environmentThreadShells.listedThreadGroupsAtom);
  const memberCounts = threadGroupMemberCounts(
    useAtomValue(environmentThreadShells.threadShellsAtom),
  );
  // Read once: the pick itself changes the order while the sheet is closing.
  const recentIds = useRecentThreadGroupIds();
  const [recentGroupIds] = useState(recentIds);
  const [autoFocus] = useState(groups.length >= SEARCH_FIRST_GROUPS);
  const inputRef = useRef<TextInputInstance>(null);
  const picked = useRef(false);
  const [query, setQuery] = useState("");
  const sections = threadGroupPickerSections({ groups, threads, recentGroupIds, query });
  const currentId = uniformThreadGroupId(threads);
  const showsCurrent = groups.some((group) => group.id === currentId);
  const count = threads.length;

  // A second tap while the sheet closes must not send a second move.
  const finish = (write: () => Promise<number>) => {
    if (picked.current) return;
    picked.current = true;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    void write();
    navigation.goBack();
  };
  const createGroup = () =>
    navigation.navigate("ThreadGroupEdit", {
      mode: "create",
      targetThreads: threads,
      fromPicker: true,
      ...(sections.createName === null ? {} : { initialName: sections.createName }),
    });
  const groupRow = (group: ThreadGroup) => {
    const members = memberCounts.get(group.id) ?? 0;
    const selected = group.id === currentId;
    return (
      <PickerRow
        key={group.id}
        leading={
          group.icon ? (
            <ThreadGroupIcon icon={group.icon} size={20} />
          ) : (
            <SymbolView name="folder" size={17} tintColorClassName="accent-icon-muted" />
          )
        }
        title={group.name}
        detail={String(members)}
        accessibilityLabel={[
          group.name,
          gt`${plural(
            { count: members },
            {
              one: part`${{ shown: String(members) }} thread`,
              other: part`${{ shown: String(members) }} threads`,
            },
          )}`,
        ].join(", ")}
        selected={selected}
        reservesCheckmark={showsCurrent}
        onPress={() =>
          selected ? navigation.goBack() : finish(() => moveThreadsToGroup(threads, group))
        }
      />
    );
  };

  return (
    <View className="flex-1 bg-sheet" collapsable={false}>
      <AppBar
        title={
          count === 1
            ? gt`Move to group`
            : gt`${plural(
                { count },
                {
                  one: part`Move ${{ count }} thread`,
                  other: part`Move ${{ count }} threads`,
                },
              )}`
        }
        onClose={() => navigation.goBack()}
        hideBottomBorder
      />
      <KeyboardPaddedBody>
        <SheetScrollView
          className="flex-1"
          stickyHeaderIndices={[0]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
        >
          <View className="flex-row bg-sheet px-5 pb-3 pt-2">
            <SearchField
              inputRef={inputRef}
              autoFocus={autoFocus}
              accessibilityLabel={gt`Search groups`}
              clearAccessibilityLabel={gt`Clear search`}
              placeholder={gt`Search groups`}
              value={query}
              onChangeText={setQuery}
            />
          </View>
          <View className="gap-6 px-5 pt-1">
            {sections.showsCreate ? (
              <ListSection>
                <PickerRow
                  leading={
                    <SymbolView name="plus" size={17} tintColorClassName="accent-icon-muted" />
                  }
                  title={
                    sections.createName === null
                      ? gt`New group…`
                      : gt`Create “${{ name: sections.createName }}”`
                  }
                  onPress={createGroup}
                />
              </ListSection>
            ) : null}
            {groups.length === 0 && query.trim() === "" ? (
              <EmptyState
                variant="plain"
                title={gt`No groups yet`}
                detail={gt`Threads in a group list together, also across projects and machines.`}
              />
            ) : null}
            {sections.recent.length > 0 ? (
              <ListSection title={gt({ context: "recently used thread groups" })`Recent`}>
                {sections.recent.map(groupRow)}
              </ListSection>
            ) : null}
            {sections.all.length > 0 ? (
              <ListSection {...(query.trim() === "" ? { title: gt`All groups` } : {})}>
                {sections.all.map(groupRow)}
              </ListSection>
            ) : null}
            {sections.canRemove ? (
              <ListSection>
                <PickerRow
                  leading={
                    <SymbolView
                      name="xmark"
                      size={17}
                      tintColorClassName="accent-danger-foreground"
                    />
                  }
                  title={gt`Remove from group`}
                  destructive
                  onPress={() => finish(() => removeThreadsFromGroup(threads))}
                />
              </ListSection>
            ) : null}
          </View>
        </SheetScrollView>
      </KeyboardPaddedBody>
    </View>
  );
}

function PickerRow(props: {
  readonly leading: ReactNode;
  readonly title: string;
  readonly detail?: string;
  readonly accessibilityLabel?: string;
  readonly selected?: boolean;
  /** Keeps the checkmark's space on rows without one, so the details line up. */
  readonly reservesCheckmark?: boolean;
  readonly destructive?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.title}
      accessibilityState={props.selected === undefined ? undefined : { selected: props.selected }}
      className="min-h-[44px] flex-row items-center gap-3 px-4 py-2 active:bg-subtle android:min-h-[48px]"
      onPress={props.onPress}
    >
      <View className="w-6 shrink-0 items-center">{props.leading}</View>
      <Text
        className={cn(
          "min-w-0 flex-1 text-base",
          props.destructive ? "text-danger-foreground" : "text-foreground",
        )}
        numberOfLines={1}
      >
        {props.title}
      </Text>
      {props.detail ? (
        <Text className="shrink-0 text-sm tabular-nums text-foreground-muted">{props.detail}</Text>
      ) : null}
      {props.reservesCheckmark ? (
        <View className="w-[16px] shrink-0 items-center">
          {props.selected ? (
            <SymbolView
              name="checkmark"
              size={16}
              tintColorClassName="accent-icon"
              type="monochrome"
              weight="semibold"
            />
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}
