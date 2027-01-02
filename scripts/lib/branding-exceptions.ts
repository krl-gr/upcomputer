/**
 * Where T3 text may stay: the copy pass leaves these lines alone and check-branding's strict scan
 * accepts them (docs/branding.md). `path` is a file, or a folder ending in "/"; `line` narrows it.
 * `todo` marks user-facing T3 text that waits for a decision.
 */
export interface BrandingException {
  readonly path: string;
  readonly line?: RegExp;
  readonly reason: string;
  readonly todo?: true;
}

const T3_CHAT =
  "T3 Chat account linking: another product, named as is. The t3Chat product flag hides it and our relay has no link secret.";
const STATE_KEY =
  "Upstream's AWS KMS key for its relay's Alchemy state; our relay keeps plain Cloudflare state and never deploys this stack.";
const NITRO =
  "Upstream's trial Nitro port of the mobile app; Up.computer neither builds nor ships it.";
const MAINTAINER_DOC =
  "Maintainer docs, which name upstream's code, services and folders as upstream does.";
const UPSTREAM_GUARD = "Guards that run upstream's own jobs only in pingdotgg/t3code.";
const MANAGED_POLICY =
  "Managed policy keeps upstream's preference domain on purpose (docs/user/managed-policy.md).";
const SCHEMA_URL =
  "The t3.json JSON Schema id that editors fetch; upstream hosts it, up.computer serves only the older upcomputer.json.";
const MOBILE_TOOLING = "Maintainer mobile tooling that drives upstream's dev builds; not shipped.";
const CLI_INSTALLER =
  "Upstream's Windows CLI installer and npm launcher; Up.computer publishes neither.";
const AUDIO_CPP =
  "Voice runtime and voice downloads from upstream's audio.cpp releases, accepted in audit M1: no user data.";
const RELAY_STACK =
  "Alert, dashboard and dataset names of upstream's relay stack, which Up.computer deploys as is (audit M8).";
const AGENT_TOOLS =
  "Names the `t3_*` tools of the `t3-code` MCP server to agents. This wording steers tool use, so change it only with the mcp-tool-use eval.";
const POWERSHELL_TYPE = "The namespace of a type that a PowerShell script compiles for itself.";
const TRIAGE_COMMAND = "Triage on the phone, which the `triage` product flag hides.";
const CLI_INSTALL =
  "The `install` command on Windows, where Up.computer has no server download and upstream's `t3.cmd` stays.";
const NPM_PACKAGE =
  "The npm package spec, for a server that a package runner started from upstream's `t3` package.";
const GITHUB_APP =
  "T3's GitHub app sign-in, off without the github_app_client_id flag; it needs our own app, link and icon before anyone turns it on.";

const STATUS_PAGE =
  "Upstream's status page for its own services. Up.computer does not deploy it, and deploy-status.yml runs only in pingdotgg/t3code.";

const T3_CODE_IMPORT = "The import from T3 Code names the app and the folder it reads from.";
// Listed one by one, so that new upstream copy in the catalogs is still rebranded.
const T3_CODE_IMPORT_MESSAGES = [
  "0c0d83d9b91cf6df",
  "0e95b259c43cb22a",
  "2ace6b1307748c4c",
  "350c2d4b0751ff10",
  "45f4c0787067ee36",
  "502baaebeb2747af",
  "516d7b82d1b587a9",
  "5bccdb0544f77e15",
  "5e3bbb7c9ae2debb",
  "62c8510f3b58c2fd",
  "6846b72cbe36f611",
  "91152619a3162c92",
  "99e3de5237f32424",
  "9c96b3f16a281009",
  "a217366c1af34e28",
  "ab1537ba50c3e0ce",
  "b48381ca6b9241f7",
  "bc1f09fd4cdb38e6",
  "c2df14dcec36a019",
  "c7e6e6a3b2de69e7",
  "d16c4e0dce811413",
  "de8276009c9ce2a0",
  "dfb3277b28e5be2b",
  "e59f42871a298ced",
  "f29fa3d96bd63b99",
  "fca6a85d10229d4d",
];

