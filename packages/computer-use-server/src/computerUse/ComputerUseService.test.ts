// oxlint-disable effecttsgo/node-builtin-import -- Suppressed before the Effect rules moved to Oxlint; kept as it was.
import * as NodeAssert from "node:assert/strict";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { onTestFinished, test } from "vite-plus/test";

import type { ServerConfig } from "../../../../apps/server/src/config.ts";
import { computerUseSettingsPath } from "../settings/ComputerUseSettingsFile.ts";
import { createComputerUseService, doctorStatus } from "./ComputerUseService.ts";
import { COMPUTER_USE_TOOLS } from "./ComputerUseToolDefinitions.ts";
import { isScreenLockedInIoreg, SCREEN_LOCKED_MESSAGE } from "./MacScreenLock.ts";

const ALL_BACKEND_TOOLS = [...new Set(COMPUTER_USE_TOOLS.map((tool) => tool.backendName))];

// A stand-in for the sidecar that offers the given tools and never touches the desktop.
// Tools named in `failing` answer with an error result; `crashing` ones end the backend mid-call.
function makeService(
  backendTools: ReadonlyArray<string>,
  options: {
    readonly failing?: ReadonlyArray<string>;
    readonly crashing?: ReadonlyArray<string>;
    readonly locked?: () => boolean;
  } = {},
) {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "computer-use-service-"));
  const serverModule = import.meta.resolve("@modelcontextprotocol/sdk/server/mcp.js");
  const stdioModule = import.meta.resolve("@modelcontextprotocol/sdk/server/stdio.js");
  const backendPath = NodePath.join(directory, "backend.mjs");
  NodeFS.writeFileSync(
    backendPath,
    `import { McpServer } from ${JSON.stringify(serverModule)};
import { StdioServerTransport } from ${JSON.stringify(stdioModule)};
const server = new McpServer({ name: "fixture", version: "0.0.0" });
for (const name of ${JSON.stringify(backendTools)}) {
  server.tool(name, async () =>
    ${JSON.stringify(options.crashing ?? [])}.includes(name)
      ? process.exit(1)
      : ${JSON.stringify(options.failing ?? [])}.includes(name)
      ? { isError: true, content: [{ type: "text", text: "unapproved" }] }
      : { content: [{ type: "text", text: name + " ok" }] },
  );
}
await server.connect(new StdioServerTransport());
`,
  );
  const settingsPath = NodePath.join(directory, "settings.json");
  NodeFS.writeFileSync(
    computerUseSettingsPath(settingsPath),
    JSON.stringify({
      computerUse: { enabled: true, binaryPath: process.execPath, mcpArgs: [backendPath] },
    }),
  );
  const service = createComputerUseService(
    { stateDir: directory, settingsPath } as ServerConfig["Service"],
    {
      childProcessSpawner: {} as never,
      stopAppAgent: async () => undefined,
      isScreenLocked: async () => options.locked?.() ?? false,
    },
  );
  onTestFinished(async () => {
    await service.stop();
    NodeFS.rmSync(directory, { recursive: true, force: true });
  });
  return service;
}

test("a tool call that starts the backend records its tools for the snapshot", async () => {
  const service = makeService(ALL_BACKEND_TOOLS);

  const result = await service.callTool({ toolName: "computer_list_apps", args: {} });
  const snapshot = await service.snapshot();

  NodeAssert.equal(result.isError, false);
  NodeAssert.equal(snapshot.status, "ready");
  NodeAssert.deepEqual(snapshot.missingRequiredTools, []);
});

test("a backend started by a tool call that lacks required tools still reports them", async () => {
  const service = makeService(["list_apps", "get_app_state"]);

  const result = await service.callTool({ toolName: "computer_list_apps", args: {} });
  const snapshot = await service.snapshot();

  NodeAssert.equal(result.isError, false);
  NodeAssert.equal(snapshot.status, "ready");
  NodeAssert.ok(snapshot.missingRequiredTools.includes("click"));
  NodeAssert.ok(!snapshot.missingRequiredTools.includes("list_apps"));
  NodeAssert.ok(!snapshot.missingRequiredTools.includes("get_app_state"));
});

const textOf = (result: { readonly content: ReadonlyArray<{ readonly type: string }> }) =>
  result.content.map((item) => ("text" in item ? item.text : "")).join("\n");

