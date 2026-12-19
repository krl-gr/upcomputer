import { useEffect, useState, type ReactNode } from "react";
import { ArchiveIcon, ArchiveX, BotIcon, Trash2Icon } from "lucide-react";
import { n as gtN, part, plural, useGT } from "gt-react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { BOTS_RPC_METHODS, type Bot } from "@t3tools/tasks-contracts/v1";
import { statusGroupKey } from "@t3tools/tasks-client/taskStatusGroups";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../../../../apps/web/src/components/ui/alert-dialog.tsx";
import { Button } from "../../../../apps/web/src/components/ui/button.tsx";
import { toastManager } from "../../../../apps/web/src/components/ui/toast.tsx";
import { errorToastDescription } from "../../../../apps/web/src/components/errors/ErrorDetails.tsx";
import { RelativeTime } from "../../../../apps/web/src/components/RelativeTime.tsx";
import { SharedTooltipTrigger } from "../../../../apps/web/src/components/ui/shared-tooltip.tsx";
import {
  SettingsRow,
  SettingsSection,
} from "../../../../apps/web/src/components/settings/settingsLayout.tsx";
import { useSearchableSetting } from "../../../../apps/web/src/components/settings/settingsSearch.ts";
import {
  PageEmptyState,
  PageEmptyTile,
  PageEmptyTiles,
} from "../../../../apps/web/src/components/PageEmptyState.tsx";
import { useExperimentalFeatureRpcPermission } from "../../../../apps/web/src/extensionApi.ts";
import { useThreadComposerNotice } from "../../../../apps/web/src/threadComposerNotices/threadComposerNotices.ts";
import { useComputerName } from "../../../../apps/web/src/sidebarComputers/useSidebarComputers.ts";
import { readTasksWebAccess, readTasksWebClient } from "../environmentApi.ts";
import { setAgentArchived } from "../ui/agentUpsert.ts";
import { BotAvatar, botsChanged, useBotSectionLists } from "./botData.tsx";

/*
 * Archiving a bot: it leaves the Bots section, the bot pickers and the composer's `@`, and
 * starts no new work, while its chat, memory and history stay. Archived bots are listed in
 * Settings, Archive, next to archived threads.
 */

export const isBotArchived = (bot: Pick<Bot, "agent">) => bot.agent.archivedAt !== null;

/** The bots a list offers: every bot that is not archived. */
export const activeBots = <B extends Pick<Bot, "agent">>(bots: ReadonlyArray<B>) =>
  bots.filter((bot) => !isBotArchived(bot));

const CLOSED_STATUSES = new Set(["done", "cancelled"]);

/** How many of the bot's own tasks are still open: they wait while it is archived. */
export async function openBotTaskCount(environmentId: EnvironmentId, bot: Pick<Bot, "agent">) {
  if (!readTasksWebAccess(environmentId).canReadTasks) return 0;
  const { counts } = await readTasksWebClient(environmentId).tasks.statusCounts({
    tags: [`bot:${bot.agent.id}`],
  });
  return counts.reduce(
    (sum, { status, count }) => (CLOSED_STATUSES.has(statusGroupKey(status)) ? sum : sum + count),
    0,
  );
}

async function setBotArchived(environmentId: EnvironmentId, bot: Bot, archived: boolean) {
  await setAgentArchived(readTasksWebClient(environmentId), bot.agent, archived);
  botsChanged();
}

interface ArchiveRequest {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
  readonly openTasks: number;
}

/**
 * Archive and unarchive for the views that offer them. Archiving a bot with open tasks asks
 * first (`dialog`, rendered once by the caller); without any it archives at once and the toast
 * offers Undo.
 */
