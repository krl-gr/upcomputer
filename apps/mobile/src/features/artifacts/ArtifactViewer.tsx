import { StackActions, useNavigation } from "@react-navigation/native";
import { parseScopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedArtifact } from "@t3tools/tasks-client/artifacts/artifactLists";
import {
  artifactDataMarkdown,
  type ArtifactPageMessage,
  type ArtifactPick,
} from "@t3tools/tasks-client/artifacts/pageMessages";
import { withGuestInput } from "@t3tools/tasks-client/artifacts/guestLinks";
import { artifactMarkdownLink } from "@t3tools/tasks-contracts/v1";
import { useGT } from "gt-react-native";
import { use, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import * as Dialog from "../../components/ui/Dialog";
import { useBarOverlap, useContentBottomInset } from "../../components/ui/useBarInset";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { useHardwareBack } from "../../lib/backHandler";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { tryOpenExternalUrl } from "../../lib/openExternalUrl";
import { useEnvironmentServerConfig } from "../../state/entities";
import { insertComposerDraftContext } from "../../state/use-composer-drafts";
import { BotChatPanelContext } from "../bots/chat/botChatPanelContext";
import { useOpenTaskLink } from "../tasks/openTask";
import { useTasksAccess } from "../tasks/tasksRpc";
import { showLinkedArtifactNotice } from "../threads/linkedArtifactNotice";
import { useArtifactActions } from "./artifactActions";
import {
  artifactStore,
  showVersion,
  useArtifactPage,
  useLastValue,
  useShownVersion,
} from "./artifactData";
import { ArtifactDocument } from "./ArtifactDocument";
import {
  useArtifactGuestStatus,
  useCanShareArtifacts,
  useGuestLabel,
  useGuestReview,
  useStopSharing,
} from "./artifactGuest";
import { artifactMarkdown } from "./ArtifactMarkdown";
import { ArtifactMenu, type ArtifactViewMode } from "./ArtifactMenu";
import { artifactNote } from "./artifactNote";
import { ArtifactNoteField } from "./ArtifactNoteField";
import { ArtifactNotice } from "./ArtifactNotice";
import { ArtifactPageView } from "./ArtifactPageView";
import { ArtifactStatusBar } from "./ArtifactStatusBar";
import {
  ARTIFACT_CONTROL_HEIGHT,
  ArtifactCapsule,
  ArtifactPill,
  ArtifactPillButton,
  ArtifactPillDot,
  ArtifactPillText,
} from "./ArtifactPill";
import { useOpenArtifactLink } from "./openArtifact";
import { useReturnToComposer } from "./returnToComposer";
import { artifactViewerState } from "./viewerState";

/** Between the viewer's controls, and from them to the edges of a bot chat's card or the screen's bottom. */
const GAP = 8;
/** From the controls to the screen's sides, where the artifact has a page of its own. */
const SCREEN_EDGE = 16;

const MENU_BUTTON = {
  width: ARTIFACT_CONTROL_HEIGHT,
  height: ARTIFACT_CONTROL_HEIGHT,
  borderRadius: ARTIFACT_CONTROL_HEIGHT / 2,
} as const;

/** The room between the panel's row of tabs and the round button over it. */
const OVER_TABS = Platform.OS === "android" ? 16 : 14;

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
  const asked = useShownVersion(artifact);
  const shown = asked ?? currentVersion;
  const old = shown !== currentVersion;
  const key = { environmentId, id, version: shown };
  const loaded = useArtifactPage(key);
  const page = useLastValue(loaded?.value);
  const actions = useArtifactActions(artifact);
  const canEdit = useTasksAccess(environmentId)?.canMutateTasks === true;
  const canShare = useCanShareArtifacts(environmentId);
  const guest = useArtifactGuestStatus(artifact);
  const guestLabel = useGuestLabel(guest);
  const review = useGuestReview(artifact);
  const stopSharing = useStopSharing(artifact);
  // The guest's input goes with the latest version alone.
  const guestInput = old || page?.version.version !== shown ? null : review.input;
  const openArtifactLink = useOpenArtifactLink(environmentId, chatKey);
  const openTaskLink = useOpenTaskLink();
  const returnToComposer = useReturnToComposer();
  // An older server reads only plain links.
  const linksNameComputers =
    useEnvironmentServerConfig(environmentId)?.environment.capabilities.linkedArtifacts === true;
  const [menuOpen, setMenuOpen] = useState(false);
  const [view, setView] = useState<ArtifactViewMode>("preview");
  const [annotating, setAnnotating] = useState(false);
  // With the version it was picked in: an update may put another one on screen before Attach.
  const [picked, setPicked] = useState<{
    readonly pick: ArtifactPick;
    readonly version: number;
  } | null>(null);
  const [stopped, setStopped] = useState<number | null>(null);
  const [topDark, setTopDark] = useState<boolean | null>(null);
  const data = page?.version.data ?? null;
  const showsData = view === "data" && data !== null;

  const panel = use(BotChatPanelContext);
  const top = useBarOverlap();
  const safeArea = useSafeAreaInsets();
  const bottom = Math.max(useContentBottomInset(), safeArea.bottom);
  // In split view the page fills the panel, and its button floats over the tabs, clear of them.
  const lift = panel?.beside ? OVER_TABS : GAP;
  const corner = bottom + lift + ARTIFACT_CONTROL_HEIGHT;
  // As far from both sides of the card's corner, so the round button follows its curve.
  const edge = panel && !panel.beside ? GAP : SCREEN_EDGE;
  const insets = { top, bottom, corner: corner + GAP };

  const stopAnnotating = () => {
    setAnnotating(false);
    setPicked(null);
  };
  /** Back to the plain page: the way out of every state but an old version. */
  const reset = () => {
    stopAnnotating();
    setView("preview");
    review.close();
  };
  // Another version was asked for, here or by a link in the chat. An update alone keeps the note.
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    setLastAsked(asked);
    stopAnnotating();
    review.close();
  }
  const modal = menuOpen || annotating || showsData || guestInput !== null;
  // Back first leaves what is open over the page; a panel's hidden tab has no say.
  useHardwareBack(modal && (panel?.shown ?? true), () => {
    if (menuOpen) setMenuOpen(false);
    else reset();
    return true;
  });
  const followLink = (href: string) => {
    if (openArtifactLink(href) || openTaskLink(href) || !/^(https?:\/\/|mailto:)/i.test(href))
      return;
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
        // What a guest did is only looked at: the page that runs then is not the owner's.
        if (page && !guestInput)
          artifactStore.saveState(
            { environmentId, id, version: page.version.version },
            message.patch,
            !old,
          );
        return;
      case "pick":
        if (annotating && page) setPicked({ pick: message.pick, version: page.version.version });
        return;
      case "escape":
        return reset();
      case "top":
        return setTopDark(message.dark);
      case "link":
        return followLink(message.href);
    }
  };
  const attach = (comment: string) => {
    if (!picked || chatKey === null) return;
    const chatEnvironmentId = parseScopedThreadKey(chatKey)?.environmentId ?? environmentId;
    const note = artifactNote({
      artifact,
      chatEnvironmentId,
      version: picked.version,
      pick: picked.pick,
      comment,
      noteId: `artifact-${Date.now()}`,
    });
    if (!insertComposerDraftContext(chatKey, note)) {
      Dialog.alert(
        gt`Too many context items`,
        gt`Remove some context from the draft and try again.`,
      );
      return;
    }
    void showLinkedArtifactNotice(chatEnvironmentId, environmentId);
    reset();
    // A panel has the chat's composer under it; a page of its own gives way to the chat.
    if (panel === null) returnToComposer(chatKey);
  };

  const openVersions = () => {
    // Restoring from the list makes a new latest version, which looks like any other update here.
    stopAnnotating();
    navigation.dispatch(
      StackActions.push("ArtifactVersions", {
        environmentId: String(environmentId),
        artifactId: String(id),
      }),
    );
  };

  const state = artifactViewerState({
    annotating,
    showsData,
    shown,
    current: currentVersion,
    onScreen: page?.version.version,
    failed: loaded?.failed === true,
    reviewing: guestInput !== null,
    guest: guest?.kind,
  });
  const guestName = guest?.guestName ?? gt`Guest`;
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
    ) : state === "guest-review" ? (
      <ArtifactPill>
        <ArtifactPillText accessibilityLabel={gt`What ${{ guestName }} did`}>
          {guestName}
        </ArtifactPillText>
        <ArtifactPillDot />
        {canEdit ? (
          <>
            <ArtifactPillButton
              label={gt({ context: "button that keeps what a guest changed" })`Keep`}
              disabled={review.busy}
              onPress={() => review.decide("keep")}
            />
            <ArtifactPillDot />
            <ArtifactPillButton
              plain
              label={gt`Discard`}
              disabled={review.busy}
              onPress={() => review.decide("discard")}
            />
            <ArtifactPillDot />
          </>
        ) : null}
        {/* Last, where View was: a second tap there must decide nothing. */}
        <ArtifactPillButton
          plain
          label={gt({ context: "button that goes back to the owner's own page" })`Back`}
          onPress={reset}
        />
      </ArtifactPill>
    ) : state === "guest-changed" ? (
      <ArtifactPill>
        <ArtifactPillText>{guestLabel}</ArtifactPillText>
        <ArtifactPillDot />
        <ArtifactPillButton
          label={gt({ context: "button that shows what a guest changed" })`View`}
          disabled={review.busy}
          onPress={() => {
            setMenuOpen(false);
            reset();
            review.open();
          }}
        />
      </ArtifactPill>
    ) : state === "guest-open" ? (
      <ArtifactPill>
        <ArtifactPillText>{guestLabel}</ArtifactPillText>
        {canEdit ? (
          <>
            <ArtifactPillDot />
            <ArtifactPillButton
              label={gt`Stop sharing`}
              onPress={() => {
                setMenuOpen(false);
                stopSharing();
              }}
            />
          </>
        ) : null}
      </ArtifactPill>
    ) : null;

  const controls = (
    <View
      pointerEvents="box-none"
      className="absolute items-end"
      style={{ left: edge, right: edge, bottom: bottom + lift, gap: GAP }}
    >
      <View
        pointerEvents="box-none"
        className="max-w-full flex-row items-center"
        style={{ gap: GAP }}
      >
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
      {annotating && picked && chatKey !== null ? (
        <View className="w-full">
          <ArtifactNoteField
            key={`${picked.pick.selector}:${picked.pick.rect.y}`}
            element={picked.pick.label}
            onAttach={attach}
          />
        </View>
      ) : null}
    </View>
  );

  const failedVersion = loaded?.failed && loaded.value === undefined;
  const showsPage =
    !failedVersion &&
    page !== undefined &&
    !showsData &&
    artifact.kind !== "markdown" &&
    stopped !== page.version.version;
  return (
    <View className="flex-1 bg-screen">
      {panel === null ? <ArtifactStatusBar dark={showsPage ? topDark : null} /> : null}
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
          // One whose state turned out old starts again too.
          // The guest's page is another one: it starts from what they did.
          key={
            guestInput
              ? `guest:${guestInput.linkId}:${guestInput.revision}`
              : `${page.version.version}:${page.rebuild ?? 0}`
          }
          title={`${artifact.title} v${page.version.version}`}
          page={guestInput ? withGuestInput(page, guestInput) : page}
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
          edge={edge}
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
              artifactMarkdownLink(
                {
                  id,
                  version: old ? shown : null,
                  ...(linksNameComputers ? { environmentId } : {}),
                },
                artifact.title,
              ),
            )
          }
          guest={guest}
          onShare={
            canShare && artifact.archivedAt === null
              ? () =>
                  navigation.dispatch(
                    StackActions.push("ArtifactShare", {
                      environmentId: String(environmentId),
                      artifactId: String(id),
                    }),
                  )
              : null
          }
          onStopSharing={canEdit && guest?.open ? stopSharing : null}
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
