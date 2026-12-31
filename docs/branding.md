# Up.computer branding

Up.computer is upstream T3 Code with a thin brand on top. Only what users see, plus the identifiers
that cannot change after release, says Up.computer. Everything internal stays upstream's, so merges
from upstream stay cheap and upstream clients (such as the Swift iOS client) stay compatible.

**Stays upstream:** the `@t3tools/*` package scope, `T3CODE_*` variable names, type, file and
function names, the `t3` npm package and runtime file names, and the pairing and Connect protocol (`/.well-known/t3/environment`,
`urn:t3:...`, JWT `typ` values, the `t3-code` MCP server key (its `serverInfo` name says Up.computer), the Codex
`clientInfo`, relay stack and resource names).

## After every upstream merge

```sh
node scripts/apply-branding.ts   # rewrites T3 copy that came back in
node scripts/check-branding.ts   # fails on any other regression; fix those by hand
```

Resolve merge conflicts in rebranded lines by taking upstream's side, then run the codemod. CI runs
the check (`.github/workflows/branding.yml`), and so does the release preflight.

## Strict by default

check-branding reads every tracked text file, not only the copy pass's folders, and fails on
upstream's names, domains and ids: `T3 Code`, `T3 Connect`, `T3 Chat`, `T3 Tools`, `t3.codes`,
`t3.chat`, `t3.gg`, `t3.sh`, `t3.tools` (links and email addresses), `pingdotgg/t3code`, `T3CodeDev`,
`com.t3tools`, `~/.t3` (and shadow homes like `~/.codex-t3`), `T3's`, "T3 shows" and "T3 wakes".
In the web and mobile clients and `packages/client-runtime` it also fails on "T3" alone as JSX
text or a whole string (a tag or a sample monogram), and on "T3" as a word anywhere in the web,
mobile and desktop English catalogs ("Searched T3 tools"), which are all UI copy; there it also
fails on `T3CODE_HOME` and, in the web and mobile ones, on `t3`, `t3@` and `t3code` (search words
are excepted, `t3.json` is a file).
In the server's, desktop shell's and packages' source it fails on "T3" as a word in any code line, since errors,
notices and agent text live there, and on `T3CODE_HOME` inside the server's messages. In all
shipped source it fails on `npx t3` and on `t3@${...}` after a variable, which run upstream's
package, and on T3's GitHub app `t3-code-for-github`; in the web app also on `t3-black-*` artwork.
Tags are stripped first, so `<strong>T3</strong> Code` counts as `T3 Code`. In user docs and copy files it fails on
upstream's app URL schemes `t3code://`, `t3code-dev://` and `t3code-preview://`; ours are
`upcomputer://` and `upcomputer-dev://`.

