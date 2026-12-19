// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A plain file check that CI and upstream syncs run.
/**
 * Fails when the Up.computer identity or copy regressed to upstream's T3 values, typically after a
 * merge from upstream. After every sync run `node scripts/apply-branding.ts`, then this check, and
 * fix what remains by hand or in scripts/lib/branding-exceptions.ts. See docs/branding.md.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { BRANDING_EXCEPTIONS, type BrandingException } from "./lib/branding-exceptions.ts";
import {
  applyCopyRules,
  BRANDING_REGISTRY,
  exceptionCoversAnyOf,
  findBrandingException,
  findT3Marker,
  findLocaleT3Leftovers,
  isCommentLine,
  isCopyFile,
  isLocaleCatalog,
  isScannedFile,
  isTestFile,
  listTrackedFiles,
  mayHoldT3Marker,
  UPCOMPUTER_POSTHOG_PROJECT_KEY_SHA256,
} from "./lib/branding.ts";

const REQUIRED_FILES = [
  "assets/prod/upcomputer-macos-1024.png",
  "assets/prod/upcomputer-windows.ico",
  "assets/prod/upcomputer-universal-1024.png",
  "assets/dev/upcomputer-blueprint-macos-1024.png",
  "docs/branding.md",
  "docs/operations/upcomputer-connect-setup.md",
] as const;

export function findBrandingProblems(
  repoRoot: string,
  trackedFiles: ReadonlyArray<string> = listTrackedFiles(repoRoot),
): ReadonlyArray<string> {
  const problems: string[] = [];
  const read = (path: string): string | undefined => {
    const absolutePath = NodePath.join(repoRoot, path);
    return NodeFS.existsSync(absolutePath) ? NodeFS.readFileSync(absolutePath, "utf8") : undefined;
  };
  // Submodules and links to folders are tracked too; only regular files are read.
  const readBytes = (path: string): Buffer | undefined => {
    const absolutePath = NodePath.join(repoRoot, path);
    return NodeFS.lstatSync(absolutePath, { throwIfNoEntry: false })?.isFile()
      ? NodeFS.readFileSync(absolutePath)
      : undefined;
  };

  for (const entry of BRANDING_REGISTRY) {
    const text = read(entry.path);
    if (text === undefined) {
      problems.push(`${entry.path}: file is missing`);
      continue;
    }
    for (const required of entry.requires ?? []) {
      if (!text.includes(required)) problems.push(`${entry.path}: missing ${required}`);
    }
    for (const forbidden of entry.forbids ?? []) {
      if (text.includes(forbidden)) problems.push(`${entry.path}: contains upstream ${forbidden}`);
    }
  }

  for (const path of REQUIRED_FILES) {
    if (!NodeFS.existsSync(NodePath.join(repoRoot, path))) {
      problems.push(`${path}: file is missing`);
    }
  }

  const analytics = read("apps/server/src/telemetry/AnalyticsService.ts") ?? "";
  const posthogKey = /UPCOMPUTER_POSTHOG_PROJECT_KEY = "([^"]+)"/.exec(analytics)?.[1] ?? "";
  if (
    NodeCrypto.createHash("sha256").update(posthogKey).digest("hex") !==
    UPCOMPUTER_POSTHOG_PROJECT_KEY_SHA256
  ) {
    problems.push(
      "apps/server/src/telemetry/AnalyticsService.ts: the PostHog key is not V1's Up.computer project key",
    );
  }

  // Strict by default: every tracked text file, with exceptions only from
  // scripts/lib/branding-exceptions.ts.
  const usedExceptions = new Set<BrandingException>();
  const excused = (path: string, line: string): boolean => {
    const exception = findBrandingException(path, line);
    if (exception) usedExceptions.add(exception);
    return exception !== undefined;
  };
  for (const path of trackedFiles.filter(isScannedFile)) {
    const bytes = readBytes(path);
    if (bytes === undefined || bytes.subarray(0, 8000).includes(0)) continue;
    const text = bytes.toString("utf8");
    const copyFile = isCopyFile(path);
    if (!copyFile && !mayHoldT3Marker(path, text)) continue;
    const strict = !isTestFile(path);
    text.split("\n").forEach((line, index) => {
      if (copyFile && applyCopyRules(line, path) !== line) {
        if (!excused(path, line)) {
          problems.push(`${path}:${index + 1}: T3 copy; run node scripts/apply-branding.ts`);
        }
        return;
      }
      if (!strict || isCommentLine(path, line)) return;
      const marker = findT3Marker(path, line);
      if (marker !== undefined && !excused(path, line)) {
        problems.push(
          `${path}:${index + 1}: T3 text ${JSON.stringify(marker)}; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
        );
      }
    });
  }
  for (const exception of BRANDING_EXCEPTIONS) {
    if (!usedExceptions.has(exception) && exceptionCoversAnyOf(exception, trackedFiles)) {
      problems.push(
        `${exception.path}: the exception${exception.line ? ` for ${exception.line}` : ""} no longer matches anything; remove it from scripts/lib/branding-exceptions.ts`,
      );
    }
  }

  for (const path of trackedFiles.filter(isLocaleCatalog)) {
    const text = read(path);
    const english = read(NodePath.posix.join(NodePath.posix.dirname(path), "en.json"));
    if (text === undefined || english === undefined) continue;
    for (const key of findLocaleT3Leftovers(JSON.parse(text), JSON.parse(english))) {
      problems.push(`${path}: "${key}" says T3 more often than English; translate it by hand`);
    }
  }

  return problems;
}

if (import.meta.main) {
  const repoRoot = NodePath.dirname(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)));
  const problems = findBrandingProblems(repoRoot);
  if (problems.length > 0) {
    console.error(`check-branding: ${problems.length} problem(s). See docs/branding.md.`);
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  } else {
    const todo = BRANDING_EXCEPTIONS.filter((exception) => exception.todo).length;
    console.log(
      `check-branding: the Up.computer identity and copy are intact (${BRANDING_EXCEPTIONS.length} exceptions, ${todo} marked TODO).`,
    );
  }
}
