import { resolveThreadProviderStack } from "@t3tools/client-runtime/state/models";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/client-runtime/thread-pull-requests";
import type { SidebarRowToken } from "@t3tools/client-runtime/thread-row-layout";
import type { EnvironmentMachineKind, ScopedThreadRef } from "@t3tools/contracts/environment";
import { n, part, plural, useGT, useMessages } from "gt-react";
import { BotIcon, GitBranchIcon } from "lucide-react";
import { Fragment, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

import { EnvironmentMachineIcon } from "../components/EnvironmentMachineIcon";
import { ProviderInstanceIcon } from "../components/chat/ProviderInstanceIcon";
import {
  prStatusIndicator,
  ThreadLinkedIssueBadgeControl,
  ThreadPullRequestBadgeControl,
  ThreadTerminalStatusButton,
  ThreadWorktreeIndicator,
  useLinkedThreadPullRequestWithSupport,
} from "../components/ThreadStatusIndicators";
import { sidebarRowItemFlexClassName } from "../components/sidebar/sidebarRowLayout";
import { InlineButton } from "../components/ui/button";
import { MiddleTruncate } from "../components/ui/middle-truncate";
import { SharedTooltipTrigger } from "../components/ui/shared-tooltip";
import { useOpenPrLink } from "../lib/openPullRequestLink";
import { cn } from "../lib/utils";
import { isProductFeatureShown } from "../product/productFlags";
import { shouldShowInstanceBadge, type ProviderInstanceEntry } from "../providerInstances";
import { useRightPanelStore } from "../rightPanelStore";
import { useSharedThreadPullRequestBadge } from "../state/pullRequests";
import { textDirection } from "../textDirection";
import type { SidebarThreadSummary } from "../types";
import type { CompactRowShape } from "./compactRowLayout";

/** The fields of a provider entry the row's provider icons read; upstream's list passes them. */
export type CompactRowProviderEntry = Pick<
  ProviderInstanceEntry,
  | "instanceId"
  | "driverKind"
  | "enabled"
  | "displayName"
  | "accentColor"
  | "acpRegistryAgentId"
  | "acpRegistryIconUrl"
>;

/** What a compact thread row's layout items draw from, besides the thread. */
export interface CompactThreadItemContext {
  readonly thread: SidebarThreadSummary;
  readonly threadRef: ScopedThreadRef;
  readonly projectDisplayName: string | null;
  readonly environmentLabel: string | null;
  readonly environmentMachine: EnvironmentMachineKind;
  readonly providerEntryByInstanceId: ReadonlyMap<string, CompactRowProviderEntry>;
  readonly multiplePullRequestsSupported: boolean;
  readonly readOpensPullRequestsInRightPanel: () => boolean;
  readonly runningTerminalIds: ReadonlyArray<string>;
  readonly issuesShown: boolean;
  readonly subagentsShown: boolean;
  readonly isRouteThread: boolean;
  /** A sample row in the layout editor: no live pull request or issue lookups. */
  readonly preview: boolean;
  readonly onThreadActivate: (threadRef: ScopedThreadRef) => void;
}

/**
 * Whether the thread has something to show for an item, read from its data before drawing, so a
 * line with nothing on it folds away. Items the row always draws count as content.
 */
export function compactThreadItemHasContent(
  token: SidebarRowToken,
  context: CompactThreadItemContext,
): boolean {
  const { thread } = context;
  switch (token.id) {
    case "projectName":
      return context.projectDisplayName !== null;
    case "environment":
      return context.environmentLabel !== null;
    case "branch":
      return Boolean(thread.branch);
    case "terminals":
      return context.runningTerminalIds.length > 0;
    case "subagents":
      return context.subagentsShown && (thread.runningSubagentCount ?? 0) > 0;
    case "pullRequest":
      return (
        isProductFeatureShown("pullRequests") &&
        ((context.multiplePullRequestsSupported && (thread.pullRequests?.length ?? 0) > 0) ||
          thread.linkedPullRequest != null ||
          thread.branchPullRequest != null)
      );
    case "issues":
      return context.issuesShown && (thread.issues?.length ?? 0) > 0;
    case "agents":
      return context.providerEntryByInstanceId.has(
        thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId,
      );
    default:
      return true;
  }
}

const SECONDARY_TEXT_CLASS_NAME = "flex items-center gap-1.5 text-secondary-label text-xs";

/**
 * A layout item of a compact thread row, other than its title and time, which the row draws
 * itself. Each item mounts only where the layout places it, so hidden items cost nothing.
 */
export function CompactThreadRowItem(props: {
  readonly token: SidebarRowToken;
  readonly context: CompactThreadItemContext;
  readonly titleStretches: boolean;
}): ReactNode {
  const { token, context, titleStretches } = props;
  const { thread } = context;
  switch (token.id) {
    case "projectName":
      return context.projectDisplayName === null ? null : (
        <span
          className={cn(
            "truncate text-secondary-label text-xs",
            sidebarRowItemFlexClassName(token, titleStretches),
          )}
          dir={textDirection(context.projectDisplayName)}
        >
          {context.projectDisplayName}
        </span>
      );
    case "environment":
      return context.environmentLabel === null ? null : (
        <CompactEnvironmentItem
          token={token}
          label={context.environmentLabel}
          machine={context.environmentMachine}
          titleStretches={titleStretches}
        />
      );
    case "branch":
      return thread.branch ? (
        <CompactBranchItem token={token} thread={thread} titleStretches={titleStretches} />
      ) : null;
    case "terminals":
      return context.runningTerminalIds.length > 0 ? (
        <ThreadTerminalStatusButton
          threadRef={context.threadRef}
          terminalIds={context.runningTerminalIds}
          onThreadActivate={context.onThreadActivate}
        />
      ) : null;
    case "subagents":
      return compactThreadItemHasContent(token, context) ? (
        <CompactSubagentsItem count={thread.runningSubagentCount ?? 0} />
      ) : null;
    case "pullRequest":
      return compactThreadItemHasContent(token, context) ? (
        <CompactPullRequestItem context={context} />
      ) : null;
    case "issues":
      return compactThreadItemHasContent(token, context) ? (
        <ThreadLinkedIssueBadgeControl
          render={<InlineButton className="min-w-0 max-w-max shrink basis-[4.875rem] grow" />}
          environmentId={thread.environmentId}
          threadRef={context.threadRef}
          issues={thread.issues ?? []}
          liveStatus={!context.preview}
          onOpenList={() => openLinkedItems(context)}
          side="right"
          onActivate={() => {
            if (!context.isRouteThread) context.onThreadActivate(context.threadRef);
          }}
        />
      ) : null;
    case "agents":
      return (
        <span aria-hidden className="pointer-events-none inline-flex shrink-0 items-center gap-1">
          <CompactProviderStack
            thread={thread}
            providerEntryByInstanceId={context.providerEntryByInstanceId}
          />
        </span>
      );
    case "spacer":
      return <span className={sidebarRowItemFlexClassName(token, titleStretches)} />;
    default:
      return null;
  }
}

function openLinkedItems(context: CompactThreadItemContext) {
  useRightPanelStore.getState().open(context.threadRef, "pull-requests");
  if (!context.isRouteThread) context.onThreadActivate(context.threadRef);
}

function CompactEnvironmentItem(props: {
  readonly token: SidebarRowToken;
  readonly label: string;
  readonly machine: EnvironmentMachineKind;
  readonly titleStretches: boolean;
}) {
  const icon = (
    <EnvironmentMachineIcon
      aria-hidden
      kind={props.machine}
      className="size-3.5 shrink-0 text-icon-muted"
    />
  );
  if (props.token.form === "compact") {
    return (
      <SharedTooltipTrigger
        render={
          <span role="img" aria-label={props.label} className="inline-flex shrink-0 items-center" />
        }
        side="top"
        label={props.label}
      >
        {icon}
      </SharedTooltipTrigger>
    );
  }
  return (
    <span
      className={cn(
        SECONDARY_TEXT_CLASS_NAME,
        sidebarRowItemFlexClassName(props.token, props.titleStretches),
      )}
    >
      {icon}
      <span className="min-w-0 truncate" dir={textDirection(props.label)}>
        {props.label}
      </span>
    </span>
  );
}

// Drawn from the thread's own branch and worktree; the compact row runs no git status lookups.
function CompactBranchItem(props: {
  readonly token: SidebarRowToken;
  readonly thread: SidebarThreadSummary;
  readonly titleStretches: boolean;
}) {
  const { thread } = props;
  const branch = thread.branch ?? "";
  if (props.token.form === "compact") {
    // A worktree's own icon names its branch too.
    return thread.worktreePath?.trim() ? (
      <ThreadWorktreeIndicator thread={thread} />
    ) : (
      <SharedTooltipTrigger
        render={
          <span role="img" aria-label={branch} className="inline-flex shrink-0 items-center" />
        }
        side="top"
        label={branch}
      >
        <GitBranchIcon aria-hidden className="size-3 shrink-0 text-icon-muted" />
      </SharedTooltipTrigger>
    );
  }
  return (
    <span
      className={cn(
        SECONDARY_TEXT_CLASS_NAME,
        sidebarRowItemFlexClassName(props.token, props.titleStretches),
      )}
    >
      <ThreadWorktreeIndicator thread={thread} />
      <span className="flex min-w-0">
        <MiddleTruncate value={branch} showTitle={false} />
      </span>
    </span>
  );
}

function CompactSubagentsItem(props: { readonly count: number }) {
  const gt = useGT();
  const label = gt`${plural(
    { count: props.count },
    { one: part`${n} subagent running`, other: part`${n} subagents running` },
  )}`;
  return (
    <SharedTooltipTrigger
      render={
        <span
          role="img"
          aria-label={label}
          className="inline-flex shrink-0 items-center gap-1 text-secondary-label text-xs"
        />
      }
      side="top"
      label={label}
    >
      <BotIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
      {props.count}
    </SharedTooltipTrigger>
  );
}

function CompactPullRequestItem(props: { readonly context: CompactThreadItemContext }) {
  const { context } = props;
  const { thread, threadRef } = context;
  const messages = useMessages();
  const openPrLink = useOpenPrLink();
  const multiple = context.multiplePullRequestsSupported;
  const linked = useLinkedThreadPullRequestWithSupport(
    thread.environmentId,
    thread.linkedPullRequest,
    !context.preview,
    thread.pullRequests,
    thread.branchPullRequest,
    thread.projectId,
    multiple,
  );
  const badge = useSharedThreadPullRequestBadge(
    thread.environmentId,
    thread.projectId,
    multiple ? thread.pullRequests : undefined,
  );
  const pr = linked?.pr ?? null;
  const currentLinkedPr = multiple
    ? resolveThreadCurrentPullRequestLink(thread.pullRequests ?? [])
    : null;
  if (badge?.kind !== "stack" && !pr && !currentLinkedPr) return null;
  const handlePrClick = (event: ReactMouseEvent<HTMLElement>, targetUrl?: string) => {
    const url = targetUrl ?? pr?.url ?? currentLinkedPr?.url;
    if (!url) return;
    const showInRightPanel = targetUrl !== undefined || context.readOpensPullRequestsInRightPanel();
    const opened = openPrLink(event, url, showInRightPanel ? threadRef : undefined);
    if (opened && showInRightPanel && !context.isRouteThread) context.onThreadActivate(threadRef);
  };
  return (
    <ThreadPullRequestBadgeControl
      render={<InlineButton />}
      badge={badge}
      environmentId={thread.environmentId}
      projectId={thread.projectId}
      pullRequests={thread.pullRequests ?? []}
      number={pr?.number ?? currentLinkedPr?.number}
      url={pr?.url ?? currentLinkedPr?.url}
      status={prStatusIndicator(pr, linked?.sourceControlProvider, messages)}
      onOpenList={() => openLinkedItems(context)}
      onOpenPullRequest={handlePrClick}
      side="right"
    />
  );
}

/** The thread's provider icon, after the dimmed icons of providers it ran on before. */
function CompactProviderStack(props: {
  readonly thread: SidebarThreadSummary;
  readonly providerEntryByInstanceId: ReadonlyMap<string, CompactRowProviderEntry>;
}) {
  const stack = resolveThreadProviderStack(props.thread);
  const currentEntry = props.providerEntryByInstanceId.get(stack.at(-1) ?? "") ?? null;
  if (currentEntry === null) return null;
  return (
    <span className="inline-flex shrink-0 items-center">
      {stack.slice(0, -1).map((instanceId) => {
        const entry = props.providerEntryByInstanceId.get(instanceId);
        return entry === undefined ? null : (
          <ProviderInstanceIcon
            key={instanceId}
            className="-mr-1.5 [mask-image:radial-gradient(circle_at_0.78125rem_50%,transparent_0.5625rem,black_0.59375rem)]"
            driverKind={entry.driverKind}
            displayName={entry.displayName}
            acpRegistryAgentId={entry.acpRegistryAgentId}
            acpRegistryIconUrl={entry.acpRegistryIconUrl}
            iconClassName="size-3 opacity-35 grayscale"
          />
        );
      })}
      <ProviderInstanceIcon
        driverKind={currentEntry.driverKind}
        displayName={currentEntry.displayName}
        accentColor={currentEntry.accentColor}
        acpRegistryAgentId={currentEntry.acpRegistryAgentId}
        acpRegistryIconUrl={currentEntry.acpRegistryIconUrl}
        showBadge={shouldShowInstanceBadge(currentEntry, props.providerEntryByInstanceId.values())}
        size="compact"
        iconClassName="opacity-60"
      />
    </span>
  );
}

const MULTILINE_ROW_CLASS_NAME = "h-auto flex-col items-stretch gap-0.5 py-1.5";

/** What the row's surface adds when it draws more than one line. */
export function compactRowSurfaceClassName(multiline: boolean) {
  return multiline ? MULTILINE_ROW_CLASS_NAME : undefined;
}

/**
 * A compact row's contents from its shape: the title's line, with `lead` and `trail` items around
 * the title and `end` (the time and "…" button) closing it, and any other lines above and below.
 * One line keeps the row's own flex line; more lines stack under the surface's padding.
 */
export function CompactRowBody(props: {
  readonly shape: CompactRowShape;
  readonly multiline: boolean;
  readonly item: (token: SidebarRowToken) => ReactNode;
  readonly title: ReactNode;
  readonly end: ReactNode;
}) {
  const { shape, item } = props;
  const items = (tokens: ReadonlyArray<SidebarRowToken>) =>
    tokens.map((token) => <Fragment key={token.key}>{item(token)}</Fragment>);
  const titleLine = (
    <>
      {items(shape.lead)}
      {props.title}
      {items(shape.trail)}
      {props.end}
    </>
  );
  if (!props.multiline) return titleLine;
  const otherLine = (tokens: ReadonlyArray<SidebarRowToken>, index: number) => (
    <div
      key={index}
      className="-mr-0.75 flex min-h-4 min-w-0 items-center gap-1.5 overflow-x-clip pr-0.75 text-secondary-label text-xs"
    >
      {items(tokens)}
    </div>
  );
  return (
    <>
      {shape.above.map(otherLine)}
      <div className="flex min-h-5 min-w-0 items-center gap-2">{titleLine}</div>
      {shape.below.map(otherLine)}
    </>
  );
}
