// oxlint-disable effecttsgo/node-builtin-import -- a synchronous sha256 names each imported thread
import * as NodeCrypto from "node:crypto";

import {
  EventId,
  MessageId,
  type ProjectId,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2AppThread,
  OrchestrationV2ConversationMessage,
  OrchestrationV2DomainEvent,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { isRuntimeModeAbove, type RuntimeMode } from "@t3tools/contracts/providerPolicy";

import type { SourceThreadContent } from "./reader.ts";

export const IMPORTED_THREAD_ID_PREFIX = "thread:t3-code:";

/**
 * The same thread for the same source on every import. It is not T3 Code's own id: checkpoints are
 * Git refs named after the thread, and both apps may work in the same repository.
 */
export function importedThreadId(sourceThreadId: string): ThreadId {
  const digest = NodeCrypto.createHash("sha256").update(sourceThreadId).digest("hex");
  return ThreadId.make(`${IMPORTED_THREAD_ID_PREFIX}${digest.slice(0, 32)}`);
}

export const isSettled = (thread: OrchestrationV2AppThread) => thread.settledOverride === "settled";

/** Rows that only mean something next to records or a live request that stay in T3 Code. */
const LEFT_OUT = [
  "checkpoint",
  "feedback_request",
  "fork",
  "handoff",
  "handoff_request",
  "link_request",
  "notification",
  "run_interrupt_request",
  "secret_request",
  "thread_created",
] as const satisfies ReadonlyArray<OrchestrationV2TurnItem["type"]>;
const leftOut = new Set<string>(LEFT_OUT);

type ImportableItem = Exclude<
  OrchestrationV2TurnItem,
  { readonly type: (typeof LEFT_OUT)[number] }
>;
const isImportable = (item: OrchestrationV2TurnItem): item is ImportableItem =>
  !leftOut.has(item.type);

const FINISHED = new Set<OrchestrationV2TurnItem["status"]>([
  "completed",
  "failed",
  "cancelled",
  "interrupted",
]);

/**
 * One thread as history that already happened: no run, session or provider thread, so nothing here
 * can resume it, and its first new message hands the conversation to the provider as context.
 */
export function importedThreadEvents(input: {
  readonly content: SourceThreadContent;
  readonly threadId: ThreadId;
  readonly projectId: ProjectId;
  readonly maxRuntimeMode: RuntimeMode | undefined;
  /** The provider instance here for one of T3 Code's. */
  readonly instanceFor: (instanceId: ProviderInstanceId) => ProviderInstanceId;
}): ReadonlyArray<OrchestrationV2DomainEvent> {
  const { threadId } = input;
  const source = input.content.thread;
  const instanceId = input.instanceFor(source.modelSelection.instanceId);
  const thread: OrchestrationV2AppThread = {
    createdBy: "system",
    creationSource: "server",
    id: threadId,
    projectId: input.projectId,
    title: source.title,
    providerInstanceId: instanceId,
    modelSelection: { ...source.modelSelection, instanceId },
    runtimeMode:
      input.maxRuntimeMode !== undefined &&
      isRuntimeModeAbove(source.runtimeMode, input.maxRuntimeMode)
        ? input.maxRuntimeMode
        : source.runtimeMode,
    interactionMode: source.interactionMode,
    branch: source.branch,
    worktreePath: source.worktreePath,
    linkedPullRequest: source.linkedPullRequest ?? null,
    pullRequests: (source.pullRequests ?? []).map(
      ({ watch: _watch, endedWatch: _endedWatch, ...link }) => link,
    ),
    branchPullRequest: source.branchPullRequest ?? null,
    ...(source.issues === undefined ? {} : { issues: source.issues }),
    activeProviderThreadId: null,
    historyOrigin: "v1_import",
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: threadId },
    forkedFrom: null,
    createdAt: source.createdAt,
    updatedAt: source.updatedAt,
    archivedAt:
      source.archivedAt ?? (isSettled(source) ? (source.settledAt ?? source.updatedAt) : null),
    settledOverride: source.settledOverride,
    settledAt: source.settledAt,
    unsettledAt: source.unsettledAt ?? null,
    snoozedUntil: source.snoozedUntil ?? null,
    snoozedAt: source.snoozedAt ?? null,
    pinnedAt: source.pinnedAt ?? null,
    autoSettleDisabledAt: source.autoSettleDisabledAt ?? null,
    pinOrderKey: source.pinOrderKey ?? null,
    activeOrderKey: source.activeOrderKey ?? null,
    ...(source.tags === undefined ? {} : { tags: source.tags }),
    ...(source.group == null ? {} : { group: source.group }),
    ...(source.titleManuallySet === undefined ? {} : { titleManuallySet: source.titleManuallySet }),
    // Old work must not arrive as unread.
    lastVisitedAt: source.lastVisitedAt ?? source.updatedAt,
    deletedAt: null,
  };

  const items = input.content.items.filter(isImportable);
  const suffix = (index: number) => String(index).padStart(6, "0");
  const itemIds = new Map(
    items.map((item, index) => [item.id, TurnItemId.make(`${threadId}:item:${suffix(index)}`)]),
  );
  return [
    {
      id: EventId.make(`${threadId}:created`),
      type: "thread.created",
      threadId,
      providerInstanceId: instanceId,
      occurredAt: source.createdAt,
      payload: thread,
    },
    ...items.flatMap((item, index) => {
      const base = {
        id: itemIds.get(item.id)!,
        threadId,
        runId: null,
        nodeId: null,
        providerThreadId: null,
        providerTurnId: null,
        nativeItemRef: null,
        parentItemId: item.parentItemId === null ? null : (itemIds.get(item.parentItemId) ?? null),
        ordinal: index + 1,
        status: FINISHED.has(item.status) ? item.status : ("interrupted" as const),
        completedAt: item.completedAt ?? item.updatedAt,
      };
      const messageId = MessageId.make(`${threadId}:${suffix(index)}`);
      const imported = importedItem(item, base, messageId);
      const message = importedMessage(imported);
      return [
        ...(message === null
          ? []
          : [
              {
                id: EventId.make(`${threadId}:message:${suffix(index)}`),
                type: "message.updated" as const,
                threadId,
                occurredAt: item.updatedAt,
                payload: message,
              },
            ]),
        {
          id: EventId.make(base.id),
          type: "turn-item.updated" as const,
          threadId,
          occurredAt: item.updatedAt,
          payload: imported,
        },
      ];
    }),
  ];
}