export function useBotArchive() {
  const gt = useGT();
  const [request, setRequest] = useState<ArchiveRequest | null>(null);
  const fail = (title: string, error: unknown) =>
    toastManager.add({ type: "error", title, description: errorToastDescription(error) });
  const unarchive = (environmentId: EnvironmentId, bot: Bot) => {
    void setBotArchived(environmentId, bot, false).then(
      () =>
        toastManager.add({
          type: "success",
          title: gt`${{ name: bot.agent.name }} is back in Bots`,
        }),
      (error: unknown) => fail(gt`Couldn't unarchive the bot`, error),
    );
  };
  const archiveNow = (environmentId: EnvironmentId, bot: Bot) => {
    void setBotArchived(environmentId, bot, true).then(
      () =>
        toastManager.add({
          type: "success",
          title: gt`${{ name: bot.agent.name }} archived`,
          description: gt`Find it in Settings, Archive.`,
          actionProps: { children: gt`Undo`, onClick: () => unarchive(environmentId, bot) },
        }),
      (error: unknown) => fail(gt`Couldn't archive the bot`, error),
    );
  };
  const archive = (environmentId: EnvironmentId, bot: Bot) => {
    void openBotTaskCount(environmentId, bot)
      // A count that fails must not block archiving: the tasks wait either way.
      .catch(() => 0)
      .then((openTasks) => {
        if (openTasks === 0) archiveNow(environmentId, bot);
        else setRequest({ environmentId, bot, openTasks });
      });
  };
  const dialog = (
    <ArchiveBotDialog
      name={request?.bot.agent.name ?? ""}
      openTasks={request?.openTasks ?? null}
      onCancel={() => setRequest(null)}
      onArchive={() => {
        if (request) archiveNow(request.environmentId, request.bot);
        setRequest(null);
      }}
    />
  );
  return { archive, unarchive, dialog };
}