It does not read `.repos/`, `node_modules`, lockfiles, binary files or generated code. It skips
tests (nothing ships from them, and a test that pins T3 copy mirrors a source line that is
checked) and comment-only lines (they describe upstream code as upstream wrote it, which also
keeps them out of merge conflicts; in a patch, the patched line's comment). Markdown and JSON have
no comments, so every line counts there; HTML and SVG comments are skipped. The copy pass still
runs over its folders' tests, so `apply-branding` keeps them in step with the source.

Every place where T3 text may stay is in `scripts/lib/branding-exceptions.ts`: a file or folder,
usually narrowed to a line pattern, with a one-line reason. A folder without a pattern is only
for material Up.computer never ships (maintainer docs, evals, upstream's trial Nitro app), never
a whole app or package. The copy pass honors the same list. Entries marked `todo` are user-facing
T3 text that waits for a decision; the check counts them on success. An exception that no longer
excuses anything fails the check, so the list stays current.

When a sync brings a new hit, fix user-facing copy (by a copy rule in `scripts/lib/branding.ts`
if it will come back, otherwise by hand) and add an exception only for what stays upstream's on
purpose.

## Identity that must match V1

Installed V1 apps auto-update into this build and keep their macOS permissions, keychain items and
data only while these values stay exactly as V1 shipped them. The single source is
`packages/shared/src/upcomputerIdentity.ts`; `scripts/upcomputer-identity.test.ts` asserts the V1
literals against it and against the electron-builder config.

| Identity                | Value                                                                                              | Set in                                                                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App id, AppUserModelID  | `computer.up.upcomputer` (dev `.dev`)                                                              | `upcomputerIdentity.ts`, `apps/desktop/src/app/DesktopEnvironment.ts`, `scripts/build-desktop-artifact.ts`, `apps/desktop/scripts/electron-launcher.mjs`                                          |
| Product name            | `Up.computer (Alpha)`, nightly `Up.computer (Nightly)`                                             | `apps/desktop/package.json`, `scripts/build-desktop-artifact.ts`, `DesktopEnvironment.ts` (`APP_BASE_NAME`)                                                                                       |
| URL schemes             | `upcomputer`, `upcomputer-dev`                                                                     | `apps/desktop/src/electron/ElectronProtocol.ts`, `apps/server/src/httpCors.ts`, `packages/shared/src/codexAuthHandoff.ts`, `packages/shared/src/providerAuthReturnUrl.ts`, build config, launcher |
| Home directory          | `~/.upcomputer`, worktrees `.upcomputer`                                                           | `apps/desktop/src/app/DesktopStatePaths.ts`, `apps/server/src/os-jank.ts`, `packages/shared/src/devHome.ts`, `scripts/dev-runner.ts`, `.gitignore`                                                |
| Electron profile folder | `Up.computer`, dev `Up.computer (Dev)`                                                             | `apps/desktop/src/app/DesktopUserData.ts`                                                                                                                                                         |
| Local test build        | `computer.up.upcomputer.localtest`, `UpComputer Local Test`, `~/.upcomputer-local-test`            | `apps/desktop/src/app/UpcomputerStartupEnvironment.ts`, `DesktopEnvironment.ts`, `DesktopUserData.ts`, build config                                                                               |
| Demo build (`-demo.N`)  | `computer.up.upcomputer.demo`, `Up.computer Demo` (menu bar `Up.computer`), `~/.upcomputer-demo`   | `apps/desktop/src/app/UpcomputerStartupEnvironment.ts`, `DesktopEnvironment.ts`, `DesktopUserData.ts`, build config                                                                               |
| Linux names             | executable and WM class `upcomputer`, entry `computer.up.upcomputer.desktop`                       | `apps/desktop/src/app/DesktopEarlyElectronStartup.ts`, build config                                                                                                                               |
| Linux AppStream         | `.deb` metainfo `computer.up.upcomputer.metainfo.xml`, not upstream's `com.t3tools.t3code`         | `apps/desktop/resources/linux/`, `scripts/build-desktop-artifact.ts`                                                                                                                              |
| Package name            | `upcomputer` (NSIS name, updater cache)                                                            | `scripts/build-desktop-artifact.ts`                                                                                                                                                               |
| Update feed             | GitHub releases of `krl-gr/upcomputer`, stable tags `core-vX.Y.Z`, channels `latest` and `nightly` | `.github/workflows/release.yml`, `scripts/build-desktop-artifact.ts` (`GITHUB_REPOSITORY`), `scripts/resolve-previous-release-tag.ts`                                                             |
| Signing                 | V1's Apple and Azure Trusted Signing secrets; passkey profile optional                             | `.github/workflows/release.yml`, `scripts/build-desktop-artifact.ts`                                                                                                                              |
| Telemetry               | V1's Up.computer PostHog project key                                                               | `apps/server/src/telemetry/AnalyticsService.ts` (the check pins its hash)                                                                                                                         |
| Hosted app URL          | `https://up.computer`                                                                              | `packages/shared/src/connectAuth.ts`                                                                                                                                                              |
| Prompt links            | `upcomputer://new`, `https://app.up.computer/new`                                                  | `packages/shared/src/promptLinks.ts`, `apps/web/src/components/promptLinks/`                                                                                                                      |
| Worktree branch prefix  | `upcomputer/`                                                                                      | `packages/shared/src/git.ts`, `packages/contracts/src/settings.ts`                                                                                                                                |
| Release links           | `krl-gr/upcomputer` releases, `core-v` tags                                                        | `apps/web/src/components/desktopUpdate.logic.ts`                                                                                                                                                  |
| Server archives         | `krl-gr/upcomputer` nightlies, Linux only; Stable tags are `core-v`, not upstream's `v`            | `packages/shared/src/cliRelease.ts`, `scripts/install.sh`, `packages/ssh/src/tunnel.ts`                                                                                                           |

## iPhone and Android app

`apps/mobile` is upstream's Expo app, in our pnpm workspace. iOS and Android both carry
Up.computer's identity. `apps/mobile/app.config.upcomputer.ts` applies it to upstream's
finished Expo config (`app.config.ts` calls it on its last line), and
`apps/mobile/app.config.upcomputer.test.ts` fails if a T3 id, host or upstream artwork reaches
the config.

| Identity                 | Value                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| Bundle id                | `computer.up.upcomputer.mobile`, `.dev`, `.preview`; not the desktop's id                       |
| Android package          | the same as the bundle id per variant                                                           |
| Android artwork          | `apps/mobile/assets/upcomputer/`: launcher icon is the send button; dev blue, preview violet    |
| Android launch splash    | the arrow, and the name from `plugins/withUpcomputerAndroidSplashBranding.cjs`                  |
| iOS launch, Welcome mark | `ios-splash.png`, `welcome-mark.png` there: the disc where upstream's 3D "T3" sits              |
| Extensions and app group | `<bundle id>.widgets` (widgets and Live Activities), `<bundle id>.sharing`, `group.<bundle id>` |
| Display name             | `Up.computer`, `Up.computer Dev`, `Up.computer Preview`                                         |
| URL schemes              | `upcomputer`, `upcomputer-dev`, `upcomputer-preview`                                            |
| Connect                  | relay and Clerk from the same public config as desktop (`T3CODE_RELAY_URL`, `T3CODE_CLERK_*`)   |
| Apple team               | `T3CODE_IOS_TEAM_ID`; unset builds have no team                                                 |

Bundle ids are fixed once an App Store or TestFlight record exists: confirm them before either.
EAS submit needs our own App Store Connect record first: `eas.json` names no `ascAppId` until then.
When `T3CODE_IOS_TEAM_ID` is set, the iOS build adds `applinks:app.up.computer` for thread
universal links and the hosted web build adds Up.computer's mobile bundle ids to
`/.well-known/apple-app-site-association.json`. Without a team id, or for passkeys, the iOS build
has no associated domains, no Apple sign-in, no EAS project and no over-the-air updates. Push
and Live Activities go through UpComputer Connect's APNs key. Android likewise has no verified app
links (our domain serves no `assetlinks.json` for our package yet) and no Play record; it gets FCM
push only from a build given our `google-services.json` through `T3CODE_ANDROID_GOOGLE_SERVICES_FILE`.

## User-visible copy and artwork

- **Copy:** `scripts/apply-branding.ts` rewrites "T3 Code" to "Up.computer", "T3 Connect" to
  "UpComputer Connect", a few "T3 thread/server/home" phrases, and the bare "T3" in the HTML
  render tools' and other agent-facing descriptions and errors, and `~/.t3` to `~/.upcomputer`, in the web app, desktop shell, server, shared packages,
  the relay's push text and account deletion email, and the app's native Kotlin and Swift strings
  (phrases only: a bare "T3" in native logs stays). In the relay's copy it also points t3.codes and
  t3.tools links at up.computer and their email addresses at support@up.computer. Rules and scope
  are in `scripts/lib/branding.ts`, the lines it keeps in `scripts/lib/branding-exceptions.ts`.
  Comments are left as upstream wrote them.
- **Translations:** the phrase rules only match English, so check-branding also compares each web,
  desktop and mobile catalog entry with its English source. An entry that says T3 more often than
  the English ("T3-Team", "équipe T3", "T3 팀") fails the check and is fixed by hand. T3 Chat stays.
- **User docs:** the same pass rewrites `docs/user` and the text in its SVG drawings, plus app.t3.codes to app.up.computer and the
  `t3` command to `up`. "T3 Tools" is left alone, because the right fix is never a rename.
  Upstream's install scripts, package managers, release links and images are edited by hand
  after a sync; the strict check catches their text, but not words inside raster screenshots.
- **CLI command:** the desktop app installs the CLI as `up`, so the CLI says `up` too. The
  root command name (`apps/server/src/binCli.ts`) and the PATH lookup behind printed commands
  (`apps/server/src/cli/invocation.ts`) are set by hand and pinned by check-branding. The copy
  pass rewrites `t3` before a subcommand, `--help` or a path everywhere in its scope, and the
  program's name in the CLI's own prose (`apps/server/src/cli/`, not its tests, `binCli.ts` and
  `DesktopCliCommand.ts`). It also turns a release named `t3@${version}` in a message into
  "Up.computer ${version}". The `t3` MCP server and file names stay. `up --version` prints
  `up v<version>` (`apps/server/src/cliVersion.ts`), and the SSH setup (`packages/ssh/src/tunnel.ts`)
  accepts a `t3` on the host only if it prints exactly that, so it never runs upstream's: change
  both together. `npx t3` is not rewritten but fails the check, because the right command depends on the message. A WSL distro has no `up` launcher, so
  its hint keeps `t3`. The web app's Settings row for the command (`CliCommandSettingsRow.tsx`,
  `desktopCliCommand.ts`) says `up` in its toasts, PATH hint and errors, kept by a web copy rule.
- **Remote access command:** upstream's `t3 up` is `remote` here (`up remote` for the user). The
  subcommand name is set by hand in `apps/server/src/cli/up.ts` and pinned by check-branding; the
  copy pass rewrites `t3 up` in code and docs. There is no `up` alias: no release shipped it.
- **Names in code:** `APP_BASE_NAME` in `apps/web/src/branding.ts` and
  `apps/desktop/src/app/DesktopEnvironment.ts` (window titles, about panel, menus), the sidebar and
  Welcome page (`SidebarChrome.tsx`, `WelcomePage.tsx`), `apps/web/index.html`,
  `apps/web/public/manifest.webmanifest`.
- **Theme name:** upstream's "T3 Chat" color theme is called Berry (`label` in
  `packages/shared/src/themePalettes.ts`, and the iPhone picker's translated name in
  `ThemeAppearanceSection.tsx`). Its stored id stays `t3-chat`, so a saved choice survives.
  check-branding pins both.
