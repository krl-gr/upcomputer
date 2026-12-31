// oxlint-disable effecttsgo/node-builtin-import -- Vite plugins run outside the Effect runtime.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type { Plugin } from "vite-plus";

import { UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER } from "@t3tools/shared/upcomputerIdentity";

const AASA_REQUEST_PATHS = new Set([
  "/.well-known/apple-app-site-association",
  "/.well-known/apple-app-site-association.json",
]);
const AASA_RELATIVE_PATH = NodePath.join(".well-known", "apple-app-site-association.json");
const APPLE_TEAM_ID_PATTERN = /^[A-Z0-9]{10}$/;

const UPCOMPUTER_IOS_BUNDLE_IDENTIFIERS = [
  UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER,
  `${UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER}.preview`,
  `${UPCOMPUTER_MOBILE_BUNDLE_IDENTIFIER}.dev`,
] as const;

interface AppleAppSiteAssociationDetail {
  readonly appIDs?: ReadonlyArray<string>;
  readonly components?: ReadonlyArray<Record<string, unknown>>;
  readonly [key: string]: unknown;
}

interface AppleAppSiteAssociation {
  readonly applinks?: {
    readonly details?: ReadonlyArray<AppleAppSiteAssociationDetail>;
    readonly [key: string]: unknown;
  };
  readonly [key: string]: unknown;
}

function normalizeAppleTeamId(iosTeamId: string | undefined): string | undefined {
  const trimmed = iosTeamId?.trim();
  if (!trimmed) return undefined;
  if (!APPLE_TEAM_ID_PATTERN.test(trimmed)) {
    throw new Error(
      `T3CODE_IOS_TEAM_ID must be a 10-character Apple Team ID (got ${JSON.stringify(trimmed)}).`,
    );
  }
  return trimmed;
}

export function buildAppleAppSiteAssociation(
  baseJson: string,
  iosTeamId: string | undefined,
): string {
  const teamId = normalizeAppleTeamId(iosTeamId);
  if (!teamId) return baseJson;

  const parsed = JSON.parse(baseJson) as AppleAppSiteAssociation;
  const details = parsed.applinks?.details;
  if (!Array.isArray(details)) {
    throw new Error("apple-app-site-association.json is missing applinks.details.");
  }

  const upcomputerAppIds = UPCOMPUTER_IOS_BUNDLE_IDENTIFIERS.map(
    (bundleId) => `${teamId}.${bundleId}`,
  );
  let matchedThreadsDetail = false;
  const nextDetails = details.map((detail) => {
    const handlesThreads =
      Array.isArray(detail.components) &&
      detail.components.some(
        (component: Record<string, unknown>) => component["/"] === "/threads/*",
      );
    if (!handlesThreads) return detail;
    matchedThreadsDetail = true;
    const existing = Array.isArray(detail.appIDs) ? detail.appIDs : [];
    const merged = [...existing];
    for (const appId of upcomputerAppIds) {
      if (!merged.includes(appId)) merged.push(appId);
    }
    return { ...detail, appIDs: merged };
  });

  if (!matchedThreadsDetail) {
    throw new Error("apple-app-site-association.json has no /threads/* applinks detail.");
  }

  return `${JSON.stringify(
    {
      ...parsed,
      applinks: {
        ...parsed.applinks,
        details: nextDetails,
      },
    },
    null,
    2,
  )}\n`;
}

export function appleAppSiteAssociationPlugin(iosTeamId: string | undefined): Plugin {
  const teamId = normalizeAppleTeamId(iosTeamId);
  let publicDir = "";
  let outDir = "";
  let shouldWritePublicAssets = true;

  const renderAssociation = (): string => {
    const sourcePath = NodePath.join(publicDir, AASA_RELATIVE_PATH);
    const baseJson = NodeFS.readFileSync(sourcePath, "utf8");
    return buildAppleAppSiteAssociation(baseJson, teamId);
  };

  return {
    name: "t3code:apple-app-site-association",
    configResolved(config) {
      publicDir = config.publicDir;
      outDir = NodePath.resolve(config.root, config.build.outDir);
      shouldWritePublicAssets =
        config.build.copyPublicDir !== false && config.build.write !== false;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!publicDir || (req.method !== "GET" && req.method !== "HEAD")) return next();
        const pathname = (req.url ?? "/").split("?")[0] ?? "/";
        if (!AASA_REQUEST_PATHS.has(pathname)) return next();
        const body = renderAssociation();
        res.statusCode = 200;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Content-Length", String(Buffer.byteLength(body, "utf8")));
        res.setHeader("Cache-Control", "no-cache");
        res.end(req.method === "HEAD" ? undefined : body);
      });
    },
    writeBundle(outputOptions) {
      if (!teamId || !publicDir || !shouldWritePublicAssets) return;
      const targetRoot = outputOptions.dir ?? outDir;
      if (!targetRoot) return;
      const targetPath = NodePath.join(targetRoot, AASA_RELATIVE_PATH);
      NodeFS.mkdirSync(NodePath.dirname(targetPath), { recursive: true });
      NodeFS.writeFileSync(targetPath, renderAssociation(), "utf8");
    },
  };
}
