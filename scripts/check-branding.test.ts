// oxlint-disable effecttsgo/node-builtin-import -- Tests run the file check against real and temporary trees.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { findBrandingProblems } from "./check-branding.ts";
import { BRANDING_EXCEPTIONS } from "./lib/branding-exceptions.ts";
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
      keywords: "managed tunnel cloud other devices remote tunnels limit t3 chat",
      thread: [["status", "select", { completed: "Started an Up.computer thread" }]],
      home: "Set T3CODE_HOME to move the Up.computer home.",
      "516d7b82d1b587a9": "Import from T3 Code",
    });
    write("de", {
      team: "Diesen Bericht an das T3-Team senden?",
      chat: "Das verknüpfte T3-Chat-Konto konnte nicht gelesen werden.",
      tunnels: "Verknüpfe ein T3-Chat-Konto für mehr T3-Connect-Tunnel.",
      keywords: "Tunnel Limit T3 Chat",
      thread: [["status", "select", { completed: "T3-Thread gestartet" }]],
      home: "Setze T3CODE_HOME, um den Up.computer-Home-Ordner zu verschieben.",
    });
    write("fr", {
      team: "Envoyer ce rapport à l'équipe T3 ?",
      chat: "Compte T3 Chat illisible.",
      "516d7b82d1b587a9": "Importer depuis T3 Code",
    });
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
    });
    write("de", {
      home: "Dieses T3-Home ist nicht verfügbar",
      command: "Verwende `npx t3@latest` mit dem T3-Home des Dienstes.",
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

describe("check-branding strict scan", () => {
  const writeTree = (files: Record<string, string>) => {
    const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "upc-branding-"));
    temporaryDirectories.push(root);
    for (const [path, text] of Object.entries(files)) {
      NodeFS.mkdirSync(NodePath.dirname(NodePath.join(root, path)), { recursive: true });
      NodeFS.writeFileSync(NodePath.join(root, path), text);
    }
    return { root, paths: Object.keys(files) };
  };
  const scan = (files: Record<string, string>) => {
    const { root, paths } = writeTree(files);
    return findBrandingProblems(root, paths).filter((problem) =>
      paths.some((path) => problem.startsWith(`${path}:`) || problem.startsWith(`${path} `)),
    );
  };

  it("reports T3 text in any folder, but not in comments or tests", () => {
    expect(
      scan({
        "tools/sync-helper/index.ts": [
          "// T3 Code wrote this helper.",
          'const download = "https://t3.codes/download";',
          'const issues = "https://github.com/pingdotgg/t3code/issues";',
          'const home = "~/.codex-t3/personal";',
          'const logs = path.join(library, "T3Code", LOG_FILE);',
          "const job = new T3CodeImport();",
        ].join("\n"),
        "tools/sync-helper/index.test.ts": 'expect(title).toBe("T3 Code");\n',
        "tools/sync-helper/README.md": "Ask T3's MCP gateway.\n",
      }),
    ).toEqual([
      'tools/sync-helper/index.ts:2: T3 text "t3.codes"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'tools/sync-helper/index.ts:3: T3 text "pingdotgg/t3code"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'tools/sync-helper/index.ts:4: T3 text "~/.codex-t3"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'tools/sync-helper/index.ts:5: T3 text "T3Code"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'tools/sync-helper/README.md:1: T3 text "T3\'s"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("reports upstream's GitHub org in shipped source, also apart from its repo", () => {
    expect(
      scan({
        "apps/desktop/src/updates/feed.ts": [
          "// Upstream's feed is pingdotgg/t3code.",
          'const official = feed.owner === "pingdotgg" && feed.repo === "t3code";',
        ].join("\n"),
        "apps/desktop/src/updates/feed.test.ts": 'const owner = "pingdotgg";\n',
        "scripts/sync-upstream.ts": 'const remote = "pingdotgg";\n',
      }),
    ).toEqual([
      'apps/desktop/src/updates/feed.ts:2: T3 text "pingdotgg"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("reports T3 alone as a tag or monogram in the clients, not in names", () => {
    expect(
      scan({
        "apps/web/src/components/DiskTag.tsx": [
          '<span className="tag">T3</span>',
          'const icon = { kind: "monogram", text: "T3" };',
          "const home = env.T3CODE_HOME;",
        ].join("\n"),
      }),
    ).toEqual([
      'apps/web/src/components/DiskTag.tsx:1: T3 text ">T3<"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'apps/web/src/components/DiskTag.tsx:2: T3 text "\\"T3\\""; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("reports T3 as a word in server, desktop and package code, but not in names or comments", () => {
    expect(
      scan({
        "apps/server/src/provider/signInPage.ts": [
          "const page = `<main>",
          '<div class="brand"><strong>T3</strong> Code</div>`;',
          'const notice = "T3 could not confirm bypass permissions.";',
          "const home = env.T3CODE_HOME; // T3 owns it",
          "const id = resolveT3Home(T3_HOME);",
        ].join("\n"),
        "packages/client-runtime/src/work-log/rows.ts":
          'const key = "List\\nListed\\nT3 threads";\n',
        "apps/server/src/workflows/WorkflowRuntime.ts":
          'const hint = "Call T3.workflow at the top of the file.";\n',
        "apps/web/src/lib/themes.ts": 'const example = "Sort by T3 score";\n',
      }),
    ).toEqual([
      'apps/server/src/provider/signInPage.ts:2: T3 text "T3 Code"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'apps/server/src/provider/signInPage.ts:3: T3 text "T3"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'packages/client-runtime/src/work-log/rows.ts:1: T3 text "T3"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("reports upstream's npm package as a command in shipped source", () => {
    expect(
      scan({
        "packages/client-runtime/src/preview/setup.ts": [
          "// Upstream runs npx t3 here.",
          'const command = "sudo npx t3 browser setup";',
          "const pair = `npx -y t3@${version} pair`;",
        ].join("\n"),
        "scripts/try-upstream.ts": 'const command = "npx t3 serve";\n',
      }),
    ).toEqual([
      'packages/client-runtime/src/preview/setup.ts:2: T3 text "npx t3"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'packages/client-runtime/src/preview/setup.ts:3: T3 text "npx -y t3"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("reports upstream's npm package behind a variable, its GitHub app, artwork and domain", () => {
    expect(
      scan({
        "apps/web/src/lib/updateCommand.ts": [
          "// Upstream copies `${runner} t3@${version}`.",
          "const run = `${runner} t3@${version}`;",
          "const install = `npm install --prefix ${quote(prefix)} t3@${version}`;",
          'import icon from "../../../../assets/prod/t3-black-web-apple-touch-180.png";',
        ].join("\n"),
        "packages/source-control-example/src/definition.ts": [
          'const installUrl = "https://github.com/apps/t3-code-for-github/installations/new";',
          'const demo = "https://studio.t3.sh"; const runner = "run-t3.sh";',
        ].join("\n"),
        "packages/ssh-example/src/runner.ts": 'const file = "$STATE_DIR/run-t3.sh";\n',
      }),
    ).toEqual(
      [
        'apps/web/src/lib/updateCommand.ts:2: T3 text "t3@"',
        'apps/web/src/lib/updateCommand.ts:3: T3 text "t3@"',
        'apps/web/src/lib/updateCommand.ts:4: T3 text "t3-black-web-apple-touch-180.png"',
        'packages/source-control-example/src/definition.ts:1: T3 text "t3-code-for-github"',
        'packages/source-control-example/src/definition.ts:2: T3 text "t3.sh"',
      ].map(
        (problem) => `${problem}; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
      ),
    );
  });

  it("reports an npm install of upstream's package instead of rewriting it", () => {
    const path = "apps/web/src/lib/updateCommand.ts";
    const source = [
      "const command = `npm install --global t3@${version}`;",
      'const args = ["install", "--global", `t3@${version}`];',
      "const notice = `Reconnected on t3@${version}.`;",
    ].join("\n");
    const rebranded = rebrandText(source, path);
    expect(rebranded).toBe(
      source.replace("Reconnected on t3@${version}", "Reconnected on Up.computer ${version}"),
    );
    expect(scan({ [path]: rebranded })).toEqual(
      [1, 2].map(
        (line) =>
          `${path}:${line}: T3 text "t3@"; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
      ),
    );
  });

  it("reports a quoted T3CODE_HOME that a word follows, not one that code reads", () => {
    expect(
      scan({
        "apps/server/src/project/homes.ts": [
          "const error = `Check that \\`T3CODE_HOME\\` names a folder you can write to.`;",
          "const hint = 'Change `T3CODE_HOME` and restart.';",
          "const note = \"'T3CODE_HOME' points at a file.\";",
          'if ("T3CODE_HOME" in process.env) use("T3CODE_HOME" as const);',
          'const home = env["T3CODE_HOME"] ?? fallback;',
        ].join("\n"),
      }),
    ).toEqual(
      [1, 2, 3].map(
        (line) =>
          `apps/server/src/project/homes.ts:${line}: T3 text "T3CODE_HOME"; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
      ),
    );
  });

  it("reports T3CODE_HOME in the server's messages, not where code reads or sets it", () => {
    expect(
      scan({
        "apps/server/src/project/homes.ts": [
          'const error = "Otherwise point T3CODE_HOME (or --base-dir) at another folder.";',
          "const home = `Move the folder that T3CODE_HOME names.`;",
          "const base = options.baseDir ?? process.env.T3CODE_HOME;",
          "if (env.T3CODE_HOME !== undefined) unit.push(`T3CODE_HOME=${base}`); // T3CODE_HOME wins",
          'const names = ["T3CODE_HOME", "T3CODE_PORT"];',
        ].join("\n"),
      }),
    ).toEqual(
      [1, 2].map(
        (line) =>
          `apps/server/src/project/homes.ts:${line}: T3 text "T3CODE_HOME"; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
      ),
    );
  });

  it("reports `a Up.computer` and `a UpComputer`, also in the user docs' drawings", () => {
    expect(
      scan({
        "docs/user/images/map.svg": "<desc>Clients connect to a Up.computer server.</desc>\n",
        "docs/user/connect.md": "A UpComputer Connect link has four stages.\n",
        "docs/internals/map.svg": "<desc>Clients connect to a Up.computer server.</desc>\n",
      }),
    ).toEqual([
      "docs/user/images/map.svg:1: T3 copy; run node scripts/apply-branding.ts",
      "docs/user/connect.md:1: T3 copy; run node scripts/apply-branding.ts",
    ]);
  });

  it("reports T3, t3, t3code and T3CODE_HOME in the clients' English catalogs, not t3.json", () => {
    expect(
      scan({
        "apps/web/src/i18n/translations/en.json": [
          "{",
          '  "a": ["Searched T3 tools ", ["count"], " times"],',
          '  "b": "Set a separate T3CODE_HOME.",',
          '  "c": "Up.computer tools",',
          '  "d": ["Reconnected on t3@", ["version"], "."],',
          '  "e": "Then restart t3.",',
          '  "f": "Run hermes mcp login t3code.",',
          '  "g": "Import from t3.json"',
          "}",
        ].join("\n"),
      }),
    ).toEqual(
      [
        [2, "T3"],
        [3, "T3CODE_HOME"],
        [5, "t3"],
        [6, "t3"],
        [7, "t3code"],
      ].map(
        ([line, marker]) =>
          `apps/web/src/i18n/translations/en.json:${line}: T3 text "${marker}"; fix it or add an exception to scripts/lib/branding-exceptions.ts`,
      ),
    );
  });

  it("reports upstream's app URL schemes in user docs and copy, not in maintainer docs", () => {
    expect(
      scan({
        "docs/user/frontends.md": "Desktop serves the files at its own `t3code://app` address.\n",
        "apps/web/src/lib/links.ts": 'const dev = "t3code-dev://app";\n',
        "docs/operations/clerk.md": "Add `t3code://app/` to the redirect allowlist.\n",
      }),
    ).toEqual([
      'docs/user/frontends.md:1: T3 text "t3code://"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
      'apps/web/src/lib/links.ts:1: T3 text "t3code-dev://"; fix it or add an exception to scripts/lib/branding-exceptions.ts',
    ]);
  });

  it("lets an excepted path keep its T3 text, and reports an exception that excuses nothing", () => {
    expect(
      scan({
        LICENSE: "Copyright (c) 2026 T3 Tools Inc.\n",
        "apps/web/src/components/clerk/LinkChat.tsx": "<T>Link T3 Chat</T>\n",
        "apps/web/src/components/clerk/Other.tsx": "<T>Open T3 Code</T>\n",
      }),
    ).toEqual([
      "apps/web/src/components/clerk/Other.tsx:1: T3 copy; run node scripts/apply-branding.ts",
    ]);
    expect(scan({ LICENSE: "Copyright (c) 2026 Up.computer\n" })).toEqual([
      "LICENSE: the exception no longer matches anything; remove it from scripts/lib/branding-exceptions.ts",
    ]);
  });

  it("keeps every exception explained and narrower than a whole app or package", () => {
    for (const exception of BRANDING_EXCEPTIONS) {
      expect(exception.reason.trim(), exception.path).not.toBe("");
      if (exception.line === undefined) {
        expect(exception.path, exception.reason).not.toMatch(/^(apps|packages|infra)\/[^/]+\/$/);
      }
    }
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
    // The name can also start a string, end a sentence or stand in backticks, as in the root help
    // and the desktop app's errors.
    const names =
      'const a = "t3 cli"; const b = "t3 is uninstalled."; const c = `Left it: no longer this t3.`; const d = "Same as `t3`."; const e = "t3"; const f = `t3@${version}`; const g = { t3: Schema.String }; const h = "t3.cmd";';
    for (const path of [
      "apps/server/src/cli/uninstall.ts",
      "apps/server/src/binCli.ts",
      "apps/desktop/src/app/DesktopCliCommand.ts",
    ]) {
      expect(rebrandText(names, path)).toBe(
        'const a = "up cli"; const b = "up is uninstalled."; const c = `Left it: no longer this up.`; const d = "Same as `up`."; const e = "t3"; const f = `Up.computer ${version}`; const g = { t3: Schema.String }; const h = "t3.cmd";',
      );
    }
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

  it("names the `up` command in the web app's Settings copy, but not upstream's other commands", () => {
    const source = [
      'const titles = [msg("Could not install t3"), msg("Could not remove t3"), msg("Could not add t3 to PATH")];',
      'const errors = [msg("The t3 command is unavailable."), msg("Failed to load the t3 command state.")];',
      "const hint = msg`Add its folder to your PATH to run \\`t3\\`.`;",
      'const label = msg({ context: "verb, installs the t3 command" })`Install`;',
      'const kept = "Use npx t3@latest, codex mcp add t3, or update an installed t3 command.";',
    ].join("\n");
    expect(rebrandText(source, "apps/web/src/components/settings/CliCommandSettingsRow.tsx")).toBe(
      [
        'const titles = [msg("Could not install up"), msg("Could not remove up"), msg("Could not add up to PATH")];',
        'const errors = [msg("The up command is unavailable."), msg("Failed to load the up command state.")];',
        "const hint = msg`Add its folder to your PATH to run \\`up\\`.`;",
        'const label = msg({ context: "verb, installs the up command" })`Install`;',
        'const kept = "Use npx t3@latest, codex mcp add t3, or update an installed t3 command.";',
      ].join("\n"),
    );
    // Catalogs follow the source through i18n:generate.
    expect(
      rebrandText('"a": "Could not install t3",', "apps/web/src/i18n/translations/en.json"),
    ).toBe('"a": "Could not install t3",');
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

  it("rewrites the home folder and the agent-facing tool text in code", () => {
    expect(
      rebrandText(
        'const hint = "set it in userdata/settings.json in its Up.computer home (~/.t3 by default).";',
        "apps/server/src/workflows/Workflows.ts",
      ),
    ).toBe(
      'const hint = "set it in userdata/settings.json in its Up.computer home (~/.upcomputer by default).";',
    );
    expect(
      rebrandText(
        "const text = \"T3 shows its status, and T3 wakes you. It runs in T3's separate headless browser, through T3's MCP gateway and T3's pull request watch.\";",
        "apps/server/src/mcp/tools.ts",
      ),
    ).toBe(
      "const text = \"Up.computer shows its status, and Up.computer wakes you. It runs in Up.computer's separate headless browser, through Up.computer's MCP gateway and Up.computer's pull request watch.\";",
    );
  });

  it("says where a provider's CLI runs in plain words", () => {
    expect(
      rebrandText(
        'const text = "Run `muse login` on this T3 server host. Check its path on this Up.computer server host.";',
        "packages/provider-muse/src/server/status.ts",
      ),
    ).toBe(
      'const text = "Run `muse login` on the computer that runs Up.computer. Check its path on the computer that runs Up.computer.";',
    );
  });

  it("leaves T3 Tools in user docs for a hand fix", () => {
    const line = "See the [limits on T3 Tools’ liability](https://t3.codes/terms-of-service).";
    expect(rebrandText(line, "docs/user/custom-frontends.md")).toBe(line);
  });

  it("rewrites user docs: names, home, hosted app and the up command", () => {
    const doc = [
      "Run `t3 serve` or `npx t3 pair` on a T3 server; T3's data lives in `~/.t3/userdata`.",
      "Open app.t3.codes, sign in to T3 Connect, and keep `T3CODE_HOME` and `@t3tools/web`.",
      "Windows keeps it in `%USERPROFILE%\\.t3` (`$HOME\\.t3` in PowerShell).",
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
        "Windows keeps it in `%USERPROFILE%\\.upcomputer` (`$HOME\\.upcomputer` in PowerShell).",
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