- **Repository links:** the GitHub star prompt (`GitHubStarPrompt.tsx`), the startup error
  page's issue and reinstall links (`apps/web/src/lib/bootError.ts`), the UpComputer Connect
  troubleshooting link (`packages/contracts/src/environmentHttp.ts`) and that guide's "Report a
  problem" link point at krl-gr/upcomputer or up.computer and are pinned by check-branding, as are
  the hosted-app name in the policy and triage client text (app.up.computer). Upstream's copies point at pingdotgg/t3code, so a sync that takes their side
  would have our users star and file issues on T3 Code. Triage (`up triage` and Triage an
  issue) clones krl-gr/upcomputer at our release tag
  (`core-v<version>`, or `v<version>` for nightlies and older releases, in
  `apps/server/src/triage/TriageService.ts`), and the playbook (`triagePrompt.ts`, kept
  byte-identical to `.github/triage/PLAYBOOK.md`) searches and files issues there with our
  `.github/ISSUE_TEMPLATE/via-triage.yml`. The suggested command is `up triage` (`bootError.ts`,
  `useStartTriage.ts`), and the stale service launcher hint (`apps/server/src/cloud/servicePreflight.ts`)
  says to update the desktop app instead of running T3 Code's installer. check-branding pins all of
  these; upstream's versions use pingdotgg/t3code, `v<version>` tags and `npx t3`. The strict
  scan also fails on `pingdotgg` alone in the apps' and packages' `src` (upstream's org split from
  its repo, as the extracted AppImage update check in `DesktopUpdates.ts` once had it); only the
  audio.cpp downloads are excepted. The phone app links (`MOBILE_APP_URL` for the Welcome page's QR
  code, the Settings phone row) point at up.computer/download and our TestFlight.
