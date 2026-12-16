// @effect-diagnostics nodeBuiltinImport:off - Tests run the file check against real and temporary trees.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { findBrandingProblems } from "./check-branding.ts";
import { isCopyFile, rebrandText } from "./lib/branding.ts";

const repoRoot = NodePath.dirname(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)));
const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
});

describe("check-branding", () => {
  it("finds the Up.computer identity and copy intact in this tree", () => {
    expect(findBrandingProblems(repoRoot)).toEqual([]);
  });

  it("reports an identity that regressed to the upstream value", () => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "upc-branding-"));
    temporaryDirectories.push(root);
    NodeFS.mkdirSync(NodePath.join(root, "apps/desktop"), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "apps/desktop/package.json"),
      '{ "productName": "T3 Code (Alpha)" }\n',
    );

    NodeFS.mkdirSync(NodePath.join(root, "apps/server/src/cli"), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "apps/server/src/cli/service.ts"),
      'const next = "Run `t3 service install`.";\n',
    );

    const problems = findBrandingProblems(root, [
      "apps/desktop/package.json",
      "apps/server/src/cli/service.ts",
    ]);
    expect(problems).toContain(
      'apps/desktop/package.json: missing "productName": "Up.computer (Alpha)"',
    );
    expect(problems).toContain(
      "apps/server/src/cli/service.ts:1: T3 copy; run node scripts/apply-branding.ts",
    );
  });

  it("reports upstream's addresses and links in the relay's account email", () => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "upc-branding-"));
    temporaryDirectories.push(root);
    NodeFS.mkdirSync(NodePath.join(root, "infra/relay/src/accounts"), { recursive: true });
    NodeFS.writeFileSync(
      NodePath.join(root, "infra/relay/src/accounts/AccountEmails.ts"),
      'export const ACCOUNT_EMAIL_REPLY_TO = "privacy@t3.tools";\n',
    );

    expect(findBrandingProblems(root, ["infra/relay/src/accounts/AccountEmails.ts"])).toContain(
      "infra/relay/src/accounts/AccountEmails.ts:1: T3 copy; run node scripts/apply-branding.ts",
    );
  });

  it("reports translations that say T3 where English says Up.computer, but not T3 Chat", () => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "upc-branding-"));
    temporaryDirectories.push(root);
    const catalogs = NodePath.join(root, "apps/web/src/i18n/translations");
    NodeFS.mkdirSync(catalogs, { recursive: true });
    const write = (locale: string, messages: Record<string, unknown>) =>
      NodeFS.writeFileSync(NodePath.join(catalogs, `${locale}.json`), JSON.stringify(messages));
    write("en", {
      team: "Send this report to the Up.computer team?",
      chat: "Could not read linked T3 Chat account.",
      tunnels: "Link a paid T3 Chat account for more UpComputer Connect tunnels.",
      keywords: "remote tunnels limit t3 chat",
      thread: [["status", "select", { completed: "Started an Up.computer thread" }]],
      home: "Set T3CODE_HOME to move the Up.computer home.",
    });
    write("de", {
      team: "Diesen Bericht an das T3-Team senden?",
      chat: "Das verknüpfte T3-Chat-Konto konnte nicht gelesen werden.",
      tunnels: "Verknüpfe ein T3-Chat-Konto für mehr T3-Connect-Tunnel.",
      keywords: "Tunnel Limit T3 Chat",
      thread: [["status", "select", { completed: "T3-Thread gestartet" }]],
      home: "Setze T3CODE_HOME, um den Up.computer-Home-Ordner zu verschieben.",
    });
    write("fr", { team: "Envoyer ce rapport à l'équipe T3 ?", chat: "Compte T3 Chat illisible." });
    write("ko", { team: "이 보고서를 T3 팀에 보낼까요?", keywords: "터널 한도 T3 Chat" });

    const paths = ["en", "de", "fr", "ko"].map(
      (locale) => `apps/web/src/i18n/translations/${locale}.json`,
    );
    const leftovers = findBrandingProblems(root, paths).filter((problem) =>
      problem.startsWith("apps/web/src/i18n/"),
    );
    expect(leftovers).toEqual([
      'apps/web/src/i18n/translations/de.json: "team" says T3 more often than English; translate it by hand',
      'apps/web/src/i18n/translations/de.json: "tunnels" says T3 more often than English; translate it by hand',
      'apps/web/src/i18n/translations/de.json: "thread" says T3 more often than English; translate it by hand',
      'apps/web/src/i18n/translations/fr.json: "team" says T3 more often than English; translate it by hand',
      'apps/web/src/i18n/translations/ko.json: "team" says T3 more often than English; translate it by hand',
    ]);
  });

  it("reports desktop translations that say T3 more often than English, next to a t3 command", () => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "upc-branding-"));
    temporaryDirectories.push(root);
    const catalogs = NodePath.join(root, "apps/desktop/src/i18n/translations");
    NodeFS.mkdirSync(catalogs, { recursive: true });
    const write = (locale: string, messages: Record<string, unknown>) =>
      NodeFS.writeFileSync(NodePath.join(catalogs, `${locale}.json`), JSON.stringify(messages));
    write("en", {
      home: "This Up.computer home is unavailable",
      command: "Use `npx t3@latest` with the service's Up.computer home.",
      tools: "Use at your own risk. T3 Tools' liability is limited.",
    });
    write("de", {
      home: "Dieses T3-Home ist nicht verfügbar",
      command: "Verwende `npx t3@latest` mit dem T3-Home des Dienstes.",
      tools: "Nutzung auf eigenes Risiko. Die Haftung von T3 Tools ist beschränkt.",
    });
    write("sv", {
      home: "Den här Up.computer-hemkatalogen är inte tillgänglig",
      command: "Använd `npx t3@latest` med tjänstens Up.computer-hemkatalog.",
    });

    const paths = ["en", "de", "sv"].map(
      (locale) => `apps/desktop/src/i18n/translations/${locale}.json`,
    );
    const leftovers = findBrandingProblems(root, paths).filter((problem) =>
      problem.startsWith("apps/desktop/src/i18n/"),
    );
    expect(leftovers).toEqual([
      'apps/desktop/src/i18n/translations/de.json: "home" says T3 more often than English; translate it by hand',
      'apps/desktop/src/i18n/translations/de.json: "command" says T3 more often than English; translate it by hand',
    ]);
  });
});

