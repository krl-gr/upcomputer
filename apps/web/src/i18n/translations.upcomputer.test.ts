// oxlint-disable effecttsgo/node-builtin-import -- reads the catalogs gt writes, as the app loads them.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from "./locales";

type Catalog = Readonly<Record<string, unknown>>;

const directory = NodePath.join(import.meta.dirname, "translations");
const readCatalog = (locale: string): Catalog =>
  JSON.parse(NodeFS.readFileSync(NodePath.join(directory, `${locale}.json`), "utf8"));

/**
 * Variables an entry shows: `["name"]`, a plural's `0` (its count), and each JSX or `<Var>`
 * object's index. A plural or select only picks a case, and a locale may not need it.
 */
function variables(
  entry: unknown,
  names = new Set<string>(),
  count?: string,
): ReadonlyArray<string> {
  if (entry === 0 && count !== undefined) {
    names.add(count);
  } else if (Array.isArray(entry)) {
    const [head, kind, cases] = entry;
    if (entry.length === 1 && typeof head === "string") {
      names.add(head);
    } else if (typeof head === "string" && ARGUMENT_KINDS.has(kind) && isRecord(cases)) {
      // A case is a list of parts, so a lone string such as ["Jede Minute"] is text.
      for (const branch of Object.values(cases)) {
        for (const part of Array.isArray(branch) ? branch : [branch]) variables(part, names, head);
      }
    } else {
      for (const part of entry) variables(part, names, count);
    }
  } else if (isRecord(entry)) {
    if (typeof entry.i === "number") names.add(`#${entry.i}`);
    variables(entry.c, names, count);
    variables(entry.d, names, count);
  }
  return [...names].toSorted();
}

const ARGUMENT_KINDS = new Set<unknown>(["plural", "select", "selectordinal"]);
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const source = readCatalog(DEFAULT_LOCALE);
const translated = SUPPORTED_LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

describe("translation catalogs", () => {
  it.each(translated)("%s has every English key and no others", (locale) => {
    expect(Object.keys(readCatalog(locale)).toSorted()).toEqual(Object.keys(source).toSorted());
  });

  it.each(translated)("%s keeps each entry's variables", (locale) => {
    const catalog = readCatalog(locale);
    const mismatched = Object.keys(source).filter(
      (key) =>
        catalog[key] !== undefined &&
        variables(catalog[key]).join() !== variables(source[key]!).join(),
    );
    expect(mismatched).toEqual([]);
  });

  it.each(SUPPORTED_LOCALES)("%s has no em dashes", (locale) => {
    const withDash = Object.entries(readCatalog(locale))
      .filter(([, entry]) => JSON.stringify(entry).includes("—"))
      .map(([key]) => key);
    expect(withDash).toEqual([]);
  });
});