- **Artwork from V1:** `assets/prod/upcomputer-*` and `assets/dev/upcomputer-blueprint-*` (nightly
  uses the blueprint too), wired in `scripts/lib/brand-assets.ts`, `DesktopAssets.ts` and the dev
  launcher; `apps/web/public` favicons; the app icon replaces the T3 wordmark in `T3Wordmark.tsx`;
  the DMG backgrounds in `apps/desktop/resources/dmg`. Upstream's files stay in the tree untouched.

## Environment variables

Entry points copy every `UPCOMPUTER_<NAME>` variable to `T3CODE_<NAME>`, and the `UPCOMPUTER_` value
wins when both are set (`packages/shared/src/upcomputerEnv.ts`). They run in `apps/server/src/bin.ts`
and `runCli` in `binCli.ts` (so product entries get them too), the desktop main process
(`UpcomputerStartupEnvironment.ts`, which the backend inherits), `scripts/dev-runner.ts`, `scripts/build-desktop-artifact.ts`, and the
repository `.env` loader (`scripts/lib/public-config.ts`) used by builds. Common ones:

| Set                                          | Same as                              |
| -------------------------------------------- | ------------------------------------ |
| `UPCOMPUTER_HOME`                            | `T3CODE_HOME`                        |
| `UPCOMPUTER_PORT`                            | `T3CODE_PORT`                        |
| `UPCOMPUTER_TELEMETRY_ENABLED`               | `T3CODE_TELEMETRY_ENABLED`           |
| `UPCOMPUTER_DISABLE_AUTO_UPDATE`             | `T3CODE_DISABLE_AUTO_UPDATE`         |
| `UPCOMPUTER_DESKTOP_UPDATE_REPOSITORY`       | `T3CODE_DESKTOP_UPDATE_REPOSITORY`   |
| `UPCOMPUTER_RELAY_URL`, `UPCOMPUTER_CLERK_*` | `T3CODE_RELAY_URL`, `T3CODE_CLERK_*` |
| `UPCOMPUTER_DEV_AUTH_TOKEN`                  | `T3CODE_DEV_AUTH_TOKEN`              |

## Release and Connect

- `.github/workflows/release.yml` is V1's standalone core release on the v2 tree; upstream's
  `release-desktop.yml` is unused. `deploy-relay.yml` runs only once `RELAY_DOMAIN` or
  `RELAY_API_ZONE_NAME` is set.
- UpComputer Connect runs upstream's relay as is. See
  [UpComputer Connect setup](./operations/upcomputer-connect-setup.md).
