import { useAtomValue } from "@effect/atom-react";
import { StackActions, useNavigation, type StaticScreenProps } from "@react-navigation/native";
import {
  editedThreadGroup,
  groupIconColorLabels,
  groupIconNames,
  threadGroupEdits,
} from "@t3tools/client-runtime/thread-group-editor";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  currentThreadGroup,
  pickDefaultGroupIcon,
  threadGroupEditTargets,
} from "@t3tools/client-runtime/state/thread-groups";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { ProjectIconColor } from "@t3tools/contracts/project";
import { PROJECT_ICON_COLORS } from "@t3tools/shared/mobileTheme";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, AppTextInput, PLAIN_INPUT_LINE_STYLE } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { FitSheet } from "../../components/ui/FitSheet";
import { Notice } from "../../components/ui/Notice";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { uuidv4 } from "../../lib/uuid";
import { appAtomRegistry } from "../../state/atom-registry";
import { environmentThreadShells } from "../../state/threads";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { ThreadGroupIcon } from "../threads/ThreadGroupEditSheet";
import { threadGroupDraft } from "../threads/threadGroupActions";
import { openPickedProject } from "./groupableProjects";
import { readGroupableProjects, readNewGroupProjects } from "./newGroupProjects";
import {
  isThreadGroupCreate,
  newThreadGroup,
  threadGroupNamed,
  type ThreadGroupEditParams,
} from "./threadGroupEditMode";
import { ChoiceCell, FadeInPanel } from "./threadGroupMotion";
import { moveThreadsToGroup, updateThreadGroups } from "./threadGroupMoves";

/** An edit that writes to more threads than this shows progress until every write answers. */
const SLOW_EDIT_MEMBERS = 20;

