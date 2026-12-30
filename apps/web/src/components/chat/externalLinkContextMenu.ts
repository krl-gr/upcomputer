import type { ContextMenuItem } from "@t3tools/contracts/ipc";
import { type M, getMessages, msg } from "gt-react";

type ExternalLinkContextMenuAction =
  | "open-in-preview"
  | "open-external"
  | "copy-link"
  | "link-to-thread"
  | "unlink-from-thread"
  | "open-in-design-app"
  | "save-design"
  | "remove-design";

type DesignLinkAction = "save-design" | "remove-design";

type ExternalLinkContextMenuFailureOperation =
  | "show-link-context-menu"
  | "open-link-in-preview"
  | "open-link-external"
  | "copy-link"
  | "link-pull-request-to-thread"
  | "unlink-pull-request-from-thread"
  | "open-link-in-design-app"
  | "update-design-link";

const FAILURE_OPERATION_BY_ACTION = {
  "open-in-preview": "open-link-in-preview",
  "open-external": "open-link-external",
  "copy-link": "copy-link",
  "link-to-thread": "link-pull-request-to-thread",
  "unlink-from-thread": "unlink-pull-request-from-thread",
  "open-in-design-app": "open-link-in-design-app",
  "save-design": "update-design-link",
  "remove-design": "update-design-link",
} as const satisfies Record<ExternalLinkContextMenuAction, ExternalLinkContextMenuFailureOperation>;

const EXTERNAL_LINK_CONTEXT_MENU_ITEMS = [
  { id: "open-in-preview", label: msg("Open in integrated browser") },
  { id: "open-external", label: msg("Open in system browser") },
  { id: "copy-link", label: msg("Copy Link") },
] as const satisfies readonly ContextMenuItem<ExternalLinkContextMenuAction>[];

function externalLinkContextMenuItems(
  options: {
    readonly canOpenInPreview: boolean;
    readonly threadLinkAction?: "link-to-thread" | "unlink-from-thread" | undefined;
    readonly designAppName?: string | undefined;
    readonly designLinkAction?: DesignLinkAction | undefined;
  },
  m: M,
): readonly ContextMenuItem<ExternalLinkContextMenuAction>[] {
  const items: ContextMenuItem<ExternalLinkContextMenuAction>[] = (
    options.canOpenInPreview
      ? EXTERNAL_LINK_CONTEXT_MENU_ITEMS
      : EXTERNAL_LINK_CONTEXT_MENU_ITEMS.filter((item) => item.id !== "open-in-preview")
  ).map((item) => ({ id: item.id, label: m(item.label) }));
  if (options.designAppName !== undefined)
    items.unshift({
      id: "open-in-design-app",
      label: m(msg`Open in ${{ app: options.designAppName }}`),
    });
  if (options.designLinkAction !== undefined) {
    items.push({
      id: options.designLinkAction,
      label:
        options.designLinkAction === "save-design"
          ? m(msg("Save design"))
          : m(msg("Remove design")),
      separatorBefore: true,
    });
  }
  if (options.threadLinkAction === undefined) return items;
  return [
    {
      id: options.threadLinkAction,
      label:
        options.threadLinkAction === "link-to-thread"
          ? m(msg("Link to thread"))
          : m(msg("Unlink from thread")),
    },
    ...items,
  ];
}

interface ShowExternalLinkContextMenuOptions {
  readonly href: string;
  readonly position: { readonly x: number; readonly y: number };
  readonly canOpenInPreview?: boolean;
  readonly threadLinkAction?: "link-to-thread" | "unlink-from-thread" | undefined;
  readonly designLinkAction?: DesignLinkAction | undefined;
  /** Shown as "Open in <app>"; set only for a design the native app can open. */
  readonly designApp?:
    | { readonly name: string; readonly open: (href: string) => Promise<void> }
    | undefined;
  readonly updateDesignLink?: (href: string, saved: boolean) => void;
  readonly showContextMenu: (
    items: readonly ContextMenuItem<ExternalLinkContextMenuAction>[],
    position: { readonly x: number; readonly y: number },
  ) => Promise<ExternalLinkContextMenuAction | null>;
  readonly openInPreview: (href: string) => Promise<void>;
  readonly openExternal: (href: string) => Promise<void>;
  readonly copyLink: (href: string) => Promise<unknown>;
  readonly updateThreadLink?: (href: string, linked: boolean) => Promise<void>;
  readonly reportFailure: (
    operation: ExternalLinkContextMenuFailureOperation,
    cause: unknown,
  ) => void;
}

function resolveExternalWebLink(href: string | null | undefined): URL | null {
  if (!href) return null;
  try {
    const url = new URL(href.startsWith("//") ? `https:${href}` : href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

export function resolveExternalWebLinkHref(href: string | null | undefined): string | null {
  return resolveExternalWebLink(href)?.href ?? null;
}

export function resolveExternalWebLinkHost(href: string | undefined): string | null {
  return resolveExternalWebLink(href)?.hostname || null;
}

export async function showExternalLinkContextMenu({
  href,
  position,
  canOpenInPreview = true,
  threadLinkAction,
  designLinkAction,
  designApp,
  updateDesignLink,
  showContextMenu,
  openInPreview,
  openExternal,
  copyLink,
  updateThreadLink,
  reportFailure,
}: ShowExternalLinkContextMenuOptions): Promise<void> {
  const m = await getMessages();
  let action: ExternalLinkContextMenuAction | null;
  try {
    action = await showContextMenu(
      externalLinkContextMenuItems(
        { canOpenInPreview, threadLinkAction, designAppName: designApp?.name, designLinkAction },
        m,
      ),
      position,
    );
  } catch (cause) {
    reportFailure("show-link-context-menu", cause);
    return;
  }

  try {
    if (action === "open-in-preview") {
      await openInPreview(href);
    } else if (action === "open-external") {
      await openExternal(href);
    } else if (action === "copy-link") {
      await copyLink(href);
    } else if (action === "link-to-thread" || action === "unlink-from-thread") {
      await updateThreadLink?.(href, action === "link-to-thread");
    } else if (action === "open-in-design-app") {
      await designApp?.open(href);
    } else if (action === "save-design" || action === "remove-design") {
      updateDesignLink?.(href, action === "save-design");
    }
  } catch (cause) {
    if (action) reportFailure(FAILURE_OPERATION_BY_ACTION[action], cause);
  }
}