/** Asks before archiving a bot that has open tasks; `openTasks` null keeps it closed. */
export function ArchiveBotDialog({
  name,
  openTasks,
  onCancel,
  onArchive,
}: {
  readonly name: string;
  readonly openTasks: number | null;
  readonly onCancel: () => void;
  readonly onArchive: () => void;
}) {
  const gt = useGT();
  return (
    <AlertDialog
      open={openTasks !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{gt`Archive ${{ name }}?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {gt`${{ name }} has ${plural({ count: openTasks ?? 0 }, { one: part`${gtN} open task. It`, other: part`${gtN} open tasks. They` })} will wait until you unarchive the bot.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          <Button onClick={onArchive}>{gt({ context: "button that archives a bot" })`Archive`}</Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

/** Asks before deleting an archived bot, in the words the bot's settings use. */
function DeleteBotDialog({
  name,
  memories,
  onCancel,
  onDelete,
}: {
  readonly name: string;
  readonly memories: number | null;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
}) {
  const gt = useGT();
  return (
    <AlertDialog
      open={memories !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{gt`Delete bot and its memory?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {gt`${{ name }} is a bot. Deleting it also deletes its ${plural({ count: memories ?? 0 }, { one: part`${gtN} memory`, other: part`${gtN} memories` })}, and its chat becomes a normal chat.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{gt`Cancel`}</AlertDialogClose>
          <Button variant="destructive" onClick={onDelete}>
            {gt`Delete`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

/** One archived bot in Settings, Archive: its face and name, and the two actions a thread row has. */
export function ArchivedBotRow({
  environmentId,
  bot,
  openTasks,
  showComputer,
  disabled,
  onUnarchive,
  onDelete,
}: {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
  /** Null until counted. */
  readonly openTasks: number | null;
  readonly showComputer: boolean;
  readonly disabled: boolean;
  readonly onUnarchive: () => void;
  readonly onDelete: () => void;
}) {
  const gt = useGT();
  const computer = useComputerName(environmentId);
  const name = bot.agent.name;
  const details: Array<ReactNode> = [];
  if (showComputer && computer) details.push(computer);
  if (bot.agent.archivedAt !== null) {
    details.push(
      <span key="archived">
        {gt`Archived`} <RelativeTime timestamp={bot.agent.archivedAt} />
      </span>,
    );
  }
  if (openTasks !== null && openTasks > 0) {
    details.push(
      gt`${plural({ count: openTasks }, { one: part`${gtN} open task waiting`, other: part`${gtN} open tasks waiting` })}`,
    );
  }
  return (
    <SettingsRow
      className="rounded-none"
      data-archived-bot={bot.agent.id}
      title={
        <span className="flex min-w-0 items-center gap-2">
          <span className="flex size-5 shrink-0 items-center justify-center">
            <BotAvatar id={bot.agent.id} appearance={bot.appearance} state="idle" size={20} />
          </span>
          <span className="truncate">{name}</span>
        </span>
      }
      description={
        <span className="block truncate">
          {details.map((detail, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- a fixed list of at most three parts
            <span key={index}>
              {index > 0 ? " \u00b7 " : null}
              {detail}
            </span>
          ))}
        </span>
      }
      control={
        <div className="flex shrink-0 items-center gap-2">
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                aria-label={gt`Unarchive ${{ name }}`}
                disabled={disabled}
                onClick={onUnarchive}
              />
            }
            label={gt`Unarchive`}
          >
            <ArchiveX className="size-3.5" />
          </SharedTooltipTrigger>
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                variant="destructive-outline"
                size="icon-sm"
                aria-label={gt`Delete ${{ name }}`}
                disabled={disabled}
                onClick={onDelete}
              />
            }
            label={gt({ context: "verb, deletes a bot" })`Delete`}
          >
            <Trash2Icon className="size-3.5" />
          </SharedTooltipTrigger>
        </div>
      }
    />
  );
}

interface ArchivedBot {
  readonly environmentId: EnvironmentId;
  readonly bot: Bot;
}

const botKey = ({ environmentId, bot }: ArchivedBot) => `${environmentId}\t${bot.agent.id}`;

/** The newest archive first, as the archived threads below it are ordered. */
function archivedBotsOf(lists: ReturnType<typeof useBotSectionLists>): ReadonlyArray<ArchivedBot> {
  return lists
    .flatMap(({ environmentId, bots }) =>
      bots.filter(isBotArchived).map((bot) => ({ environmentId, bot })),
    )
    .toSorted((left, right) =>
      (right.bot.agent.archivedAt ?? "").localeCompare(left.bot.agent.archivedAt ?? ""),
    );
}

/** Each archived bot's open task count, counted once per bot while the page is open. */
function useOpenTaskCounts(bots: ReadonlyArray<ArchivedBot>) {
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  const keys = bots.map(botKey).join("\n");
  useEffect(() => {
    let disposed = false;
    for (const entry of bots) {
      void openBotTaskCount(entry.environmentId, entry.bot).then(
        (count) => {
          if (!disposed) setCounts((current) => ({ ...current, [botKey(entry)]: count }));
        },
        () => {},
      );
    }
    return () => {
      disposed = true;
    };
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the keys stand for the bots listed
  }, [keys]);
  return counts;
}

/** The Archive page with nothing in it: threads and bots, each with where to archive one. */
export function ArchiveEmptyState() {
  const gt = useGT();
  const searchableSetting = useSearchableSetting();
  return (
    <SettingsSection
      id={searchableSetting("archive").id}
      title={searchableSetting("archive").title}
      hideTitle
      variant="plain"
      className="flex flex-1 flex-col justify-center pt-20"
    >
      <PageEmptyState
        icon={<ArchiveIcon />}
        title={gt`Nothing archived`}
        description={gt`Archived threads and bots stay here until you bring them back.`}
      >
        <PageEmptyTiles>
          <PageEmptyTile
            icon={<ArchiveIcon />}
            title={gt`Archive a thread`}
            description={gt`From its menu in the sidebar.`}
          />
          <PageEmptyTile
            icon={<BotIcon />}
            title={gt`Archive a bot`}
            description={gt`From its menu or its settings.`}
          />
        </PageEmptyTiles>
      </PageEmptyState>
    </SettingsSection>
  );
}

/**
 * Settings, Archive: the archived bots of the scope's computers, above the archived threads.
 * `fallback` is the page's own empty state, given when no thread is archived; with no bot
 * archived either, the page shows the empty state that names both.
 */
export function ArchivedBotsSection({
  environmentIds,
  fallback = null,
}: {
  readonly environmentIds: ReadonlyArray<EnvironmentId>;
  readonly fallback?: ReactNode;
}) {
  const gt = useGT();
  const bots = archivedBotsOf(useBotSectionLists(environmentIds));
  const counts = useOpenTaskCounts(bots);
  const { unarchive } = useBotArchive();
  const [removal, setRemoval] = useState<(ArchivedBot & { readonly memories: number }) | null>(
    null,
  );
  const fail = (title: string, error: unknown) =>
    toastManager.add({ type: "error", title, description: errorToastDescription(error) });
  if (bots.length === 0) return fallback === null ? null : <ArchiveEmptyState />;
  const showComputer = new Set(bots.map((entry) => entry.environmentId)).size > 1;
  return (
    <>
      <SettingsSection title={gt`Bots`} data-archived-bots="">
        <div className="*:not-first:border-t *:not-first:border-border/50">
          {bots.map((entry) => (
            <ArchivedBotControls
              key={botKey(entry)}
              entry={entry}
              openTasks={counts[botKey(entry)] ?? null}
              showComputer={showComputer}
              onUnarchive={() => unarchive(entry.environmentId, entry.bot)}
              onDelete={() => {
                void readTasksWebClient(entry.environmentId)
                  .bots.memory({ agentId: entry.bot.agent.id })
                  .then(
                    (memories) => setRemoval({ ...entry, memories: memories.length }),
                    (error: unknown) => fail(gt`Couldn't delete the bot`, error),
                  );
              }}
            />
          ))}
        </div>
      </SettingsSection>
      <DeleteBotDialog
        name={removal?.bot.agent.name ?? ""}
        memories={removal?.memories ?? null}
        onCancel={() => setRemoval(null)}
        onDelete={() => {
          if (!removal) return;
          setRemoval(null);
          void readTasksWebClient(removal.environmentId)
            .bots.remove({ agentId: removal.bot.agent.id })
            .then(botsChanged, (error: unknown) => fail(gt`Couldn't delete the bot`, error));
        }}
      />
    </>
  );
}

/** A row with its computer's write permission, which differs per computer. */
function ArchivedBotControls({
  entry,
  ...row
}: {
  readonly entry: ArchivedBot;
  readonly openTasks: number | null;
  readonly showComputer: boolean;
  readonly onUnarchive: () => void;
  readonly onDelete: () => void;
}) {
  const canWrite = useExperimentalFeatureRpcPermission(entry.environmentId, BOTS_RPC_METHODS.save);
  return (
    <ArchivedBotRow
      environmentId={entry.environmentId}
      bot={entry.bot}
      disabled={!canWrite}
      {...row}
    />
  );
}

/**
 * Over the composer of an archived bot's chat, which a link or search can still open: says
 * so and offers the way back. Publishes nothing for any other chat.
 */
export function useArchivedBotChatNotice(environmentId: EnvironmentId, bot: Bot | undefined) {
  const gt = useGT();
  const { unarchive } = useBotArchive();
  const canWrite = useExperimentalFeatureRpcPermission(environmentId, BOTS_RPC_METHODS.save);
  const archived = bot !== undefined && isBotArchived(bot);
  useThreadComposerNotice(
    archived ? scopedThreadKey(scopeThreadRef(environmentId, bot.threadId)) : null,
    archived
      ? {
          id: `bot-archived:${bot.agent.id}`,
          variant: "default",
          icon: <ArchiveIcon />,
          title: gt`${{ name: bot.agent.name }} is archived`,
          description: gt`It starts no new work, and its tasks wait.`,
          actions: (
            <Button
              size="xs"
              variant="outline"
              disabled={!canWrite}
              onClick={() => unarchive(environmentId, bot)}
            >
              {gt`Unarchive`}
            </Button>
          ),
        }
      : null,
    archived ? `${bot.agent.name}\n${canWrite}` : "",
  );
}
