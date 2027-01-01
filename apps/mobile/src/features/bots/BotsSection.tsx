import { useAtomValue } from "@effect/atom-react";
import { useNavigation } from "@react-navigation/native";
import { formatCompactRelativeTime } from "@t3tools/client-runtime/relative-time";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedProjectRef } from "@t3tools/contracts/environment";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import { keepsBotOrder, moveKey } from "@t3tools/tasks-client/bots/botOrder";
import { botPreviewText } from "@t3tools/tasks-client/bots/botPreview";
import type { BotStatusKind } from "@t3tools/tasks-client/bots/botStatus";
import type { Bot } from "@t3tools/tasks-contracts/v1";
import { useGT, useMessages } from "gt-react-native";
import { use } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { UpIcon } from "../../components/up-icons/UpIcon";
import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { Menu } from "../../components/ui/Menu";
import { useControlTheme } from "../../components/ui/useControlTheme";
import { RelativeTime } from "../../components/RelativeTime";
import { cn } from "../../lib/cn";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { NativePrimaryColumnContext } from "../../native/v5-workspace-context";
import { useThreadShells } from "../../state/entities";
import { botMessagePreviewsAtom, botStatusWordsAtom } from "../../state/preferences";
import { useEnvironmentsWithScope } from "../../state/session";
import { useWorkspaceState } from "../../state/workspace";
import { SidebarGroupHeader } from "../home/sidebar/SidebarGroupHeader";
import { toggleSidebarGroup, useSidebarGroupsOpen } from "../home/sidebar/sidebarGroupsOpen";
import { ThreadSwipeable } from "../home/thread-swipe-actions";
import { useSelectedRowColor, useSidebarSurface } from "../home/sidebar/sidebarSurface";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { ThreadRunCountNumbers, useThreadRunCounts } from "../tasks/ThreadRunCounts";
import { BotRows, type BotRowDrag } from "./BotRows";
import { BotCharacter } from "./character/BotCharacter";
import { botLists, useBotSections } from "./botsData";
import { BOT_CHARACTER_STATES, BOT_STATUS_DETAILS, BOT_STATUS_TONES } from "./botPresentation";
import { botStatusOf, newBotEnvironmentId, shownBots, type ShownBot } from "./botState";

const errorMessage = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * The desktop sidebar's Bots group in the Chats list: its header with New bot, and the bots of
 * the computers Chats shows, one line each (the character showing its state, the name, the
 * status, the run counts), or two with message previews on, each opening its chat. Hold a bot and move it to
 * change the order its computer keeps.
 */
