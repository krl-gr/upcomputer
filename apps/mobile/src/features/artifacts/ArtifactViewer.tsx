import { StackActions, useNavigation } from "@react-navigation/native";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  artifactDataMarkdown,
  type ArtifactPageMessage,
  type ArtifactPick,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import { artifactMarkdownLink } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { use, useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import * as Dialog from "../../components/ui/Dialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { useBarOverlap, useContentBottomInset } from "../../components/ui/useBarInset";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useHardwareBack } from "../../lib/backHandler";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { insertComposerDraftContext } from "../../state/use-composer-drafts";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { useArtifactActions } from "./artifactActions";
import {
  artifactStore,
  showVersion,
  useArtifactPage,
  useLastValue,
  useShownVersion,
} from "./artifactData";
import { ArtifactDocument } from "./ArtifactDocument";
import { artifactMarkdown } from "./ArtifactMarkdown";
import { ArtifactMenu, type ArtifactViewMode } from "./ArtifactMenu";
import { artifactNote } from "./artifactNote";
import { ArtifactNoteField } from "./ArtifactNoteField";
import { ArtifactPageView } from "./ArtifactPageView";
import {
  ARTIFACT_CONTROL_HEIGHT,
  ArtifactCapsule,
  ArtifactPill,
  ArtifactPillButton,
  ArtifactPillDot,
  ArtifactPillText,
} from "./ArtifactPill";
import { useOpenArtifactLink } from "./openArtifact";
import { artifactViewerState } from "./viewerState";

/** Between the viewer's controls, and from them to the composer or the screen's bottom edge. */
const GAP = 8;
const EDGE = 16;

const MENU_BUTTON = {
  width: ARTIFACT_CONTROL_HEIGHT,
  height: ARTIFACT_CONTROL_HEIGHT,
  borderRadius: ARTIFACT_CONTROL_HEIGHT / 2,
} as const;

/**
 * One artifact, edge to edge. There is no header: the tab or the page's bar already names it, and
 * the rest sits behind one floating button, with a pill beside it for a temporary state.
 */
export function ArtifactViewer(props: {
  readonly artifact: ScopedArtifact;
  /** The chat it is open for, `environment:thread`, where notes go; null when there is none. */
  readonly chatKey: string | null;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const { artifact, chatKey } = props;
  const { environmentId, id, currentVersion, sourceThreadId } = artifact;
  const shown = useShownVersion(artifact) ?? currentVersion;
  const old = shown !== currentVersion;
  const key = { environmentId, id, version: shown };
  const loaded = useArtifactPage(key);
  const page = useLastValue(loaded?.value);
  const actions = useArtifactActions(artifact);
  const openArtifactLink = useOpenArtifactLink(environmentId, chatKey);
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<ArtifactViewMode>("preview");
  const [annotating, setAnnotating] = useState(false);
  const [pick, setPick] = useState<ArtifactPick | null>(null);
  const [stopped, setStopped] = useState<number | null>(null);
  const data = page?.version.data ?? null;
  const showsData = view === "data" && data !== null;

  const panel = use(BotChatPanelContext);
  const top = useBarOverlap();
  const safeArea = useSafeAreaInsets();
  const bottom = Math.max(useContentBottomInset(), safeArea.bottom);
  const corner = bottom + GAP + ARTIFACT_CONTROL_HEIGHT;
  const insets = { top, bottom, corner: corner + GAP };

  /** Back to the plain page: the way out of every state but an old version. */
  const reset = () => {
    setAnnotating(false);
    setPick(null);
    setView("preview");
  };
  const modal = menuOpen || annotating || showsData;
  // Back first leaves what is open over the page; a panel's hidden tab has no say.
  useHardwareBack(modal && (panel?.shown ?? true), () => {
    if (menuOpen) setMenuOpen(false);
    else reset();
    return true;
  });
  const followLink = (href: string) => {
    if (openArtifactLink(href) || !/^(https?:\/\/|mailto:)/i.test(href)) return;
    // The page has no way out of its own, so the person sees the whole address before it is used.
    Dialog.alert(gt`This page links to another site`, href, [
      { text: gt`Cancel`, style: "cancel" },
      {
        text: gt({ context: "button that opens a web address" })`Open`,
        onPress: () => void tryOpenExternalUrl(href),
      },
    ]);
  };
  const onMessage = (message: Exclude<ArtifactPageMessage, { type: "ready" }>) => {
    switch (message.type) {
      case "state":
        if (page)
          artifactStore.saveState(
            { environmentId, id, version: page.version.version },
            message.patch,
            !old,
          );
        return;
      case "pick":
        if (annotating) setPick(message.pick);
        return;
      case "escape":
        return reset();
      case "link":
        return followLink(message.href);
    }
  };
  const attach = (comment: string) => {
    if (!pick || !page || chatKey === null) return;
    insertComposerDraftContext(
      chatKey,
      artifactNote({
        artifact,
        version: page.version.version,
        pick,
        comment,
        noteId: `artifact-${Date.now()}`,
      }),
    );
    reset();
    // The panel's composer is on screen; from a page of its own, the chat with the note is behind.
    if (panel === null) navigation.goBack();
  };

  const openVersions = () =>
    navigation.dispatch(
      StackActions.push("ArtifactVersions", {
        environmentId: String(environmentId),
        artifactId: String(id),
      }),
    );

  const state = artifactViewerState({
    annotating,
    showsData,
    shown,
    current: currentVersion,
    onScreen: page?.version.version,
    failed: loaded?.failed === true,
  });
  const pill =
    state === "annotating" ? (
      <ArtifactPill>
        <View className="pl-2">
          <UpIcon name="cursor-click" size={16} tintColorClassName="accent-primary" />
        </View>
        <ArtifactPillText>{gt`Annotating`}</ArtifactPillText>
        <ArtifactPillDot />
        <ArtifactPillButton label={gt`Done`} onPress={reset} />
      </ArtifactPill>
    ) : state === "data" ? (
      <ArtifactPill>
        <ArtifactPillText>{gt({ context: "an artifact's data" })`Data`}</ArtifactPillText>
        <ArtifactPillDot />
        <ArtifactPillButton label={gt`Done`} onPress={reset} />
      </ArtifactPill>
    ) : state === "old" ? (
      <ArtifactPill>
        <ArtifactPillButton
          plain
          label={`v${shown}`}
          accessibilityLabel={gt`Version ${{ version: shown }}, show all versions`}
          onPress={openVersions}
        />
        <ArtifactPillDot />
        <ArtifactPillButton
          label={gt`Back to latest`}
          onPress={() => showVersion(artifact, null)}
        />
      </ArtifactPill>
    ) : state === "updating" ? (
      <ArtifactPill>
        <ArtifactPillText muted>{gt`Updating…`}</ArtifactPillText>
      </ArtifactPill>
    ) : null;

  const controls = (
    <View
      pointerEvents="box-none"
      className="absolute items-end"
      style={{ left: EDGE, right: EDGE, bottom: bottom + GAP, gap: GAP }}
    >
      <View pointerEvents="box-none" className="flex-row items-center" style={{ gap: GAP }}>
        {pill}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={gt`Artifact menu`}
          accessibilityState={{ expanded: menuOpen }}
          onPress={() => setMenuOpen((open) => !open)}
          hitSlop={4}
          className="active:opacity-60"
        >
          <ArtifactCapsule style={MENU_BUTTON}>
            <View className="flex-1 items-center justify-center">
              <UpIcon name="more-horizontal" size={20} tintColorClassName="accent-icon" />
            </View>
          </ArtifactCapsule>
        </Pressable>
      </View>
      {annotating && pick && chatKey !== null ? (
        <View className="w-full">
          <ArtifactNoteField
            key={`${pick.selector}:${pick.rect.y}`}
            element={pick.label}
            onAttach={attach}
          />
        </View>
      ) : null}
    </View>
  );

  const failedVersion = loaded?.failed && loaded.value === undefined;
  return (
    <View className="flex-1 bg-screen">
      {failedVersion ? (
        <ArtifactNotice
          title={gt`v${{ version: shown }} didn't load`}
          onRetry={() => artifactStore.pages.retry(key)}
        />
      ) : page === undefined ? (
        <View className="flex-1 items-center justify-center">
          <AppActivityIndicator
            colorClassName="accent-icon"
            accessibilityLabel={gt`Loading artifact`}
          />
        </View>
      ) : showsData ? (
        <ArtifactDocument
          key={`data:${page.version.version}`}
          markdown={artifactDataMarkdown(data)}
          assets={page.assets}
          insets={insets}
          onLinkPress={followLink}
        />
      ) : artifact.kind === "markdown" ? (
        <ArtifactDocument
          key={page.version.version}
          markdown={artifactMarkdown(page)}
          assets={page.assets}
          insets={insets}
          onLinkPress={followLink}
        />
      ) : stopped === page.version.version ? (
        <ArtifactNotice title={gt`This artifact didn't load`} onRetry={() => setStopped(null)} />
      ) : (
        <ArtifactPageView
          // A running page keeps its own state, so only another version makes another page.
          key={page.version.version}
          title={`${artifact.title} v${page.version.version}`}
          page={page}
          insets={insets}
          annotating={annotating}
          onMessage={onMessage}
          onFailed={() => setStopped(page.version.version)}
        />
      )}
      {menuOpen ? (
        <ArtifactMenu
          artifact={artifact}
          shown={shown}
          change={page?.version.version === shown ? page.version : artifact.lastChange}
          view={data === null ? null : view}
          top={top + GAP}
          bottom={corner + GAP}
          dimBottom={panel ? bottom : 0}
          onClose={() => setMenuOpen(false)}
          onVersions={openVersions}
          onRestore={() => actions.restore(shown)}
          onView={(next) => {
            reset();
            setView(next);
          }}
          onAnnotate={
            artifact.kind === "html" && chatKey !== null
              ? () => {
                  reset();
                  setAnnotating(true);
                }
              : null
          }
          onCopyLink={() =>
            copyTextWithHaptic(
              artifactMarkdownLink({ id, version: old ? shown : null }, artifact.title),
            )
          }
          onOpenChat={
            sourceThreadId === null || chatKey === `${environmentId}:${sourceThreadId}`
              ? null
              : () =>
                  navigation.dispatch(
                    StackActions.push("Thread", {
                      environmentId: String(environmentId),
                      threadId: String(sourceThreadId),
                    }),
                  )
          }
          onArchive={actions.toggleArchived}
        />
      ) : null}
      {panel ? (
        // The panel itself ends above the keyboard.
        controls
      ) : (
        <KeyboardStickyView
          pointerEvents="box-none"
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          offset={{ closed: 0, opened: bottom }}
        >
          {controls}
        </KeyboardStickyView>
      )}
    </View>
  );
}

/** In place of an artifact that can't be shown. */
export function ArtifactNotice(props: {
  readonly title: string;
  readonly detail?: string;
  readonly onRetry?: () => void;
}) {
  const gt = useGT();
  return (
    <View className="flex-1 justify-center">
      <EmptyState
        variant="plain"
        title={props.title}
        detail={props.detail ?? ""}
        actionLabel={props.onRetry ? gt`Retry` : undefined}
        onAction={props.onRetry}
      />
    </View>
  );
}