export const BRANDING_EXCEPTIONS: ReadonlyArray<BrandingException> = [
  {
    path: "apps/desktop/resources/linux/com.t3tools.t3code.metainfo.xml",
    reason:
      "Upstream's AppStream listing, kept for cheap syncs and never installed: the .deb maps computer.up.upcomputer.metainfo.xml (BRANDING_REGISTRY).",
  },

  // Protocol identity and internal ids.
  {
    path: "docs/user/updating.md",
    line: /com\.t3tools\.t3code\.service/,
    reason: "The launchd label the background service is installed under (bootService.ts).",
  },
  {
    path: "packages/client-runtime/src/appStore.ts",
    line: /PLAY_STORE_PAGE/,
    reason:
      "T3 Code's store listing, which the `appStores` product flag keeps the phone from opening.",
  },
  {
    path: "packages/contracts/src/relay.ts",
    reason: "The relay contract follows upstream's relay, which Up.computer runs as is.",
  },
  {
    path: "apps/mobile-nitro/src/features/settings/licenses.ts",
    line: /Software Mansion and T3 Code contributors/,
    reason: "A third-party license notice names its copyright holders as written.",
  },
  {
    path: "apps/server/src/provider/CodexProvider.ts",
    line: /^const CODEX_CLIENT_NAME = "T3 Code";$/,
    reason: "Codex app-server `clientInfo`; the Codex replay fixtures pin it.",
  },
  {
    path: "apps/server/src/orchestration-v2/Adapters/CodexAdapterV2.test.ts",
    line: /clientInfo: \{ name: "T3 Code"|userAgent: "T3 Code\//,
    reason: "Codex app-server `clientInfo`; the Codex replay fixtures pin it.",
  },
  {
    path: "packages/provider-muse/src/server/sdk.ts",
    line: /clientInfo: \{ name: "t3_code", title: "T3 Code"/,
    reason: "Muse MSP `initialize` clientInfo, which the Muse replay fixtures pin.",
  },
  {
    path: "apps/server/src/orchestration-v2/testkit/ReplayRuntimeInstructions.ts",
    line: /replaceAll\("T3 Code", UPCOMPUTER_PRODUCT_NAME\)/,
    reason: "The replay helper that renames upstream's product in recorded fixtures.",
  },
  {
    path: "apps/server/src/orchestration-v2/Adapters/AcpAdapterV2.test.ts",
    line: /snippet: "T3 Code page"/,
    reason: "Output of the ACP mock agent (apps/server/scripts), which is test data.",
  },
  {
    path: "apps/server/src/cli/up.connect.test.ts",
    line: /^it\.layer\(.*\("t3 up", |^ {2}"t3 up with /,
    reason: "Suite titles of upstream's `t3 up` tests; renaming them reflows the whole suite.",
  },
  {
    path: "packages/ssh/src/tunnel.ts",
    line: /^#/,
    reason: "Comments in the shell script the SSH tunnel runs on the remote host.",
  },
  {
    path: "apps/server/src/mcp/OrchestratorMcpToolkit.integration.test.ts",
    line: /^\s*"\[T3 Code: the agent in T3 thread ",$/,
    reason: "The upstream recording's sender note, which the replay test rewrites to ours.",
  },
  {
    path: "packages/ssh/src/tunnel.test.ts",
    line: /"host t3 serve\\n"/,
    reason: "What the remote host's own `t3` binary prints; it is upstream's command there.",
  },
  {
    path: "packages/shared/src/t3McpToolPresentation.test.ts",
    line: /^\s*"T3 Code( delegate_task)? ?",$/,
    reason:
      "Prefixes that providers put before the `t3` MCP tool names, which the presenter strips.",
  },
  {
    path: "packages/shared/src/speech.test.ts",
    line: /^\s*\{ term: "T3 Code", aliases: \[\] \},$|^\s*expect\(resolved\.speechHints\)\.toEqual\(\["T3 Code"\]\);$/,
    reason: 'The normalized form of the test\'s "  T3   Code " vocabulary hint, not copy.',
  },
  {
    path: "apps/server/src/speech/SpeechService.test.ts",
    line: /^\s*\{ term: "T3 Code", aliases: \[\] \},$|^\s*"Open T3 Code and VSCode\. |"Bob", "T3 Code"\]/,
    reason: 'Custom words the test dictates ("T 3 code") and passes as hints, not copy.',
  },
  {
    path: "apps/server/src/feedback/FeedbackReport.ts",
    line: /^ {2}"t3 [a-z0-9 -]+",$/,
    reason: "Feedback subjects match the agent-facing schema's `t3` command paths, not CLI copy.",
  },
  {
    path: "apps/server/src/feedback/FeedbackService.test.ts",
    line: /subject: "t3 thread show"/,
    reason: "Feedback subjects match the agent-facing schema's `t3` command paths, not CLI copy.",
  },
  {
    path: "packages/contracts/src/t3ProjectFile.ts",
    line: /T3_PROJECT_FILE_SCHEMA_URL = "https:\/\/t3\.codes\/schema\/t3\.json"/,
    reason: SCHEMA_URL,
  },
  { path: "t3.json", line: /"https:\/\/t3\.codes\/schema\/t3\.json"/, reason: SCHEMA_URL },
  {
    path: "packages/audio-cpp/src/runtime.ts",
    line: /github\.com\/pingdotgg\/audio\.cpp\/releases\/download\//,
    reason: AUDIO_CPP,
  },
  {
    path: "apps/server/src/speech/LocalSpeechSynthesis.ts",
    line: /"pingdotgg\/audio\.cpp"|github\.com\/pingdotgg\/audio\.cpp\/releases\/download\//,
    reason: AUDIO_CPP,
  },
  {
    path: "apps/server/src/provider/ModelManifest.ts",
    line: /raw\.githubusercontent\.com\/pingdotgg\/t3code\/main\//,
    reason: "The model manifest comes from upstream on purpose (audit M7): it sends no user data.",
  },
  {
    path: "apps/server/src/cloud/bootService.ts",
    line: /BOOT_SERVICE_LAUNCHD_LABEL = "com\.t3tools\.t3code\.service"/,
    reason: "The launchd label of installed background services; renaming it strands them.",
  },
  {
    path: "docs/user/background-service.md",
    line: /com\.t3tools\.t3code\.service\.plist/,
    reason: "Names the real launchd plist (BOOT_SERVICE_LAUNCHD_LABEL).",
  },
  {
    path: "apps/server/src/policy/policyTemplates.ts",
    line: /com\.t3tools\.t3code|(?:ref|name)="T3Code"|T3Tools\.Policies\.T3Code|^\s*\["T3Code", "Up\.computer"\],$/,
    reason: MANAGED_POLICY,
  },
  {
    path: "packages/shared/src/managedPolicyFile.ts",
    line: /com\.t3tools\.t3code|\bT3Code\/policy\.json"|\bT3Code\\\\policy\.json"|Policies\\\\T3Tools\\\\T3Code"/,
    reason: MANAGED_POLICY,
  },
  {
    path: "docs/user/managed-policy.md",
    line: /com\.t3tools\.t3code|Policies\\T3Tools\\T3Code/,
    reason: MANAGED_POLICY,
  },
  {
    path: "apps/server/src/cloud/bootService.ts",
    line: /^ {2}if \(unitPath === path\.join\(logPath, "\.\.\/\.\.\/T3Code"/,
    reason: "Finds the macOS service log of a nightly that still wrote to upstream's folder.",
  },
  {
    path: "apps/desktop/src/snapShot/KdeSnapShot.ts",
    line: /^const MARKER = "X-T3Code-Capture-Helper=true";$/,
    reason: "Marks the KDE helper file the app wrote, so it only replaces or removes its own.",
  },
  {
    path: "apps/mobile/.swiftlint.yml",
    line: /^ {2}- ios\/T3Code$/,
    reason: MOBILE_TOOLING,
  },
  {
    path: "apps/mobile/plugins/withIosCocoaPodsUuidCache.cjs",
    line: /Pod::UI\.puts "T3Code: /,
    reason:
      "A line in the iOS build log, which no user sees; changing it changes the native fingerprint.",
  },
  {
    path: "apps/desktop/src/snapShot/",
    line: /"com\.t3tools\.[\w.]+"/,
    reason: "D-Bus and desktop-file names shared with the native capture helpers.",
  },
  {
    path: "native/kde-snap-shot/src/",
    line: /com\.t3tools\.KdeCapture/,
    reason: "D-Bus names shared with the desktop app.",
  },
  {
    path: "apps/desktop/gnome-extension/",
    line: /"snap-shot@t3\.codes"|"com\.t3tools\.T3Code\.(Development\.)?SnapShot"/,
    reason:
      "The extension's uuid and the D-Bus names it accepts; renaming them breaks installed extensions.",
  },
  {
    path: "apps/mobile/modules/",
    line: /^\s*s\.(summary|description|author)\s*=/,
    reason: "CocoaPods metadata of upstream's native modules, never shown to users.",
  },
  {
    path: "apps/mobile/modules/",
    line: /^group = 'com\.t3tools\.\w+'$|"com\.t3tools\.[\w.-]+"/,
    reason: "Gradle groups, dispatch queue labels and intent extras of the native modules.",
  },
  {
    path: "apps/mobile/modules/t3-source-text/UPSTREAM.md",
    reason: "The vendored module's provenance note.",
  },
  {
    path: "apps/mobile/plugins/withAndroidFreshLaunchIntent.cjs",
    line: /com\.t3tools\.t3code\.(STATE_)?LAUNCH_INTENT_CONSUMED/,
    reason: "Intent extra keys shared with T3NativeControlsModule.kt.",
  },
  {
    path: "apps/mobile/app.config.ts",
    reason:
      "Upstream's Expo config. applyUpcomputerAppConfig rebrands its output, and app.config.upcomputer.test.ts fails on a T3 id or name.",
  },
  {
    path: "apps/mobile/app.config.upcomputer.ts",
    line: /UPSTREAM_BUNDLE_IDENTIFIER = "com\.t3tools\.t3code"/,
    reason: "Names upstream's bundle id in order to replace it.",
  },
  {
    path: "apps/web/public/.well-known/",
    line: /com\.t3tools\.t3code/,
    reason:
      "Upstream's app association files; ours wait for confirmed bundle ids (docs/branding.md).",
  },
  {
    path: "apps/web/public/manifest.webmanifest",
    line: /^ {2}"(short_)?name": "T3 Code",$/,
    reason:
      "Upstream's duplicate keys; the Up.computer pair after them wins and is pinned in the registry.",
  },
  {
    path: "apps/desktop/resources/installer.nsh",
    line: /T3 Code \((Alpha|Beta|Nightly)\)/,
    reason:
      "Matches upstream's executable names to word the close prompt; ours keep the default text.",
  },
  {
    path: "apps/server/package.json",
    line: /"url": "https:\/\/github\.com\/pingdotgg\/t3code"/,
    reason: "The npm repository field of a package Up.computer does not publish.",
  },
  {
    path: "oxlint-plugin-t3code/rules/no-untranslated-copy.ts",
    line: /^\s*"T3 (Code|Connect|Chat)",$/,
    reason: "Product names the copy lint lets through untranslated.",
  },

  {
    path: "apps/server/src/workflows/WorkflowRuntime.ts",
    line: /\bT3\.workflow\b|^\s*T3: \{ \.\.\.t3, workflow \},$/,
    reason: "`T3.workflow` is the API that workflow files call.",
  },
  {
    path: "apps/server/src/mcp/McpHttpServer.ts",
    line: /"T3-Mode-Limit must be /,
    reason: "The name of an HTTP header that linked servers send.",
  },
  {
    path: "apps/server/src/vcs/GitVcsDriver.ts",
    line: /"T3-(?:Head-Moved|Captured)-At"/,
    reason: "A git trailer in stored checkpoints; renaming it loses the ones already written.",
  },
  {
    path: "apps/server/src/background/KeepAwake.ts",
    line: /-Namespace T3 -PassThru/,
    reason: POWERSHELL_TYPE,
  },
  {
    path: "apps/desktop/src/app/DesktopCliCommand.ts",
    line: /-Namespace T3 -Name Env|\[T3\.Env\]::/,
    reason: POWERSHELL_TYPE,
  },
  {
    path: "packages/provider-core/src/server/",
    line: /\bT3 (?:tools?|feedback|capability)\b/,
    reason: AGENT_TOOLS,
  },
  {
    path: "packages/contracts/src/orchestratorMcp.ts",
    line: /for a T3 tool; file for a command/,
    reason: AGENT_TOOLS,
  },
  {
    path: "apps/server/src/mcp/McpHttpServer.ts",
    line: /"Exact T3 MCP tool name\."/,
    reason: AGENT_TOOLS,
  },
  {
    path: "apps/server/src/mcp/toolkits/feedback/tools.ts",
    line: /a T3 tool or `t3` command that misbehaved/,
    reason: AGENT_TOOLS,
  },
  {
    path: "apps/server/src/feedback/FeedbackReport.ts",
    line: /"T3 tool name, `t3` command, or `general`\."/,
    reason: AGENT_TOOLS,
  },
  {
    path: "apps/server/src/cli/install.ts",
    line: /`t3`|npx t3\.|Could not install t3:/,
    reason: CLI_INSTALL,
  },

  {
    path: "apps/server/src/cli/invocation.ts",
    line: /return channel === undefined \? "t3" : `t3@\$\{channel\}`;/,
    reason: NPM_PACKAGE,
  },
  {
    path: "apps/server/src/cloud/npmRelease.ts",
    line: /"view", "--global", "--json", `t3@\$\{spec\}`/,
    reason: NPM_PACKAGE,
  },
  {
    path: "apps/server/src/cloud/npmRelease.test.ts",
    line: /"view", "--global", "--json", `t3@\$\{fixture\.spec\}`/,
    reason: NPM_PACKAGE,
  },
  {
    path: "apps/server/src/serviceLauncher.ts",
    line: /"T3CODE_HOME is required by the Up\.computer service launcher\."/,
    reason: "The service definition sets this variable by its internal name; users do not.",
  },
  {
    path: "apps/web/src/i18n/translations/",
    line: /"(?:up t3 cli terminal|report bug problem t3 team|managed tunnel cloud other devices) /,
    reason: "Settings search words, never shown; people who know T3 find the row by them.",
  },
  {
    path: "apps/mobile/src/features/showcase/showcaseEnvironmentRows.ts",
    line: /\.t3\.sh\b/,
    reason: "Demo rows that only screenshot builds show.",
  },

  { path: "apps/web/src/t3CodeImport/", reason: T3_CODE_IMPORT },
  { path: "apps/server/src/t3CodeImport/", reason: T3_CODE_IMPORT },
  {
    path: "apps/web/src/components/settings/settingsSearch.ts",
    line: /"Import from T3 Code"/,
    reason: T3_CODE_IMPORT,
  },
  {
    path: "apps/web/src/i18n/translations/",
    line: new RegExp(`"(?:${T3_CODE_IMPORT_MESSAGES.join("|")})":`),
    reason: T3_CODE_IMPORT,
  },
  {
    path: "docs/user/getting-started.md",
    line: /^## Coming from T3 Code$|^If T3 Code's data|Import from T3 Code\*\*|^- T3 Code is only read/,
    reason: T3_CODE_IMPORT,
  },

  // Hidden by a product flag.
  {
    path: "packages/source-control-github/src/shared/definition.ts",
    line: /github\.com\/apps\/t3-code-for-github\//,
    reason: GITHUB_APP,
    todo: true,
  },
  {
    path: "apps/web/src/components/T3AppIcon.tsx",
    line: /t3-black-web-apple-touch-180\.png/,
    reason: GITHUB_APP,
    todo: true,
  },
  {
    path: "apps/mobile/src/features/triage/useStartTriage.ts",
    line: /CLI_COMMAND = "npx t3 triage"/,
    reason: TRIAGE_COMMAND,
  },
  { path: "apps/web/src/components/clerk/", line: /T3 Chat|t3\.chat/, reason: T3_CHAT },
  {
    path: "apps/web/src/components/cloud/TunnelUsage.tsx",
    line: /T3 Chat|t3\.chat/,
    reason: T3_CHAT,
  },
  { path: "apps/web/src/i18n/translations/", line: /T3 Chat|t3\.chat/, reason: T3_CHAT },
  { path: "apps/mobile/src/i18n/translations/", line: /T3 Chat|t3\.chat/, reason: T3_CHAT },
  { path: "packages/client-runtime/src/relay/", line: /T3 Chat/, reason: T3_CHAT },
  { path: "infra/relay/src/t3chat/", line: /T3 Chat/, reason: T3_CHAT },
  { path: "infra/relay/src/worker.ts", line: /"https:\/\/t3\.chat"/, reason: T3_CHAT },
  {
    path: "infra/relay/src/environments/ManagedTunnelLimits.ts",
    line: /"T3 Chat plan check failed"/,
    reason: T3_CHAT,
  },
  {
    path: "apps/web/src/components/InstallT3Commands.tsx",
    line: /t3\.codes\/install\./,
    reason:
      "Upstream's installer; the standaloneCli product flag shows the desktop download instead.",
  },

  // Material Up.computer does not ship: contributor tooling, maintainer docs, upstream's own jobs.
  {
    path: "scripts/lib/branding.ts",
    reason: "The branding rules name what they rewrite and forbid.",
  },
  { path: "scripts/lib/branding-exceptions.ts", reason: "This list." },
  { path: "docs/branding.md", reason: "Explains the brand by naming upstream's values." },
  { path: "AGENTS.md", reason: "The contributor guide names upstream and its folders." },
  {
    path: "README.md",
    line: /T3 Code|T3 Tools/,
    reason: "The fork's attribution and trademark disclaimer.",
  },
  { path: "LICENSE", reason: "Upstream's MIT license names its copyright holder." },
  {
    path: "TRADEMARK.md",
    reason: "Upstream's trademark notice, which lists T3 Tools' marks on purpose.",
  },
  {
    path: "SECURITY.md",
    line: /T3 Code|T3 Connect|~\/\.t3\//,
    reason: "The audit guide for maintainers and agents names upstream's code and services.",
  },
  {
    path: "docs/user/faq.md",
    line: /pingdotgg\/t3code/,
    reason: "Names the project Up.computer is a fork of.",
  },
  { path: "docs/internals/", reason: MAINTAINER_DOC },
  { path: "docs/operations/", reason: MAINTAINER_DOC },
  { path: "apps/server/README.md", reason: MAINTAINER_DOC },
  { path: "apps/mobile/README.md", reason: MAINTAINER_DOC },
  { path: "apps/web/deps/README.md", reason: MAINTAINER_DOC },
  { path: "infra/relay/README.md", reason: MAINTAINER_DOC },
  { path: "scripts/mobile-behavior/README.md", reason: MAINTAINER_DOC },
  { path: ".agents/skills/", reason: "Upstream's maintainer agent skills, used by contributors." },
  {
    path: "skills/t3-workflows/SKILL.md",
    reason: "Upstream's workflow skill, kept for the workflow-authoring eval.",
  },
  {
    path: "evals/",
    reason: "Model evals that replay upstream's recorded runs; run by maintainers.",
  },
  { path: ".coderabbit.config.ts", reason: "Review bot configuration." },
  { path: ".cursor/", reason: "Upstream's Cursor Cloud notes for contributors." },
  { path: ".devcontainer/", reason: "Upstream's dev container for contributors." },
  {
    path: ".github/workflows/",
    line: /github\.repository == 'pingdotgg\/t3code'/,
    reason: UPSTREAM_GUARD,
  },
  {
    path: ".github/actions/setup-ci-deps/action.yml",
    line: /github\.repository == 'pingdotgg\/t3code'/,
    reason: UPSTREAM_GUARD,
  },
  {
    path: "infra/task-cache/scripts/install-ci.ts",
    line: /GITHUB_REPOSITORY !== "pingdotgg\/t3code"/,
    reason: UPSTREAM_GUARD,
  },
  {
    path: ".github/workflows/mobile-android-apk.yml",
    line: /com\.t3tools\.t3code/,
    reason: "Upstream's Play mirror job, guarded to pingdotgg/t3code.",
  },
  {
    path: ".github/workflows/mobile-nitro-cd.yml",
    line: /com\.t3tools\.nitrotrial/,
    reason: NITRO,
  },
  {
    path: ".github/workflows/desktop-macos-preview-publish.yml",
    line: /with T3 Connect enabled/,
    reason: "Upstream's PR preview builds, guarded to pingdotgg/t3code.",
  },
  {
    path: ".github/scripts/asc-next-build-number.mjs",
    line: /com\.t3tools\.nitrotrial/,
    reason: NITRO,
  },
  {
    path: ".github/scripts/mirror-play-apk.cjs",
    line: /T3 Code for Android beta/,
    reason: "Upstream's Play mirror job, guarded to pingdotgg/t3code.",
  },
  {
    path: ".github/scripts/test-delta.cjs",
    line: /github\.com\/pingdotgg\/t3code\//,
    reason: "A maintainer-facing CI comment that links upstream's testing guide.",
  },
  {
    path: "packaging/aur/",
    reason: "Upstream's AUR packages; Up.computer publishes none (publish-aur.yml is guarded).",
  },
  { path: ".github/actions/build-nitro-android/", reason: NITRO },
  { path: "infra/status/README.md", reason: STATUS_PAGE },
  { path: "infra/status/migrations/", reason: STATUS_PAGE },
  { path: "infra/status/src/", reason: STATUS_PAGE },
  {
    path: ".github/workflows/deploy-status.yml",
    line: /status\.t3\.codes/,
    reason: STATUS_PAGE,
  },
  {
    path: ".github/scripts/release-version.cjs",
    line: /name: `T3 Code /,
    reason: "Names upstream's own GitHub releases; our release.yml does not run it.",
  },
  {
    path: ".github/scripts/cli-patches.mjs",
    line: /github\.com\/pingdotgg\/t3code\/releases\/download/,
    reason: "Upstream's CLI release patch builder; our release.yml does not run it.",
  },
  {
    path: ".github/workflows/release-desktop.yml",
    line: /T3 Code/,
    reason: "Upstream's own desktop release, which our release.yml does not call.",
  },
  { path: "apps/mobile/deps/README.md", reason: MAINTAINER_DOC },
  {
    path: "apps/mobile/plugins/android-baseline-prof.txt",
    line: /^# T3 Code Android/,
    reason: "A comment in upstream's startup profile for Android builds; never shown.",
  },
  {
    path: "apps/mobile/modules/t3-native-controls/android/src/main/java/",
    line: /^(?:package|import) com\.t3tools\./,
    reason: "Package names of upstream's native Android code.",
  },
  {
    path: "apps/server/src/provider/antigravityAuthSupport.ts",
    line: /\/\^T3\(\?:CODE\)\?_\//,
    reason: "Matches the T3CODE_ and T3_ environment variables, whose names stay upstream's.",
  },
  {
    path: "packages/contracts/src/environment.ts",
    line: /`T3-Keep-Link-Expiry`/,
    reason: "The name of an HTTP header that linked servers send.",
  },
  { path: "infra/state-key/alchemy.run.ts", reason: STATE_KEY },
  { path: "apps/mobile-nitro/Modules/", reason: NITRO },
  { path: "apps/mobile-nitro/ios/", reason: NITRO },
  { path: "apps/mobile-nitro/android/", reason: NITRO },
  { path: "apps/mobile-nitro/README.md", reason: NITRO },
  {
    path: "apps/mobile/src/i18n/translations/",
    line: /"T3 Account"|your T3 account to set up/,
    reason: NITRO,
  },
  {
    path: "apps/mobile-nitro/src/features/triage/useStartTriage.ts",
    line: /CLI_COMMAND = "npx t3 triage"/,
    reason: NITRO,
  },
  { path: "apps/mobile-nitro/src/cloud/config.ts", line: /relay\.t3\.codes/, reason: NITRO },
  {
    path: "apps/mobile-nitro/src/features/settings/AboutScreens.tsx",
    line: /"https:\/\/t3\.codes\//,
    reason: NITRO,
  },
  { path: "infra/relay/src/monitoring.ts", reason: RELAY_STACK },
  { path: "infra/relay/src/mobileTelemetry/monitoring.ts", reason: RELAY_STACK },
  { path: "infra/relay/src/observability.ts", reason: RELAY_STACK },
  {
    path: "infra/relay/scripts/android-push-smoke.ts",
    line: /T3 Code Android push test/,
    reason: "A maintainer's push smoke test.",
  },
  {
    path: "apps/server/scripts/migrate-dev-db.ts",
    line: /~\/\.t3/,
    reason:
      "The dev database tool reads upstream's ~/.t3 seed data by design (AGENTS.md, Test data).",
  },
  {
    path: "apps/server/scripts/t3-sqlite-state.ts",
    line: /~\/\.t3/,
    reason:
      "The dev database tool reads upstream's ~/.t3 seed data by design (AGENTS.md, Test data).",
  },
  {
    path: "scripts/seed-issue-21397.py",
    line: /~\/\.t3/,
    reason: "A maintainer repro script for upstream's data folder.",
  },
  {
    path: "scripts/dev-runner.ts",
    line: /T3 Code data directory|~\/\.t3/,
    reason:
      "Dev runner help for maintainers; it seeds from upstream's ~/.t3 (AGENTS.md, Test data).",
  },
  {
    path: "apps/web/vite/desktopFrontend.ts",
    line: /\[T3 Code\] Frontend fingerprint/,
    reason: "A Vite dev server log line.",
  },
  {
    path: "scripts/build-desktop-artifact.ts",
    line: /Build a desktop artifact for T3 Code\./,
    reason: "Maintainer CLI help.",
  },
  { path: "scripts/build-npm-launcher.ts", line: /T3 Code CLI\./, reason: CLI_INSTALLER },
  { path: "scripts/npm-launcher/", reason: CLI_INSTALLER },
  { path: "scripts/install.ps1", reason: CLI_INSTALLER },
  {
    path: "scripts/generate-release-notes.ts",
    line: /T3 Code update popover/,
    reason: "A maintainer tool that release.yml does not run.",
  },
  { path: "scripts/metrics/", reason: "Benchmarks; bench@t3.codes commits to throwaway repos." },
  { path: "scripts/e2e.config.ts", line: /com\.t3tools\.t3code\.dev/, reason: MOBILE_TOOLING },
  { path: "scripts/mobile-e2e/", reason: MOBILE_TOOLING },
  { path: "scripts/mobile-native-client.ts", reason: MOBILE_TOOLING },
  { path: "scripts/mobile-showcase.ts", reason: MOBILE_TOOLING },
  { path: "scripts/mobile-showcase-environment.ts", reason: MOBILE_TOOLING },
  { path: "scripts/scenarios/t3-mobile.ts", reason: MOBILE_TOOLING },
  {
    path: "apps/marketing/src/components/home/HeroCopy.astro",
    line: /Regularly synced T3 Code fork/,
    reason: "The home page says that Up.computer is a fork of T3 Code (the user's decision).",
  },
  {
    path: "apps/marketing/src/pages/index.astro",
    line: /Regularly synced T3 Code fork/,
    reason: "The link preview of the home page says the same as the page itself.",
  },
  {
    path: "apps/marketing/src/data/xPosts.ts",
    line: /combines the smoothness of T3's cross-platform experience/,
    reason: "A post from X, quoted word for word.",
  },
];