export function BotsSection(props: {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  readonly projectRefs: ReadonlyArray<ScopedProjectRef> | null;
  readonly query: string;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const open = useSidebarGroupsOpen().bots;
  const sections = useBotSections(props.environmentIds);
  const bots = shownBots(sections, { projectRefs: props.projectRefs, query: props.query });
  const { environments } = useWorkspaceState();
  const writable = useEnvironmentsWithScope(environments, AuthOrchestrationOperateScope);
  const label = (environmentId: EnvironmentId) =>
    environments.find((environment) => environment.environmentId === environmentId)
      ?.environmentLabel ?? null;
  const loading = bots.length === 0 && sections.some((section) => section.state === "loading");
  const failed = sections.filter((section) => section.state === "failed");
  const shells = useThreadShells();
  const shellByKey = new Map(
    shells.map((shell) => [scopedThreadKey(shell.environmentId, shell.id), shell]),
  );
  const selectedThreadKey = use(NativePrimaryColumnContext)?.selectedThreadKey ?? null;
  const twoLine = useAtomValue(botMessagePreviewsAtom) === true;
  const searching = props.query.trim() !== "";
  if (sections.length === 0 || (searching && bots.length === 0)) return null;
  const several = sections.length > 1;
  // A computer that is away, too old to keep an order, or read-only here keeps its bots in place.
  const canMove = ({ environmentId }: ShownBot) =>
    !searching &&
    writable.has(environmentId) &&
    environments.some(
      (environment) =>
        environment.environmentId === environmentId && environment.connectionState === "connected",
    ) &&
    sections.some(
      (section) =>
        section.environmentId === environmentId &&
        section.state === "ready" &&
        section.saved === undefined &&
        keepsBotOrder(section.bots),
    );
  const move = ({ environmentId, bot }: ShownBot, over: ShownBot) => {
    const section = sections.find((item) => item.environmentId === environmentId);
    if (section?.state !== "ready") return;
    const agentIds = section.bots.map((item) => item.agent.id);
    botLists
      .reorder(environmentId, moveKey(agentIds, bot.agent.id, over.bot.agent.id))
      .catch((cause: unknown) =>
        Dialog.alert(gt`Couldn't save the order of bots`, errorMessage(cause)),
      );
  };
  const shellOf = (environmentId: EnvironmentId) => (threadId: ThreadId) =>
    shellByKey.get(scopedThreadKey(environmentId, threadId)) ?? null;

  return (
    <View>
      <SidebarGroupHeader
        title={gt({ context: "list section with the computer's bots" })`Bots`}
        open={open}
        onToggle={() => toggleSidebarGroup("bots")}
        action={{
          icon: "plus",
          label: gt`New bot`,
          track: "bots.create",
          // A new bot goes to the first connected computer shown, as the desktop's goes to its own.
          onPress: () =>
            navigation.navigate("BotSettings", {
              environmentId: String(newBotEnvironmentId(sections, environments)!),
            }),
        }}
      />
      {open ? (
        <>
          <BotRows
            bots={bots}
            canMove={canMove}
            onMove={move}
            renderRow={({ environmentId, bot }, drag) => (
              <BotRow
                environmentId={environmentId}
                bot={bot}
                computer={several ? label(environmentId) : null}
                shell={shellOf(environmentId)}
                selected={selectedThreadKey === scopedThreadKey(environmentId, bot.threadId)}
                twoLine={twoLine}
                drag={drag}
              />
            )}
            renderLifted={({ environmentId, bot }) => (
              <View
                className={cn(rowHeightClassName(twoLine), "flex-row items-center gap-3 px-5 py-2")}
              >
                <BotRowContent
                  environmentId={environmentId}
                  bot={bot}
                  status={botStatusOf(bot, shellOf(environmentId))}
                  at={lastMessageAt(bot, shellOf(environmentId))}
                  twoLine={twoLine}
                />
              </View>
            )}
          />
          {loading ? (
            <View className="flex-row items-center gap-2 px-5 py-2">
              <AppActivityIndicator size="small" colorClassName="accent-icon-muted" />
              <Text className="text-sm text-foreground-muted">{gt`Loading bots…`}</Text>
            </View>
          ) : null}
          {!loading && bots.length === 0 && failed.length === 0 ? (
            <Text className="px-5 py-2 text-sm text-foreground-muted">
              {props.projectRefs ? gt`No bots in this project` : gt`No bots yet`}
            </Text>
          ) : null}
          {failed.map((section) => (
            <Pressable
              key={section.environmentId}
              accessibilityRole="button"
              accessibilityHint={gt`Loads the bots again`}
              onPress={botLists.refreshShown}
              className="gap-0.5 px-5 py-2 active:opacity-60"
            >
              <Text className="text-sm text-foreground">
                {gt`Bots didn't load on ${{ computer: label(section.environmentId) ?? gt`this computer` }}`}
              </Text>
              <Text className="text-xs text-foreground-muted">{gt`Tap to try again.`}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** A dragged row's lifted copy has the same height as the row, or it would jump. */
const rowHeightClassName = (twoLine: boolean) => (twoLine ? "min-h-[64px]" : "min-h-[48px]");

/** When the bot's chat last had a message; an older server only tells when the person wrote. */
const lastMessageAt = (bot: Bot, shell: (threadId: ThreadId) => EnvironmentThreadShell | null) =>
  bot.lastMessage?.at ?? shell(bot.threadId)?.latestUserMessageAt ?? null;

/** The last message in one line; null where the bot's computer does not send it. */
function useLastMessageText({ lastMessage }: Bot) {
  const gt = useGT();
  if (lastMessage === undefined) return null;
  if (lastMessage === null) return gt`No messages yet`;
  const message =
    botPreviewText(lastMessage.text) ||
    gt({ context: "a message that is only files or images" })`Attachment`;
  return lastMessage.role === "user"
    ? gt({ context: "the last message of a chat, written by the reader" })`You: ${{ message }}`
    : message;
}

function BotRow(props: {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
  /** Read out to screen readers only: the row itself shows no computer name. */
  readonly computer: string | null;
  readonly shell: (threadId: ThreadId) => EnvironmentThreadShell | null;
  readonly selected: boolean;
  readonly twoLine: boolean;
  readonly drag: BotRowDrag;
}) {
  const gt = useGT();
  const messages = useMessages();
  const navigation = useNavigation();
  const selectDetail = useSelectWorkspaceDetail();
  const { width } = useWindowDimensions();
  const { colors } = useControlTheme();
  const sidebar = useSidebarSurface();
  const selectedColor = useSelectedRowColor();
  const { bot, drag, twoLine } = props;
  const lastMessage = useLastMessageText(bot);
  const at = lastMessageAt(bot, props.shell);
  const status = botStatusOf(bot, props.shell);
  const runCounts = useThreadRunCounts(props.environmentId, bot.threadId);
  const tone = status === null ? null : BOT_STATUS_TONES[status.kind];
  const statusText =
    tone === null
      ? gt({ context: "bot status, nothing running" })`Idle`
      : status?.detail
        ? messages(BOT_STATUS_DETAILS[status.detail])
        : messages(tone.label);
  const openChat = () =>
    selectDetail({
      name: "Thread",
      params: { environmentId: String(props.environmentId), threadId: String(bot.threadId) },
    });
  const openTasks = () =>
    navigation.navigate("BotTasks", {
      environmentId: String(props.environmentId),
      threadId: String(bot.threadId),
      name: bot.agent.name,
    });
  const openSettings = () =>
    navigation.navigate("BotSettings", {
      environmentId: String(props.environmentId),
      agentId: String(bot.agent.id),
    });

  return (
    <View onTouchStart={drag.onTouchStart}>
      <ThreadSwipeable
        dormant={false}
        threadKey={`bot:${props.environmentId}:${bot.agent.id}`}
        backgroundColor={colors[sidebar ? "--color-drawer" : "--color-screen"]}
        compactActions
        fullSwipeAction="primary"
        fullSwipeWidth={width - 32}
        onDelete={() => undefined}
        primaryAction={{
          accessibilityLabel: gt`Tasks for ${{ name: bot.agent.name }}`,
          icon: "up.circle-check",
          label: gt`Tasks`,
          onPress: openTasks,
        }}
        secondaryAction={{
          accessibilityLabel: gt`Settings for ${{ name: bot.agent.name }}`,
          icon: "up.settings",
          label: gt`Settings`,
          onPress: openSettings,
        }}
        threadTitle={bot.agent.name}
      >
        {(close) => (
          <Menu
            shouldOpenOnLongPress
            dismissed={drag.lifted}
            title={bot.agent.name}
            actions={[
              { id: "tasks", title: gt`Tasks`, image: "checkmark.circle" },
              { id: "settings", title: gt`Settings`, image: "gearshape" },
            ]}
            onPressAction={({ nativeEvent }) => {
              if (nativeEvent.event === "tasks") openTasks();
              if (nativeEvent.event === "settings") openSettings();
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: props.selected }}
              accessibilityLabel={[
                bot.agent.name,
                statusText,
                twoLine ? lastMessage : null,
                twoLine && at !== null ? formatCompactRelativeTime(at, messages) : null,
                props.computer,
                runCounts.length > 0
                  ? gt`Runs: ${{ counts: runCounts.map((count) => `${count.label} ${count.count}`).join(", ") }}`
                  : null,
              ]
                .filter(Boolean)
                .join(", ")}
              accessibilityHint={gt`Opens the bot's chat`}
              accessibilityActions={[
                ...(drag.moveUp ? [{ name: "moveUp", label: gt`Move up` }] : []),
                ...(drag.moveDown ? [{ name: "moveDown", label: gt`Move down` }] : []),
              ]}
              onAccessibilityAction={({ nativeEvent }) => {
                if (nativeEvent.actionName === "moveUp") drag.moveUp?.();
                if (nativeEvent.actionName === "moveDown") drag.moveDown?.();
              }}
              onPress={() => {
                close();
                openChat();
              }}
              className={cn(
                rowHeightClassName(twoLine),
                "flex-row items-center gap-3 py-2",
                sidebar
                  ? cn(
                      "mx-2 rounded-xl px-3",
                      !props.selected && "bg-drawer active:bg-thread-hover",
                    )
                  : cn(
                      "px-5",
                      props.selected
                        ? !selectedColor && "bg-thread-selected"
                        : "bg-screen active:bg-row-hover",
                    ),
              )}
              style={
                props.selected && selectedColor ? { backgroundColor: selectedColor } : undefined
              }
            >
              <BotRowContent
                environmentId={props.environmentId}
                bot={bot}
                status={status}
                at={at}
                twoLine={twoLine}
              />
            </Pressable>
          </Menu>
        )}
      </ThreadSwipeable>
    </View>
  );
}

/** The status as an icon and its name; the row's accessibility label reads it out. */
function BotStatusLabel({ kind }: { readonly kind: BotStatusKind }) {
  const messages = useMessages();
  const tone = BOT_STATUS_TONES[kind];
  return (
    <View className="shrink-0 flex-row items-center gap-1">
      <UpIcon name={tone.icon} size={14} tintColorClassName={tone.tint} />
      <Text className={cn("text-sm", tone.text)} numberOfLines={1}>
        {messages(tone.label)}
      </Text>
    </View>
  );
}

function BotRowContent(props: {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
  readonly status: ReturnType<typeof botStatusOf>;
  readonly at: string | null;
  readonly twoLine: boolean;
}) {
  const { bot, status, at } = props;
  const lastMessage = useLastMessageText(bot);
  const runCounts = useThreadRunCounts(props.environmentId, bot.threadId);
  const state = status === null ? "idle" : BOT_CHARACTER_STATES[status.kind];
  const namedStatus = useAtomValue(botStatusWordsAtom) === true ? status : null;
  if (props.twoLine)
    return (
      <>
        <View className="size-[44px] items-center justify-center">
          <BotCharacter id={bot.agent.id} appearance={bot.appearance} size={50} state={state} />
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-2">
            <Text
              className="min-w-0 flex-1 text-base font-t3-medium text-foreground"
              numberOfLines={1}
            >
              {bot.agent.name}
            </Text>
            {namedStatus !== null ? (
              <BotStatusLabel kind={namedStatus.kind} />
            ) : at === null ? null : (
              <Text className="shrink-0 text-sm tabular-nums text-foreground-tertiary">
                <RelativeTime timestamp={at} />
              </Text>
            )}
          </View>
          {lastMessage === null && runCounts.length === 0 ? null : (
            <View className="flex-row items-center gap-2">
              <Text className="min-w-0 flex-1 text-sm text-foreground-muted" numberOfLines={1}>
                {lastMessage}
              </Text>
              {runCounts.length > 0 ? (
                <ThreadRunCountNumbers counts={runCounts} textClassName="text-sm" />
              ) : null}
            </View>
          )}
        </View>
      </>
    );
  return (
    <>
      <View className="w-[22px] items-center justify-center">
        <BotCharacter id={bot.agent.id} appearance={bot.appearance} size={24} state={state} />
      </View>
      <Text className="min-w-0 flex-1 text-base text-foreground" numberOfLines={1}>
        {bot.agent.name}
      </Text>
      {namedStatus === null ? null : <BotStatusLabel kind={namedStatus.kind} />}
      {runCounts.length > 0 ? <ThreadRunCountNumbers counts={runCounts} /> : null}
    </>
  );
}