test("a call that fails on a locked Mac says the screen is locked", async () => {
  let locked = true;
  const service = makeService(["list_apps", "get_app_state", "click"], {
    failing: ["get_app_state"],
    crashing: ["click"],
    locked: () => locked,
  });

  const refused = await service.callTool({
    toolName: "computer_get_app_state",
    args: { app: "Notes" },
  });
  NodeAssert.equal(refused.isError, true);
  NodeAssert.equal(textOf(refused), SCREEN_LOCKED_MESSAGE);
  const thrown = await service.callTool({
    toolName: "computer_click",
    args: { app: "Notes", elementIndex: 1 },
  });
  NodeAssert.equal(textOf(thrown), SCREEN_LOCKED_MESSAGE);
  NodeAssert.equal(
    (await service.callTool({ toolName: "computer_list_apps", args: {} })).isError,
    false,
  );

  locked = false;
  const unlocked = await service.callTool({
    toolName: "computer_get_app_state",
    args: { app: "Notes" },
  });
  NodeAssert.equal(textOf(unlocked), "unapproved");
  const crashed = await service.callTool({
    toolName: "computer_click",
    args: { app: "Notes", elementIndex: 1 },
  });
  NodeAssert.doesNotMatch(textOf(crashed), /locked/u);
  NodeAssert.equal(crashed.details.blocked, true);
});

test("the lock check reads this user's console session from ioreg", () => {
  const session = (fields: string) =>
    `{"kCGSSessionOnConsoleKey"=Yes,"kCGSSessionUserNameKey"="a{b}c",${fields}}`;
  const ioreg = (...sessions: string[]) =>
    `+-o Root  <class IORegistryEntry>\n    {\n      "IOConsoleUsers" = (${sessions.join(",")})\n    }\n`;

  NodeAssert.equal(
    isScreenLockedInIoreg(
      ioreg(session('"CGSSessionScreenIsLocked"=Yes,"kCGSSessionUserIDKey"=501')),
      501,
    ),
    true,
  );
  NodeAssert.equal(isScreenLockedInIoreg(ioreg(session('"kCGSSessionUserIDKey"=501')), 501), false);
  NodeAssert.equal(
    isScreenLockedInIoreg(
      ioreg(
        session('"kCGSSessionUserIDKey"=501'),
        session('"CGSSessionScreenIsLocked"=Yes,"kCGSSessionUserIDKey"=5012'),
      ),
      501,
    ),
    false,
  );
  NodeAssert.equal(isScreenLockedInIoreg("", 501), false);
});

// Our build drops the app's Contents/Resources/LockedUse, so the doctor output reports no bundled
// plugin, and `ocu locked-use enable` prints this line. Neither is about the agent's permissions.
const LOCKED_USE_EXCLUDED_OUTPUT = `Permissions: accessibility=granted, screenRecording=granted
Locked Use: stage=not-installed, enabled=false, available=false, session=unlocked
Client approved: false, authentication policy intact: false
Open Computer Use: Accessibility=true, Screen Recording=true
Guardian: Accessibility=unknown, Input Monitoring=unknown
Authorization plugin: installed=unknown, bundled=unknown
Other authorization plugins: none detected
Run ocu locked-use enable and complete permissions for Open Computer Use and OCU Guardian. Installation, client approval, signed components and authentication policy must be intact.
`;
const LOCKED_USE_COMPONENTS_MISSING =
  "Signed Locked Use components are missing from this app. Build with OPEN_COMPUTER_USE_INCLUDE_LOCKED_USE=1.";

test("doctor status reads only the Permissions line", () => {
  NodeAssert.equal(
    doctorStatus({ stdout: LOCKED_USE_EXCLUDED_OUTPUT, stderr: LOCKED_USE_COMPONENTS_MISSING }),
    "ok",
  );
  NodeAssert.equal(
    doctorStatus({
      stdout: `${LOCKED_USE_EXCLUDED_OUTPUT}${LOCKED_USE_COMPONENTS_MISSING}\n`,
      stderr: "",
    }),
    "ok",
  );
  NodeAssert.equal(
    doctorStatus({
      stdout: LOCKED_USE_EXCLUDED_OUTPUT.replace("accessibility=granted", "accessibility=missing"),
      stderr: LOCKED_USE_COMPONENTS_MISSING,
    }),
    "warning",
  );
  // Windows and Linux print runtime notes without a Permissions line.
  NodeAssert.equal(
    doctorStatus({
      stdout:
        "Windows runtime: UI Automation and Win32 window-message bridge are available when this process runs in the signed-in desktop session.\n",
      stderr: "",
    }),
    "ok",
  );
});
