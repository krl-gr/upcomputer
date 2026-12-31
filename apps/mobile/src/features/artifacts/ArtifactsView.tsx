import { LegendList } from "@legendapp/list/react-native";
import {
  artifactListStatus,
  matchingArtifacts,
  type ScopedArtifact,
  withChatArtifacts,
} from "@t3tools/tasks-client/artifacts/artifactLists";
import type { ArtifactChat } from "@t3tools/tasks-client/artifacts/artifactStore";
import { useGT, useMessages } from "gt-react-native";
import { use, useState } from "react";
import { Platform, Pressable, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppBar } from "../../components/ui/AppBar";
import { AppText as Text } from "../../components/ui/AppText";
import { EmptyState } from "../../components/ui/EmptyState";
import { RefreshControl } from "../../components/ui/RefreshControl";
import { useContentBottomInset, useContentTopInset } from "../../components/ui/useBarInset";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useNowMinuteMs } from "../../lib/clock";
import { cn } from "../../lib/cn";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import { NativeScrollView } from "../../native/NativeScrollViewMarker";
import { useProjects } from "../../state/entities";
import { useWorkspaceState } from "../../state/workspace";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { TaskRowGrabContext, useIsItemLifted } from "../bots/chat/botChatTaskDrag";
import { BotChatTaskListDrag } from "../bots/chat/BotChatTaskListDrag";
import { tasksEnvironments } from "../tasks/taskListState";
import { TaskTagChip } from "../tasks/TaskTagChip";
import { artifactStore, useArtifacts, useChatArtifacts } from "./artifactData";
import { artifactKindIcon } from "./ArtifactAuthor";
import { useArtifactGuestStatus, useGuestLabel } from "./artifactGuest";
import { ArtifactGuestMark } from "./ArtifactGuestMark";
import { artifactListMenu, artifactProjectKey } from "./artifactListMenu";
import { updateArtifactPreferences, useArtifactPreferences } from "./artifactPreferences";
import { ArtifactThumbnail } from "./ArtifactThumbnail";
import { useOpenArtifact } from "./openArtifact";

/**
 * Artifacts: everything the connected computers' agents made, last changed first, as pictures or
 * rows. The header has Search and one menu, which holds the view and every filter.
 */