type ImportedBase = Pick<
  OrchestrationV2TurnItem,
  "id" | "threadId" | "parentItemId" | "ordinal" | "status" | "completedAt"
> &
  Record<"runId" | "nodeId" | "providerThreadId" | "providerTurnId" | "nativeItemRef", null>;

function importedItem(
  item: ImportableItem,
  base: ImportedBase,
  messageId: MessageId,
): OrchestrationV2TurnItem {
  switch (item.type) {
    case "user_message":
      // Built from what the user wrote; schedules, senders and workflow links stay in T3 Code.
      return {
        ...base,
        title: item.title,
        startedAt: item.startedAt,
        updatedAt: item.updatedAt,
        createdBy: item.createdBy,
        creationSource: item.creationSource,
        type: "user_message",
        messageId,
        inputIntent: "turn_start",
        text: item.text,
        ...(item.context === undefined ? {} : { context: item.context }),
        attachments: item.attachments,
      };
    case "assistant_message":
      return { ...item, ...base, messageId, streaming: false };
    case "reasoning":
    case "proposed_plan":
      return { ...item, ...base, streaming: false };
    case "subagent": {
      const { remoteChild: _remoteChild, ...subagent } = item;
      return { ...subagent, ...base, childThreadId: null };
    }
    default:
      return { ...item, ...base };
  }
}

function importedMessage(item: OrchestrationV2TurnItem): OrchestrationV2ConversationMessage | null {
  if (item.type !== "user_message" && item.type !== "assistant_message") return null;
  return {
    createdBy: item.type === "user_message" ? item.createdBy : "agent",
    creationSource: item.type === "user_message" ? item.creationSource : "server",
    id: item.messageId,
    threadId: item.threadId,
    runId: null,
    nodeId: null,
    role: item.type === "user_message" ? "user" : "assistant",
    text: item.text,
    ...(item.type === "user_message" && item.context !== undefined
      ? { context: item.context }
      : {}),
    attachments: item.attachments ?? [],
    streaming: false,
    createdAt: item.startedAt ?? item.updatedAt,
    updatedAt: item.updatedAt,
  };
}
