import { icons, type IconNode, type Icons } from "lucide";
import { searchIconNames } from "./iconSearch.ts";

const iconsByPascalName: Icons = icons;

function toPascalName(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

function toKebabName(pascalName: string): string {
  return (pascalName.match(/[A-Z][a-z]*|[0-9]+[a-z]*/g) ?? []).join("-").toLowerCase();
}

let cachedNames: ReadonlyArray<string> | undefined;

export function lucideIconNames(): ReadonlyArray<string> {
  cachedNames ??= Object.keys(iconsByPascalName).map(toKebabName);
  return cachedNames;
}

/**
 * Searches all Lucide icon names and deduplicates aliases that share the same IconNode
 * after matching. When `preferredByNode` names a canonical icon (e.g. from curated categories),
 * that name wins over deprecated aliases like `alert-circle` or `check-circle-2`.
 */
export function searchLucideIconNames(
  query: string,
  preferredNames?: ReadonlyArray<string>,
): ReadonlyArray<string> | undefined {
  const raw = searchIconNames(lucideIconNames(), query);
  if (raw === undefined) return undefined;
  let preferredByNode: Map<IconNode, string> | undefined;
  if (preferredNames !== undefined && preferredNames.length > 0) {
    preferredByNode = new Map();
    for (const name of preferredNames) {
      const node = resolveLucideIconNode(name);
      if (node !== null && !preferredByNode.has(node)) {
        preferredByNode.set(node, resolveLucideIconName(name) ?? name);
      }
    }
  }
  const seen = new Set<IconNode>();
  const unique: string[] = [];
  for (const name of raw) {
    const node = resolveLucideIconNode(name);
    if (node === null || seen.has(node)) continue;
    seen.add(node);
    unique.push(preferredByNode?.get(node) ?? name);
  }
  return unique;
}

/** Resolves a kebab-cased Lucide icon name (including deprecated aliases and digit variants). */
export function resolveLucideIconName(name: string): string | null {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;
  const pascal = toPascalName(trimmed);
  if (!Object.hasOwn(iconsByPascalName, pascal)) return null;
  return toKebabName(pascal);
}

/** Returns the Lucide IconNode primitives for a kebab-cased icon name, or null if unknown. */
export function resolveLucideIconNode(name: string): IconNode | null {
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) return null;
  const pascal = toPascalName(trimmed);
  return Object.hasOwn(iconsByPascalName, pascal) ? (iconsByPascalName[pascal] ?? null) : null;
}

/** True when two Lucide icon names resolve to the same artwork (including aliases). */
export function sameLucideIcon(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  if (!left || !right) return false;
  if (left === right) return resolveLucideIconNode(left) !== null;
  const leftNode = resolveLucideIconNode(left);
  return leftNode !== null && leftNode === resolveLucideIconNode(right);
}