export function ArtifactsView(props: {
  /** The chat this list is beside. */
  readonly chat: ArtifactChat;
}) {
  const { chat } = props;
  const gt = useGT();
  const openArtifact = useOpenArtifact(`${chat.environmentId}:${chat.threadId}`);
  const { view, filters } = useArtifactPreferences();
  const [pickedProject, setPickedProject] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const environments = tasksEnvironments(useWorkspaceState().environments);
  // A computer that goes away for a moment keeps the artifacts it already showed.
  const reachable = environments.filter(
    ({ connectionState, environmentId }) =>
      connectionState === "connected" || artifactStore.readList(environmentId).loaded,
  );
  const listed = useArtifacts(reachable.map((environment) => environment.environmentId));
  const only = filters.thisChat ? chat : null;
  const own = useChatArtifacts(only);
  const all = only && own ? withChatArtifacts(listed, only, own) : listed;
  const projects = useProjects().filter((project) => !project.isScratch);
  const projectOf = new Map(projects.map((project) => [artifactProjectKey(project), project]));
  const projectKey = pickedProject !== null && projectOf.has(pickedProject) ? pickedProject : null;
  const artifacts = matchingArtifacts(all.artifacts, filters, query, chat).filter(
    (artifact) =>
      projectKey === null ||
      artifactProjectKey({ environmentId: artifact.environmentId, id: artifact.projectId }) ===
        projectKey,
  );
  const narrowed =
    projectKey !== null || only !== null || filters.tags.length > 0 || query.trim() !== "";
  const panel = use(BotChatPanelContext);
  const top = useContentTopInset();
  const bottom = useContentBottomInset();
  const android = Platform.OS === "android";
  const insets = panel ? { top, bottom } : undefined;

  const retry = () => {
    for (const { environmentId } of reachable) artifactStore.retryList(environmentId);
    if (only) artifactStore.chats.retry(only);
  };
  const menu = artifactListMenu(
    {
      artifacts: all.artifacts,
      projects,
      computerOf: (environmentId) =>
        environments.length > 1
          ? environments.find((entry) => entry.environmentId === environmentId)?.environmentLabel
          : undefined,
      view,
      filters,
      projectKey,
      onView: (next) => updateArtifactPreferences({ view: next }),
      onFilters: (next) => updateArtifactPreferences({ filters: next }),
      onProject: setPickedProject,
    },
    gt,
  );
  const open = (artifact: ScopedArtifact) =>
    openArtifact({ environmentId: artifact.environmentId, id: artifact.id, version: null });

  return (
    <View className="flex-1 bg-sheet">
      <AppBar
        title={gt`Artifacts`}
        search={{
          value: query,
          onChangeText: setQuery,
          placeholder: gt`Search artifacts`,
          compactToolbar: false,
        }}
        menus={[menu]}
      />
      <BotChatTaskListDrag>
        {(scrollEnabled, onScroll) => (
          <LegendList
            scrollEnabled={scrollEnabled}
            onScroll={onScroll}
            onScrollBeginDrag={panel?.leaveComposer}
            // Another look or another filter starts the list from its top.
            key={JSON.stringify([view, filters, projectKey])}
            data={artifacts}
            // Rows name their project, whose name can change while the artifacts stay the same.
            extraData={projects}
            keyExtractor={(artifact) => `${artifact.environmentId}:${artifact.id}`}
            estimatedItemSize={view === "grid" ? 330 : 72}
            // A card that scrolls near loads its picture; a recycled one would show the last card's.
            recycleItems={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            alwaysBounceVertical
            showsVerticalScrollIndicator={!android}
            renderScrollComponent={android ? undefined : NativeScrollView}
            contentInsetAdjustmentBehavior={insets ? "never" : "automatic"}
            contentInset={android ? undefined : insets}
            scrollIndicatorInsets={insets}
            automaticallyAdjustsScrollIndicatorInsets={insets === undefined}
            refreshControl={
              <RefreshControl
                refreshing={false}
                onRefresh={retry}
                progressViewOffset={android ? insets?.top : undefined}
              />
            }
            contentContainerStyle={{
              paddingTop: 8 + (android ? (insets?.top ?? 0) : 0),
              paddingBottom: 24 + (android ? (insets?.bottom ?? 0) : 0),
            }}
            renderItem={({ item }) =>
              view === "grid" ? (
                <ArtifactCard artifact={item} onOpen={open} />
              ) : (
                <ArtifactRow
                  artifact={item}
                  project={
                    projectKey === null
                      ? projectOf.get(
                          artifactProjectKey({
                            environmentId: item.environmentId,
                            id: item.projectId,
                          }),
                        )?.title
                      : undefined
                  }
                  onOpen={open}
                />
              )
            }
            ListEmptyComponent={
              <ArtifactsEmpty
                state={
                  environments.length === 0
                    ? "no-computer"
                    : reachable.length === 0
                      ? "offline"
                      : all.unsupported
                        ? "unsupported"
                        : artifactListStatus(all, artifacts, narrowed)
                }
                onRetry={retry}
              />
            }
          />
        )}
      </BotChatTaskListDrag>
    </View>
  );
}

interface ArtifactItemProps {
  readonly artifact: ScopedArtifact;
  readonly onOpen: (artifact: ScopedArtifact) => void;
}

/** In a bot chat's panel, holding an item and moving on drags its artifact to the composer. */
function useItemDrag(artifact: ScopedArtifact) {
  const grab = use(TaskRowGrabContext);
  const lifted = useIsItemLifted(artifact.id);
  const { environmentId, id, title, kind } = artifact;
  const onTouchStart = grab
    ? () => grab({ environmentId, artifactId: id, title, icon: artifactKindIcon(kind) })
    : undefined;
  return { onTouchStart, lifted };
}

function useItemTime(artifact: ScopedArtifact) {
  const m = useMessages();
  const now = useNowMinuteMs();
  return formatCompactRelativeTime(artifact.lastChange.createdAt, m, now);
}

function ArchivedMark() {
  const gt = useGT();
  return (
    <UpIcon
      name="archive"
      size={15}
      tintColorClassName="accent-icon-muted"
      accessibilityLabel={gt({ context: "status of an archived artifact" })`Archived`}
    />
  );
}

function ArtifactCard({ artifact, onOpen }: ArtifactItemProps) {
  const time = useItemTime(artifact);
  const guest = useArtifactGuestStatus(artifact);
  const guestLabel = useGuestLabel(guest);
  const { onTouchStart, lifted } = useItemDrag(artifact);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[artifact.title, time, guestLabel].filter(Boolean).join(", ")}
      onPress={() => onOpen(artifact)}
      onTouchStart={onTouchStart}
      className={cn("mx-5 mb-7", lifted ? "opacity-40" : "active:opacity-70")}
    >
      <ArtifactThumbnail artifact={artifact} />
      <View className="gap-0.5 px-1 pt-3">
        <Text numberOfLines={1} className="text-[17px] font-t3-medium text-foreground">
          {artifact.title}
        </Text>
        <View className="flex-row items-center gap-1.5">
          {artifact.archivedAt === null ? null : <ArchivedMark />}
          <Text className="text-[15px] text-foreground-muted">{time}</Text>
          <ArtifactGuestMark status={guest} />
        </View>
      </View>
    </Pressable>
  );
}

