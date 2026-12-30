import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import * as Schema from "effect/Schema";

/** Each kind has its own icon and default name. */
export type DesignKind = "paper-page" | "paper-file" | "magicpath" | "mainframe";

export interface DesignRef {
  /** One row per Paper page or file, MagicPath project, or Mainframe file. */
  readonly key: string;
  readonly kind: DesignKind;
  readonly url: string;
  /** Opens the native app; null opens the browser. */
  readonly appUrl: string | null;
  /** The artboard or node the link points at. */
  readonly node: string | null;
}

export interface DesignMention {
  readonly ref: DesignRef;
  readonly nodes: ReadonlySet<string>;
  readonly label: string | null;
}

export interface DesignRow {
  readonly key: string;
  readonly kind: DesignKind;
  /** Null shows the kind's default name. */
  readonly name: string | null;
  readonly url: string;
  readonly appUrl: string | null;
  readonly artboardCount: number;
}

export const DesignOverride = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  url: Schema.optionalKey(Schema.String),
  saved: Schema.optionalKey(Schema.Literal(true)),
  removed: Schema.optionalKey(Schema.Literal(true)),
});
export type DesignOverride = typeof DesignOverride.Type;
export const DesignOverrides = Schema.Record(Schema.String, DesignOverride);
export type DesignOverrides = typeof DesignOverrides.Type;

// Messages before this never count, so threads from before the feature are not backfilled.
const DESIGN_LINKS_SINCE = Date.UTC(2026, 10, 22);

const PAPER_PATH =
  /^\/file\/([0-9A-HJKMNP-TV-Z]{26})(?:\/([0-9A-Za-z]+(?:-[0-9A-Za-z]+)*)(?:\/([0-9A-Za-z]+(?:-[0-9A-Za-z]+)*))?)?\/?$/;