describe("apply-branding rules", () => {
  it("rewrites copy but keeps comments and protocol identity", () => {
    const source = [
      "// T3 Code owns this comment.",
      'const title = "Restart T3 Code to finish.";',
      'const label = "Open a T3 Code terminal";',
      'const connect = "Sign in to T3 Connect";',
      'const hint = "Run `t3 up --lan`, then `t3 update`.";',
      'const heading = "T3 system footprint: not a child of the T3 Server";',
      'const CODEX_CLIENT_NAME = "T3 Code";',
    ].join("\n");

    expect(rebrandText(source, "apps/server/src/provider/CodexProvider.ts")).toBe(
      [
        "// T3 Code owns this comment.",
        'const title = "Restart Up.computer to finish.";',
        'const label = "Open an Up.computer terminal";',
        'const connect = "Sign in to UpComputer Connect";',
        'const hint = "Run `up remote --lan`, then `up update`.";',
        'const heading = "Up.computer system footprint: not a child of the Up.computer server";',
        'const CODEX_CLIENT_NAME = "T3 Code";',
      ].join("\n"),
    );
    // The MCP server introduces itself to agents, so its name is copy.
    expect(rebrandText('  name: "T3 Code",', "apps/server/src/mcp/McpHttpServer.ts")).toBe(
      '  name: "Up.computer",',
    );
    expect(
      rebrandText("msg`T3 requests zero data retention.`", "packages/shared/src/speechCopy.ts"),
    ).toBe("msg`Up.computer requests zero data retention.`");
  });

  it("names the CLI `up` in command hints, but not upstream's package, MCP server or files", () => {
    const source = [
      'const usage = "Use \\"t3 --help\\" or \\"t3 ./my-project\\"; run `sudo t3 browser setup`.";',
      'const examples = [{ command: "t3 status --json" }];',
      'const upstream = "npx t3 pair, pnpm dlx t3 serve, t3@nightly, bin/t3 serve, t3.exe";',
      'const mcp = "codex mcp add t3 --url https://host/mcp";',
      'const prose = "Remove t3 from this machine?";',
    ].join("\n");

    expect(rebrandText(source, "apps/web/src/example.ts")).toBe(
      [
        'const usage = "Use \\"up --help\\" or \\"up ./my-project\\"; run `sudo up browser setup`.";',
        'const examples = [{ command: "up status --json" }];',
        'const upstream = "npx t3 pair, pnpm dlx t3 serve, t3@nightly, bin/t3 serve, t3.exe";',
        'const mcp = "codex mcp add t3 --url https://host/mcp";',
        'const prose = "Remove t3 from this machine?";',
      ].join("\n"),
    );
    // The CLI's own prose names the program, but its identifiers and tests stay upstream's.
    expect(
      rebrandText(
        'const text = `t3 is already on ${version}.`; const manifest = { t3: "./bin/t3.mjs" }; if (name === "t3") {}',
        "apps/server/src/cli/update.ts",
      ),
    ).toBe(
      'const text = `up is already on ${version}.`; const manifest = { t3: "./bin/t3.mjs" }; if (name === "t3") {}',
    );
    expect(rebrandText('it("t3 is not on PATH")', "apps/server/src/cli/update.test.ts")).toBe(
      'it("t3 is not on PATH")',
    );
    expect(
      rebrandText(
        'const help = "Data directory (equivalent to T3CODE_HOME). Or set T3CODE_PORT."; const note = "T3CODE_HOST=1 in service.env";',
        "apps/server/src/cli/config.ts",
      ),
    ).toBe(
      'const help = "Data directory (equivalent to UPCOMPUTER_HOME). Or set UPCOMPUTER_PORT."; const note = "T3CODE_HOST=1 in service.env";',
    );
    // T3 alone is the app in the CLI's prose; T3 Chat, env names and identifiers stay.
    expect(
      rebrandText(
        'const text = "Start T3, then sign in with your T3 account for T3\'s browser. Link T3 Chat with T3CODE_HOME."; const home = resolveWorktreeT3Home(); const env = "T3_UNINSTALL_RUNTIME";',
        "apps/server/src/cli/connect.ts",
      ),
    ).toBe(
      'const text = "Start Up.computer, then sign in with your Up.computer account for Up.computer\'s browser. Link T3 Chat with T3CODE_HOME."; const home = resolveWorktreeT3Home(); const env = "T3_UNINSTALL_RUNTIME";',
    );
  });

  it("names the app where the mobile app says T3 alone, but not monograms", () => {
    const source =
      'const a = gt("T3 Account"); const b = "Open T3 to refresh"; const c = `${n} more in T3`; const d = ["t3code", "T3", "teal"]; const e = "Link T3 Chat"; const f = msg("Open {app}", { app: "T3" });';
    expect(rebrandText(source, "apps/mobile/src/widgets/SubscriptionUsage.tsx")).toBe(
      'const a = gt("Up.computer Account"); const b = "Open Up.computer to refresh"; const c = `${n} more in Up.computer`; const d = ["t3code", "T3", "teal"]; const e = "Link T3 Chat"; const f = msg("Open {app}", { app: "Up.computer" });',
    );
    expect(isCopyFile("apps/mobile/src/widgets/SubscriptionUsage.tsx")).toBe(true);
    expect(isCopyFile("apps/mobile/src/widgets/SubscriptionUsage.android.tsx")).toBe(true);
  });

  it("names the app at the start of the mobile app's GT messages, but not other templates", () => {
    const path = "apps/mobile/src/features/settings/SettingsRouteScreen.tsx";
    const source =
      'const a = gt`T3 Account`; const b = msg({ context: "noun" })`T3 home`; const c = part`T3`; const d = `T3 ${x}`; const e = gt`T3 Chat`; const f = gt`T3CODE_HOME`;';
    expect(rebrandText(source, path)).toBe(
      'const a = gt`Up.computer Account`; const b = msg({ context: "noun" })`Up.computer home`; const c = part`Up.computer`; const d = `T3 ${x}`; const e = gt`T3 Chat`; const f = gt`T3CODE_HOME`;',
    );
  });

  it("rebrands the app's native strings but keeps T3 alone in native logs", () => {
    const kotlin = "apps/mobile/modules/t3-native-controls/android/src/main/java/A.kt";
    expect(isCopyFile(kotlin)).toBe(true);
    expect(isCopyFile("apps/mobile/modules/t3-native-controls/ios/A.swift")).toBe(true);
    expect(isCopyFile("apps/mobile/modules/t3-source-text/UPSTREAM.md")).toBe(false);
    expect(
      rebrandText(
        'put(PATH, "Pictures/T3 Code"); beginBackgroundTask(withName: "T3 grace")',
        kotlin,
      ),
    ).toBe('put(PATH, "Pictures/Up.computer"); beginBackgroundTask(withName: "T3 grace")');
  });

  it("rewrites the HTML render tool copy", () => {
    expect(
      rebrandText(
        'const text = "T3 fits the frame. T3 is still installing its browser in T3\'s home directory. The gateway sent an answer T3 could not read.";',
      ),
    ).toBe(
      'const text = "Up.computer fits the frame. Up.computer is still installing its browser in Up.computer\'s home directory. The gateway sent an answer Up.computer could not read.";',
    );
  });

  it("rewrites user docs: names, home, hosted app and the up command", () => {
    const doc = [
      "Run `t3 serve` or `npx t3 pair` on a T3 server; T3's data lives in `~/.t3/userdata`.",
      "Open app.t3.codes, sign in to T3 Connect, and keep `T3CODE_HOME` and `@t3tools/web`.",
      "t3 thread list",
      "id=$(t3 thread start .)",
      "sudo t3 browser setup",
      "t3 up --lan",
      "Run `t3 up` here, then `t3 update`.",
    ].join("\n");
    const rebranded = rebrandText(doc, "docs/user/example.md");
    expect(rebranded).toBe(
      [
        "Run `up serve` or `up pair` on an Up.computer server; Up.computer's data lives in `~/.upcomputer/userdata`.",
        "Open app.up.computer, sign in to UpComputer Connect, and keep `T3CODE_HOME` and `@t3tools/web`.",
        "up thread list",
        "id=$(up thread start .)",
        "sudo up browser setup",
        "up remote --lan",
        "Run `up remote` here, then `up update`.",
      ].join("\n"),
    );
    expect(rebrandText(rebranded, "docs/user/example.md")).toBe(rebranded);
  });

  it("points the relay's copy at our inbox and site, but leaves the rest of the relay", () => {
    const email = "infra/relay/src/accounts/AccountEmails.ts";
    expect(isCopyFile(email)).toBe(true);
    expect(isCopyFile("infra/relay/src/agentActivity/ApnsClient.ts")).toBe(true);
    expect(isCopyFile("infra/relay/src/monitoring.ts")).toBe(false);
    const line =
      'Write to privacy@t3.tools. See https://t3.codes/privacy-policy, <img src="https://relay.t3.codes/icon.png" />';
    const rebranded = rebrandText(line, email);
    expect(rebranded).toBe(
      'Write to support@up.computer. See https://up.computer/privacy-policy, <img src="https://relay.up.computer/icon.png" />',
    );
    expect(rebrandText(rebranded, email)).toBe(rebranded);
    expect(rebrandText(line, "apps/server/src/example.ts")).toBe(line);
  });

  it("is idempotent", () => {
    const once = rebrandText('const text = "Read a T3 thread in T3 Code";');
    expect(rebrandText(once)).toBe(once);
    expect(once).toBe('const text = "Read an Up.computer thread in Up.computer";');
  });
});