export function ThreadGroupCreateEditSheet({ route }: StaticScreenProps<ThreadGroupEditParams>) {
  const params = route.params;
  const create = isThreadGroupCreate(params) ? params : null;
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const gt = useGT();
  const m = useMessages();
  const listedGroups = useAtomValue(environmentThreadShells.listedThreadGroupsAtom);
  const [draft, setDraft] = useState(() =>
    threadGroupDraft(
      isThreadGroupCreate(params)
        ? newThreadGroup(uuidv4(), params.initialName ?? "", listedGroups)
        : params,
    ),
  );
  // The letters follow the typed name until the person writes their own.
  const [ownLetters, setOwnLetters] = useState(create === null);
  const [saving, setSaving] = useState(false);
  const groupGone = useAtomValue(
    environmentThreadShells.threadShellsAtom,
    (threads) => create === null && currentThreadGroup(threads, draft.id) === null,
  );
  const [search, setSearch] = useState("");
  const next = editedThreadGroup(draft);
  const existing = create ? threadGroupNamed(listedGroups, draft.name) : undefined;
  const changeName = (name: string) =>
    setDraft({
      ...draft,
      name,
      ...(ownLetters ? {} : { letters: pickDefaultGroupIcon(name, listedGroups).text }),
    });
  const openComposer = (project: EnvironmentProject, group: ThreadGroup) => {
    navigation.dispatch(StackActions.pop());
    selectDetail({
      name: "Thread",
      params: {
        draft: {
          requestId: uuidv4(),
          environmentId: String(project.environmentId),
          projectId: String(project.id),
          title: project.title,
          group,
        },
      },
    });
  };
  // The sheet stays open until there is a project, so a cancelled choice keeps the new group.
  const startInGroup = (group: ThreadGroup) => {
    const projects = readNewGroupProjects();
    if (projects.length === 0) {
      Dialog.alert(
        gt`No project can use groups`,
        gt`Connect a computer with a project and Thread groups turned on, then try again.`,
      );
      return;
    }
    if (projects.length === 1) {
      openComposer(projects[0]!.project, group);
      return;
    }
    void Dialog.choose(
      gt`Choose project`,
      projects.map(({ project, label }) => ({
        text: label,
        onPress: () =>
          openPickedProject(project, {
            readNow: readGroupableProjects,
            open: (current) => openComposer(current, group),
            unavailable: () =>
              Dialog.alert(
                gt`This project can't use groups now`,
                gt`Check that its computer is connected and has Thread groups turned on, then try again.`,
              ),
          }),
      })),
    );
  };
  const confirm = async () => {
    // A listed group keeps its own icon, so joining it does not need a valid one here.
    const group = existing ?? next;
    if (!group || saving) return;
    if (create?.openComposerOnCreate) {
      startInGroup(group);
      return;
    }
    if (create) {
      navigation.dispatch(StackActions.pop(create.fromPicker ? 2 : 1));
      if (create.targetThreads?.length) void moveThreadsToGroup(create.targetThreads, group);
      return;
    }
    const threads = appAtomRegistry.get(environmentThreadShells.threadShellsAtom);
    const written = updateThreadGroups(threadGroupEdits(draft, threads));
    if (threadGroupEditTargets(threads, draft.id).length > SLOW_EDIT_MEMBERS) {
      setSaving(true);
      await written;
    }
    navigation.goBack();
  };
  const modes = [
    { value: "lucide", label: gt`Icon` },
    { value: "emoji", label: gt`Emoji` },
    { value: "monogram", label: gt`Monogram` },
  ] as const;
  const field = draft.mode === "emoji" ? "emoji" : "letters";
  const inputLabel =
    draft.mode === "lucide" ? gt`Search` : draft.mode === "emoji" ? gt`Emoji` : gt`Letters`;
  const inputStyle = "min-h-12 rounded-xl bg-subtle px-4 text-base";
  const names = draft.mode === "lucide" ? groupIconNames(search) : [];
  return (
    <FitSheet
      avoidsKeyboard
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      header={
        <SheetHeader
          title={create ? gt`New group` : gt`Edit group`}
          onCancel={() => navigation.goBack()}
          dismissDisabled={saving}
          confirm={{
            label: create ? gt({ context: "verb, creates a thread group" })`Create` : gt`Save`,
            disabled: (!next && !existing) || groupGone,
            loading: saving,
            onPress: () => void confirm(),
          }}
        />
      }
      footer={
        draft.mode !== "lucide" || draft.iconName ? (
          <Button
            fullWidth
            tone="text"
            label={gt`Remove icon`}
            onPress={() => setDraft({ ...draft, mode: "lucide", iconName: undefined })}
          />
        ) : null
      }
    >
      {groupGone && !saving ? <Notice message={gt`This group has no threads now.`} /> : null}
      <View className="flex-row items-center gap-3">
        {next?.icon ? (
          <FadeInPanel key={`${draft.mode}:${draft.iconName ?? ""}:${draft.color}`}>
            <ThreadGroupIcon icon={next.icon} size={28} />
          </FadeInPanel>
        ) : null}
        <AppTextInput
          className={`${inputStyle} flex-1`}
          style={PLAIN_INPUT_LINE_STYLE}
          accessibilityLabel={gt`Group name`}
          placeholder={gt`Group name`}
          maxLength={80}
          value={draft.name}
          onChangeText={changeName}
        />
      </View>
      {existing ? (
        <AppText
          textRole="footnote"
          accessibilityLiveRegion="polite"
          className="-mt-2 text-foreground-muted"
        >
          {gt`A group with this name exists. Threads will join it.`}
        </AppText>
      ) : null}
      <SegmentedControl
        options={modes}
        selected={draft.mode}
        onSelect={(mode) => setDraft({ ...draft, mode })}
      />
      <AppTextInput
        key={draft.mode}
        className={inputStyle}
        style={PLAIN_INPUT_LINE_STYLE}
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={inputLabel}
        placeholder={inputLabel}
        value={draft.mode === "lucide" ? search : draft[field]}
        onChangeText={(value) => {
          if (draft.mode === "lucide") {
            setSearch(value);
            return;
          }
          if (field === "letters") setOwnLetters(true);
          setDraft({ ...draft, [field]: value });
        }}
      />
      <FadeInPanel key={`panel:${draft.mode}`} className="gap-4">
        {draft.mode !== "emoji" ? (
          <View className="flex-row flex-wrap">
            {ProjectIconColor.literals.map((color) => (
              <ChoiceCell
                key={color}
                accessibilityLabel={m(groupIconColorLabels[color])}
                selected={draft.color === color}
                className="size-full items-center justify-center"
                onSelect={() =>
                  setDraft({ ...draft, color, iconName: draft.iconName ?? "folder-code" })
                }
              >
                <View
                  className="size-8 items-center justify-center rounded-full"
                  style={{
                    borderColor: PROJECT_ICON_COLORS[color],
                    borderWidth: draft.color === color ? 2 : 0,
                  }}
                >
                  <View
                    className="size-6 rounded-full"
                    style={{ backgroundColor: PROJECT_ICON_COLORS[color] }}
                  />
                </View>
              </ChoiceCell>
            ))}
          </View>
        ) : null}
        {draft.mode === "lucide" ? (
          <View className="flex-row flex-wrap">
            {names.length === 0 ? (
              <AppText className="text-sm text-foreground-muted">{gt`No results`}</AppText>
            ) : null}
            {names.map((name) => (
              <ChoiceCell
                key={name}
                accessibilityLabel={name}
                selected={draft.iconName === name}
                className={
                  draft.iconName === name
                    ? "size-full items-center justify-center rounded-xl bg-subtle"
                    : "size-full items-center justify-center"
                }
                onSelect={() => setDraft({ ...draft, iconName: name })}
              >
                <ThreadGroupIcon icon={{ kind: "lucide", name, color: draft.color }} size={22} />
              </ChoiceCell>
            ))}
          </View>
        ) : null}
      </FadeInPanel>
    </FitSheet>
  );
}
