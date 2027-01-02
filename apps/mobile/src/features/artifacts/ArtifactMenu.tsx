import type { ArtifactGuestStatus } from "@t3tools/tasks-client/artifacts/guestLinks";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import { useGT } from "gt-react-native";
import type { ReactNode } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { AppText as Text } from "../../components/ui/AppText";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { UpIcon, type UpIconName } from "../../components/up-icons/UpIcon";
import { themeColorWithAlpha } from "../../lib/mobileTheme";
import { useProjects } from "../../state/entities";
import { useBotChatRaisedStyle } from "../bots/chat/botChatSurface";
import { useAppearancePreferences } from "../settings/appearance/AppearancePreferencesProvider";
import { TaskProjectBadge } from "../tasks/TaskProjectBadge";
import { TaskTagChip } from "../tasks/TaskTagChip";
import { ArtifactAuthor } from "./ArtifactAuthor";
import { ArtifactGuestMark } from "./ArtifactGuestMark";

export type ArtifactViewMode = "preview" | "data";

const CARD_WIDTH = 304;
const FADES = Platform.OS === "ios";

/** Everything about the artifact on screen, on a card above the viewer's one button. */
export function ArtifactMenu(props: {
  readonly artifact: ScopedArtifact;
  /** The number of the version on screen, and who made it. */
  readonly shown: number;
  readonly change: Pick<ScopedArtifact["lastChange"], "author" | "createdAt">;
  /** Null while the version has no data to show. */
  readonly view: ArtifactViewMode | null;
  /** Where the card may reach: from under the status bar to just above the button. */
  readonly top: number;
  readonly bottom: number;
  /** How far the card keeps from the sides, as the button under it does. */
  readonly edge: number;
  readonly onClose: () => void;
  readonly onVersions: () => void;
  readonly onRestore: () => void;
  readonly onView: (view: ArtifactViewMode) => void;
  /** Missing where notes have nowhere to go: a text document, or a page without a chat. */
  readonly onAnnotate: (() => void) | null;
  readonly onCopyLink: () => void;
  readonly guest: ArtifactGuestStatus | null;
  /** Missing where guest links are off or this person may not make them. */
  readonly onShare: (() => void) | null;
  /** Missing while no link is open. */
  readonly onStopSharing: (() => void) | null;
  /** Missing for an artifact without a chat, and beside that chat. */
  readonly onOpenChat: (() => void) | null;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  const { artifact, shown, change, onClose } = props;
  const screen = useAppearancePreferences().themeVariables["--color-screen"];
  const raised = useBotChatRaisedStyle();
  const project =
    useProjects().find(
      (entry) => entry.environmentId === artifact.environmentId && entry.id === artifact.projectId,
    ) ?? null;
  const old = shown !== artifact.currentVersion;
  const then = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <>
      <Animated.View
        entering={FADES ? FadeIn.duration(120) : undefined}
        exiting={FADES ? FadeOut.duration(100) : undefined}
        className="absolute inset-0"
        style={{ backgroundColor: themeColorWithAlpha(screen, 0.6) }}
      >
        <Pressable accessible={false} className="flex-1" onPress={onClose} />
      </Animated.View>
      <Animated.View
        entering={FADES ? FadeIn.duration(140) : undefined}
        exiting={FADES ? FadeOut.duration(100) : undefined}
        pointerEvents="box-none"
        className="absolute items-end justify-end"
        style={{ top: props.top, bottom: props.bottom, left: props.edge, right: props.edge }}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        <View style={[raised, CARD]}>
          <ScrollView alwaysBounceVertical={false} contentContainerStyle={{ paddingBottom: 6 }}>
            <View className="flex-row items-start gap-3 px-5 pt-4 pb-3.5">
              <TaskProjectBadge
                environmentId={artifact.environmentId}
                project={project}
                size={22}
              />
              <View className="min-w-0 flex-1 gap-1">
                <Text
                  accessibilityRole="header"
                  numberOfLines={2}
                  className="text-[17px] leading-[22px] font-t3-medium text-foreground"
                >
                  {artifact.title}
                </Text>
                {project ? (
                  <Text numberOfLines={1} className="text-sm text-foreground-muted">
                    {project.title}
                  </Text>
                ) : null}
                {artifact.tags.length > 0 ? (
                  <View className="flex-row flex-wrap gap-1.5 pt-1">
                    {artifact.tags.map((tag) => (
                      <TaskTagChip key={tag} tag={tag} />
                    ))}
                  </View>
                ) : null}
                <View className="flex-row pt-1">
                  <ArtifactAuthor
                    author={change.author}
                    createdAt={change.createdAt}
                    environmentId={artifact.environmentId}
                  />
                </View>
                <ArtifactGuestMark status={props.guest} />
              </View>
            </View>
            <View className="mb-1.5 h-px bg-border-subtle" />
            <MenuRow
              icon="history"
              label={gt`Versions`}
              onPress={then(props.onVersions)}
              end={
                <>
                  <Text className="text-[15px] tabular-nums text-foreground-muted">
                    {old ? `v${shown}` : `v${shown} ${gt`Latest`}`}
                  </Text>
                  <UpIcon name="chevron-right" size={15} tintColorClassName="accent-icon-muted" />
                </>
              }
            />
            {old ? (
              <MenuRow
                icon="undo"
                label={gt`Restore v${{ version: shown }}`}
                onPress={then(props.onRestore)}
              />
            ) : null}
            {props.view === null ? null : (
              <View className="min-h-12 flex-row items-center gap-4 pr-3.5 pl-5">
                <UpIcon name="eye" size={21} tintColorClassName="accent-icon" />
                <Text className="text-[17px] text-foreground">
                  {gt({ context: "noun: how an artifact is shown" })`View`}
                </Text>
                <SegmentedControl
                  className="min-w-0 flex-1"
                  size="compact"
                  role="button"
                  options={[
                    { value: "preview", label: gt`Preview` },
                    { value: "data", label: gt({ context: "an artifact's data" })`Data` },
                  ]}
                  selected={props.view}
                  onSelect={(view) => then(() => props.onView(view))()}
                />
              </View>
            )}
            <Separator />
            {props.onAnnotate ? (
              <MenuRow icon="cursor-click" label={gt`Annotate`} onPress={then(props.onAnnotate)} />
            ) : null}
            <MenuRow
              icon="link"
              label={old ? gt`Copy link to v${{ version: shown }}` : gt`Copy link`}
              onPress={then(props.onCopyLink)}
            />
            {props.onShare ? (
              <MenuRow
                icon="user-plus"
                label={gt`Share with guest`}
                onPress={then(props.onShare)}
              />
            ) : null}
            {props.onStopSharing ? (
              <MenuRow icon="user-x" label={gt`Stop sharing`} onPress={then(props.onStopSharing)} />
            ) : null}
            {props.onOpenChat ? (
              <MenuRow
                icon="message"
                label={gt`Open source chat`}
                onPress={then(props.onOpenChat)}
              />
            ) : null}
            <Separator />
            <MenuRow
              icon="archive"
              label={
                artifact.archivedAt === null
                  ? gt({ context: "verb: put an artifact away" })`Archive`
                  : gt`Unarchive`
              }
              onPress={then(props.onArchive)}
            />
          </ScrollView>
        </View>
      </Animated.View>
    </>
  );
}

const CARD = {
  width: CARD_WIDTH,
  maxWidth: "100%",
  flexShrink: 1,
  borderRadius: 26,
  overflow: "hidden",
} as const;

const Separator = () => <View className="mx-5 my-1.5 h-px bg-border-subtle" />;

function MenuRow(props: {
  readonly icon: UpIconName;
  readonly label: string;
  readonly end?: ReactNode;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="menuitem"
      onPress={props.onPress}
      className="min-h-12 flex-row items-center gap-4 px-5 active:opacity-60"
    >
      <UpIcon name={props.icon} size={21} tintColorClassName="accent-icon" />
      <Text numberOfLines={1} className="min-w-0 flex-1 text-[17px] text-foreground">
        {props.label}
      </Text>
      {props.end}
    </Pressable>
  );
}