const PAPER_RAW_PATH = /^https?:\/\/app\.paper\.design(\/[^?#]*)(?:[?#].*)?$/i;
const PAPER_ID = /^[0-9A-Za-z]+(?:-[0-9A-Za-z]+)*$/;
const MAINFRAME_URL =
  /^https:\/\/mainframe\.app\/file\/([23456789abcdefghijkmnpqrstuvwxyz]{10})\/?(?:[?#].*)?$/;
const MAINFRAME_NODE_MAX_LENGTH = 512;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const MAGICPATH_ID = /^[A-Za-z0-9_-]+$/;
const MAGICPATH_PATHS = new Set(["files", "canvas", "c"]);

export function parseDesignUrl(url: string): DesignRef | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username.length > 0 || parsed.password.length > 0) return null;
  if (parsed.host === "mainframe.app") {
    const id = MAINFRAME_URL.exec(url.trim())?.[1];
    if (!id) return null;
    const rawNode = parsed.searchParams.get("node-id");
    const node =
      rawNode && rawNode.length <= MAINFRAME_NODE_MAX_LENGTH && !CONTROL_CHARS.test(rawNode)
        ? rawNode
        : null;
    const appUrl =
      node === null
        ? `mainframe://file/${id}`
        : `mainframe://file/${id}?${new URLSearchParams({ "node-id": node }).toString()}`;
    return {
      key: `mainframe:${id}`,
      kind: "mainframe",
      url: parsed.href,
      appUrl,
      node,
    };
  }
  if (parsed.host === "app.paper.design") {
    const rawPath = PAPER_RAW_PATH.exec(url.trim())?.[1];
    const match = rawPath === undefined ? null : PAPER_PATH.exec(rawPath);
    if (match === null || match[1] === undefined) return null;
    const fileId = match[1];
    const pageId = match[2] ?? "";
    const targetId = match[3];
    const appPath = `paper://file/${fileId}${pageId ? `/${pageId}` : ""}`;
    let appUrl = appPath;
    let node: string | null = null;
    if (targetId !== undefined) {
      appUrl = `${appPath}/${targetId}`;
      node = targetId.startsWith("c-") ? null : targetId;
    } else {
      const queryNode = parsed.searchParams.get("node");
      if (queryNode) {
        if (!PAPER_ID.test(queryNode)) return null;
        appUrl = `${appPath}?node=${encodeURIComponent(queryNode)}`;
        node = queryNode;
      }
    }
    return {
      key: `paper:${fileId}:${pageId}`,
      kind: pageId ? "paper-page" : "paper-file",
      url: parsed.href,
      appUrl,
      node,
    };
  }
  if (parsed.hostname === "magicpath.ai" || parsed.hostname === "www.magicpath.ai") {
    const [section, id] = parsed.pathname.split("/").filter(Boolean);
    if (section === undefined || !MAGICPATH_PATHS.has(section)) return null;
    if (id === undefined || !MAGICPATH_ID.test(id)) return null;
    return {
      key: `magicpath:${id}`,
      kind: "magicpath",
      url: parsed.href,
      appUrl: null,
      node: null,
    };
  }
  return null;
}

interface FoundDesign {
  readonly ref: DesignRef;
  readonly label: string | null;
}

const MARKDOWN_LINK = /\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)/g;
const BARE_URL = /https?:\/\/[^\s<>()[\]"'`|]+/g;
const TRAILING_PUNCTUATION = /[.,;:!?*~]+$/;

function findDesigns(text: string): ReadonlyArray<FoundDesign> {
  const found: FoundDesign[] = [];
  for (const match of text.matchAll(MARKDOWN_LINK)) {
    const ref = parseDesignUrl(match[2]!);
    const label = match[1]!.replaceAll("`", "").trim();
    if (ref) found.push({ ref, label: label && !/^https?:\/\//.test(label) ? label : null });
  }
  for (const match of text.matchAll(BARE_URL)) {
    const ref = parseDesignUrl(match[0].replace(TRAILING_PUNCTUATION, ""));
    if (ref) found.push({ ref, label: null });
  }
  return found;
}

type TurnItem = OrchestrationV2ProjectedTurnItem["item"];

// Items keep their identity until they change, so each message is scanned once.
const designsByItem = new WeakMap<TurnItem, ReadonlyArray<FoundDesign>>();

function designsInItem(item: TurnItem): ReadonlyArray<FoundDesign> {
  if (item.type !== "user_message" && item.type !== "assistant_message") return [];
  // Streaming text can end mid-URL; the finished message is scanned once it lands.
  if (item.textOmitted === true || (item.type === "assistant_message" && item.streaming)) return [];
  let found = designsByItem.get(item);
  if (found === undefined) {
    const at = DateTime.toEpochMillis(item.startedAt ?? item.updatedAt);
    found = at < DESIGN_LINKS_SINCE ? [] : findDesigns(item.text);
    designsByItem.set(item, found);
  }
  return found;
}

export function collectDesignMentions(
  items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
): ReadonlyMap<string, DesignMention> {
  const mentions = new Map<string, { ref: DesignRef; nodes: Set<string>; label: string | null }>();
  for (const { item } of items) {
    for (const { ref, label } of designsInItem(item)) {
      let mention = mentions.get(ref.key);
      if (mention === undefined) {
        mention = { ref, nodes: new Set(), label: null };
        mentions.set(ref.key, mention);
      }
      if (ref.node !== null) mention.nodes.add(ref.node);
      mention.label ??= label;
    }
  }
  return mentions;
}

const isLegacyPaperPageKey = (storedKey: string, ref: DesignRef | null): ref is DesignRef =>
  ref !== null &&
  ref.kind === "paper-page" &&
  storedKey.endsWith(":") &&
  ref.key.startsWith(storedKey);

// New-style Paper page links saved before this parser update lived under the file-only key.
export function normalizeDesignOverrides(overrides: DesignOverrides): DesignOverrides {
  let normalized: Record<string, DesignOverride> | null = null;
  for (const [storedKey, override] of Object.entries(overrides)) {
    if (!override.saved || override.removed || override.url === undefined) continue;
    const parsed = parseDesignUrl(override.url);
    if (!isLegacyPaperPageKey(storedKey, parsed)) continue;
    normalized ??= { ...overrides };
    delete normalized[storedKey];
    const existing = normalized[parsed.key];
    if (existing === undefined) {
      normalized[parsed.key] = override;
    } else if (!existing.removed) {
      normalized[parsed.key] = { ...override, ...existing };
    }
  }
  return normalized ?? overrides;
}

/** Rows are the mentioned and saved designs, less the removed ones. */
export function resolveDesignRows(
  mentions: ReadonlyMap<string, DesignMention>,
  overrides: DesignOverrides,
): ReadonlyArray<DesignRow> {
  const normalized = normalizeDesignOverrides(overrides);
  const rows: DesignRow[] = [];
  const keys = new Set([
    ...mentions.keys(),
    ...Object.keys(normalized).filter((key) => normalized[key]?.saved),
  ]);
  for (const key of keys) {
    const override = normalized[key];
    if (override?.removed) continue;
    const mention = mentions.get(key);
    const savedRef = override?.url === undefined ? null : parseDesignUrl(override.url);
    const ref = savedRef ?? mention?.ref;
    if (ref === undefined || ref.key !== key) continue;
    const nodes = new Set(mention?.nodes);
    if (savedRef?.node) nodes.add(savedRef.node);
    rows.push({
      key,
      kind: ref.kind,
      name: override?.name ?? mention?.label ?? null,
      url: ref.url,
      appUrl: ref.appUrl,
      artboardCount: nodes.size,
    });
  }
  return rows;
}

function withOverride(
  overrides: DesignOverrides,
  key: string,
  update: (previous: DesignOverride) => DesignOverride,
): DesignOverrides {
  const { [key]: previous = {}, ...rest } = normalizeDesignOverrides(overrides);
  const next = update(previous);
  return Object.keys(next).length === 0 ? rest : { ...rest, [key]: next };
}

export function saveDesign(
  overrides: DesignOverrides,
  ref: DesignRef,
  name?: string,
): DesignOverrides {
  return withOverride(overrides, ref.key, ({ removed: _removed, name: previousName, ...rest }) => {
    const nextName = name === undefined ? previousName : name.trim() || undefined;
    return {
      ...rest,
      url: ref.url,
      saved: true,
      ...(nextName === undefined ? {} : { name: nextName }),
    };
  });
}

export function removeDesign(overrides: DesignOverrides, key: string): DesignOverrides {
  return withOverride(overrides, key, ({ saved: _saved, url: _url, ...rest }) => ({
    ...rest,
    removed: true,
  }));
}

/** An empty name restores the default. */
export function renameDesign(
  overrides: DesignOverrides,
  key: string,
  name: string,
): DesignOverrides {
  const trimmed = name.trim();
  return withOverride(overrides, key, ({ name: _name, ...rest }) =>
    trimmed ? { ...rest, name: trimmed } : rest,
  );
}

export function restoreDesign(
  overrides: DesignOverrides,
  key: string,
  previous: DesignOverride | undefined,
): DesignOverrides {
  return withOverride(overrides, key, () => previous ?? {});
}