function ArtifactRow(props: ArtifactItemProps & { readonly project: string | undefined }) {
  const { artifact } = props;
  const time = useItemTime(artifact);
  const guest = useArtifactGuestStatus(artifact);
  const guestLabel = useGuestLabel(guest);
  const { onTouchStart, lifted } = useItemDrag(artifact);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[artifact.title, props.project, time, guestLabel]
        .filter(Boolean)
        .join(", ")}
      onPress={() => props.onOpen(artifact)}
      onTouchStart={onTouchStart}
      className={cn(
        "mx-2 min-h-[52px] flex-row items-start gap-3 rounded-xl px-3 py-2.5",
        lifted ? "opacity-40" : "active:bg-foreground/5",
      )}
    >
      <View className="h-[22px] justify-center">
        <UpIcon
          name={artifactKindIcon(artifact.kind)}
          size={19}
          tintColorClassName="accent-icon-muted"
        />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            className="min-w-0 flex-1 text-[17px] leading-[22px] text-foreground"
          >
            {artifact.title}
          </Text>
          {artifact.archivedAt === null ? null : <ArchivedMark />}
          <Text className="text-[15px] text-foreground-muted">{time}</Text>
        </View>
        {props.project !== undefined || artifact.tags.length > 0 || guest ? (
          <View className="flex-row items-center gap-1.5 overflow-hidden">
            {props.project === undefined ? null : (
              <Text numberOfLines={1} className="min-w-0 shrink text-sm text-foreground-muted">
                {props.project}
              </Text>
            )}
            <ArtifactGuestMark status={guest} />
            {artifact.tags.slice(0, 3).map((tag) => (
              <TaskTagChip key={tag} tag={tag} />
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function ArtifactsEmpty(props: {
  readonly state: "no-computer" | "offline" | "unsupported" | ReturnType<typeof artifactListStatus>;
  readonly onRetry: () => void;
}) {
  const gt = useGT();
  switch (props.state) {
    case "ready":
      return null;
    case "loading":
      return (
        <View className="items-center py-12">
          <AppActivityIndicator
            colorClassName="accent-icon"
            accessibilityLabel={gt`Loading artifacts`}
          />
        </View>
      );
    case "failed":
      return (
        <EmptyState
          variant="plain"
          title={gt`Artifacts didn't load`}
          detail=""
          actionLabel={gt`Retry`}
          onAction={props.onRetry}
        />
      );
    case "no-computer":
      return (
        <EmptyState
          variant="plain"
          title={gt`Connect a computer`}
          detail={gt`Add an environment in Settings to see its artifacts.`}
        />
      );
    case "offline":
      return (
        <EmptyState
          variant="plain"
          title={gt`Computer offline`}
          detail={gt`Reconnect to load its artifacts.`}
        />
      );
    case "unsupported":
      return (
        <EmptyState
          variant="plain"
          title={gt`Artifacts unavailable`}
          detail={gt`Update this computer's Up.computer to see its artifacts here.`}
        />
      );
    case "no-match":
      return (
        <EmptyState variant="plain" title={gt`No artifacts match the current filters`} detail="" />
      );
    case "empty":
      return (
        <EmptyState
          variant="plain"
          title={gt`No artifacts yet`}
          detail={gt`Ask a bot for a table, a comparison or a map. It shows up here and stays up to date.`}
        />
      );
  }
}
