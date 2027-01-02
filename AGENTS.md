# Up.computer

Up.computer is a GUI for coding agents built on upstream T3 Code (`pingdotgg/t3code`, git remote `upstream`). A Node WebSocket server connects web, desktop, and mobile clients to provider CLIs and SDKs. On top of upstream it adds tasks and task agents, bots, the planner, computer use, UpComputer Connect (our own relay deployment) and its own onboarding, look and telemetry.

## Living on upstream

Most of this repository is upstream's code, and we sync it every few days. Every change here should keep the next sync cheap:

- Put our features in our own packages and folders (`packages/tasks-*`, `packages/computer-use-*`, the product surface folders in `apps/web/src`), and our tests in `*.upcomputer.test.ts` files.
- Hide upstream features instead of deleting them, and replace upstream UI through a product surface: [product flags](docs/internals/product-flags.md). A hook inside an upstream file stays a line or two.
- Internal names stay upstream's: the `@t3tools/*` package scope, `T3CODE_*` variables, the `t3` MCP server and protocol names. Only what users see says Up.computer: [branding](docs/branding.md).
- Syncing: [upstream sync](docs/operations/upstream-sync.md).

What upstream cares about, we keep: performance without compromise (no needless websocket payloads, GPU-spiking animations or slow lists), remote readiness (local network, Tailscale, UpComputer Connect), and features that work on web and desktop. The iPhone app (`apps/mobile`, upstream's Expo app with our identity) is in the workspace, so CI checks it too.

## Principles

From upstream's maintainer, and ours too: I like ambitious ideas, simple systems, and software that feels obvious. Do not preserve complexity just because it already exists. Do not introduce machinery because it looks architecturally impressive. Understand the real constraint, then fight for the smallest model that makes the correct behavior unsurprising.

Channel both "measure twice, cut once" and "yagni". Fight scope creep. Try to honor the dev's intent in both a minimal and realistic fashion.

The rest of this document is meant to help you navigate the codebase and make changes effectively. Think of these instructions less as "hard rules", more as "good defaults". The developer's preferences should be able to override anything here.

Of note: most contributions come from Up.computer itself, often controlled remotely. Be careful about accessing data, killing dev servers, and anything else that may damage the Up.computer instance the developer is using.

## Terminology

- **you** means the agent reading this file. **We, us and maintainers** means the people building Up.computer.
- **user** means the person using Up.computer to direct coding agents. **agent** means a coding agent running inside Up.computer.
- **provider** means the agent runtime we talk to (Codex, Claude, Grok Build, OpenCode). **client** means the web, desktop or mobile UI.
- **environment** means one running server and the machine, files, provider credentials and state it owns. **project** is a workspace record in it, rooted at a directory.
- **thread** is the durable conversation and work history. **turn** is one user-to-agent cycle with its follow-up work, such as the checkpoint.
- **home** means the base data directory, `~/.upcomputer` (`T3CODE_HOME` overrides it). Runtime state lives in its `userdata` directory.

## Before you propose or ship

- **Fix the cause before adding UI.** Try a better default, automatic detection, or removing the confusing state. Don't propose new steps, settings, warnings or badges unless asked. Honest errors and a warning before deleting data are fine. Never make the everyday view worse for a rare case.
- **Protect the core paths:** startup, opening a thread, sending a message, starting a turn, streaming. If the normal case now waits on anything new, time it before and after in a repo the size of this one and put both numbers in the PR. A rare bug does not justify a delay on every message.
- **Protect mobile updates and GitHub quota.** Before you call a PR ready, check whether it changes the `apps/mobile` native fingerprint or makes more GitHub requests. If it does, say so first.
- **Don't kill the user's work.** Restarting a provider session can kill dev servers, databases and jobs. Before a restart the user didn't ask for (compaction, suggestions, updates, cleanup), check for them and skip it if any are running.
- **Don't bury the cost.** Right after the problem and fix, say what gets slower, restarts, disappears, changes by default, or went untested on a main path. Use plain words. If there is nothing, add nothing.
- **Trust the model.** Give agents the goal, context and tools, and try the simplest instruction first. Add prompt rules, output repair or restrictions only for a failure you have seen in a current model.
- **Keep the diff the size of the ask.** If it doubles, stop, look for a simpler design, and tell the developer. Fix review findings a real user would hit, plus data loss and your own regressions. Decline the rest with a reason. Never edit review rules to pass review.
- **Finish the job.** "Revert it" includes opening the PR, with no screenshots. If it isn't clear what to revert, ask first. Say "fixed" only after you saw it fail and then pass. If a change touches saved data or sign-in, test it on a copy of an existing install.

## Protect the running app

Use your judgment on defaults. If the developer's request conflicts with a rule here, follow the request and say which rule you broke. Still ask before losing data, opening a security hole, touching the live install, publishing a release, or changing other people's PRs.

- `~/.upcomputer/userdata` is the developer's real Up.computer database, in use while you work (`~/.upcomputer-local-test` and `~/.upcomputer-demo` belong to test builds). Never serve from it, open it read-write, clean it up or symlink it into dev, and do not copy from it unless the developer asks.
- Keep servers, Metro and builds attached to your shell unless asked otherwise. Use the harness stop command (`vp` may leave children running). Never kill by name, path or pattern. Only kill a PID captured at launch or, on Linux, the owner of your port from `ss -H -ltnp` after verifying `/proc/<pid>/cwd` is your worktree.
- Bound ad hoc build, bundle and replay loops. On Linux use `systemd-run --user --scope --quiet --collect --slice-inherit -p MemoryMax=4G -p MemorySwapMax=0 -- timeout -k 10 300 <command>`. Where unavailable, cap item count and runtime. After exit 137, shrink the job before retrying.

## Working locally

- Wait while `.t3/setup-running` names a live PID. Never race installs. Check `.t3/setup-failed` for errors. If no `.t3/setup-*` marker exists, run `vp i`. Put extra worktrees next to this one and remove them when done.
- [Dev setup, ports and auth](docs/operations/00_development.md). Keep browser dev single-origin for remote users. Leave `VITE_HTTP_URL` and `VITE_WS_URL` unset: setting them bakes localhost into the bundle and breaks every remote browser.
- In a linked worktree, dev state defaults to its gitignored `.upcomputer`, even when `T3CODE_HOME` is set. A plain clone or the main checkout uses `~/.upcomputer/dev`. To isolate one, run `vp run dev --home-dir .upcomputer` from the repo root.
- To share, run `vp run dev --share --home-dir .upcomputer` from the repo root and give the user the full `pairingUrl:` unopened. Never consume their link or configure `tailscale serve` manually. Mint a replacement with `node apps/server/src/bin.ts pair --base-dir .upcomputer` from the same root.

## Test data

Upstream's seeding and `vp run migrate-dev-db` copy from T3 Code's `~/.t3/userdata`, which an Up.computer machine usually does not have, so dev starts empty; pass `--no-seed` (or `T3CODE_DEV_SEED=0`) to say so. For realistic data, build it in your own home with `--home-dir`, or ask the developer for a copy. Migration replaces the destination database: stop the target dev server and check disk space first.

## Hit every surface

The most common defect here is fixing only the path you tested.

- Ship user-visible changes together on web, desktop (Electron wraps web) and `apps/mobile`, the mobile client we ship. Upstream's `apps/mobile-nitro` will supersede it; we do not ship it yet, so our own features do not need it. Follow [client parity](docs/internals/18_client-parity.md). Only platform-specific work or a missing existing feature excuses an omission. Never defer a client on a new feature. Core shortcuts include iPad hardware keyboards.
- Check chat, Settings, command palette and keybindings. Every way in needs a way out and a way to see it (snooze, find snoozed threads, unsnooze). Check local, remote, relay and tunnel use across devices and environments.
- Decide support for each [provider adapter](docs/internals/03_providers.md). Gate behavior on capabilities and keep accounts separate by provider instance.
- Put non-rendering client logic in `packages/client-runtime` even for one client. Search the runtime and every app for copies and fix them together.
- Add each command field to both the wire schema in `packages/contracts` and the matching MCP input. Expose user commands through a shared service reachable by MCP and scheduled tasks.
- [Translate UI changes](docs/internals/14_i18n.md). Run `vp run i18n:generate` in each affected app (`apps/web`, `apps/desktop`, or `apps/mobile` for both mobile clients). Translate the catalogs and run `vp run i18n:check` at the root. Marketing uses `apps/marketing/src/i18n`.

## Taste

Consult the [internal docs](docs/README.md#internals) for unfamiliar constraints or when crossing a trust boundary.

- Complexity belongs at the adapter boundary. Orchestration stays pure, UI stays dumb. Prefer inferred types. Avoid `any`.
- Keep contracts to schemas and small derived helpers. Use `packages/shared` subpath exports for server/client utilities. No barrel exports in `packages/shared`.
- In `apps/server`, keep transport handlers thin. Use [Effect services](docs/internals/02_effect-services.md) with `Effect.fn("Service.operation")`. For Effect API questions see `.repos/effect/LLMS.md`. Never edit or import vendored `.repos/` references. For sparse checkouts use `git show origin/main:.repos/<path>`.
- Client mutations use `createEnvironmentRpcCommand`. Declare protected methods in `CLIENT_GUARDED_RPC_SCOPES`, gate UI with `permissionAtom` and enforce access on the server. Keep raw RPC clients inside `rpc/`.
- [Web UI primitives](docs/internals/10_web-ui.md) own their styling. Derive state during render and act in handlers. Reserve effects for external synchronization and explain each with `// oxlint-disable-next-line t3code/no-unreasoned-state-sync -- <why>`. Avoid continuously repainting animations. They peg the GPU on high-refresh displays.
- Read [SECURITY.md](SECURITY.md) before audits or report triage. For auth, MCP, guest links and assets, check the [trust boundaries](docs/internals/04_environment-auth.md).

## Verifying

- Run `vp test run <files>` and `vp run check <paths>`. Omitting paths checks the entire workspace (~12 GB RAM). Plain `vp lint` and `vp check` fail on the `effecttsgo` plugin. Run Effect snippets from the owning package. Before pushing run `vp run check:changed`. Leave repo-wide checks to CI unless asked.
- Prove every fix. Keep tests only for [realistic, consequential regressions](docs/internals/15_testing.md#what-to-test) missed by existing checks. Extend existing coverage at one layer. Avoid standalone test files for single fixes. Cosmetic polish needs captures only. Keep focused coverage for orchestration, persistence, auth, git safety and provider protocols. Drain async work without sleeps or polling. Use [browser tests](docs/internals/15_testing.md#web-browser-tests) only for behavior that needs a browser. For real-app proof see [Scenarios](docs/internals/15_testing.md#scenarios).
- For visible changes the primary agent walks the integrated flow in a real client, inspects layout and interactions, and fixes rough edges. Use `test-t3-app` or `test-t3-mobile`. Subagents never launch dev servers. Run `vp run mobile:install <ios|android> [device-id]` before Metro. Use free Replay (dev) unless the behavior requires a real provider, then choose its cheapest suitable model.
- Before changing model-facing instructions, MCP descriptions or schemas, or generated titles, read [evals/README.md](evals/README.md) and run the relevant evals. For behavior bugs add a case that fails before the fix and passes afterward.

## Pull requests

- Only open a PR when asked. "Revert it", "ship it" and "get this in" count as asking. One request, one PR unless asked to split. Check `git remote get-url origin` before forge commands and use the matching tools. See [contribution policy](CONTRIBUTING.md#one-problem).
- Use a plain conventional title and the [PR template](.github/pull_request_template.md), including **Surfaces**, verification and model/harness credit. Capture before/after images for UI changes, except reverts, and a short video for motion or timing. Upload PR evidence to GitHub. Never commit PR-only assets.
- End commit messages with all `Co-authored-by` lines together: no blank line between them, nothing after them. GitHub drops the credit of any line outside the last paragraph.
- When babysitting, call `watch_pull_request` and end the turn. Never poll. Verify findings against source, fix real ones and explain dismissals. Stay quiet until something changes. Stop when bots are green on the latest commit.

## Documentation

Correct outdated guidance in place. Most changes need no new docs.

- Keep `docs/internals/` for durable decisions, cross-component constraints and traps the code can't explain. Link to source. Skip field lists, control flow, file catalogs and PR summaries. Comment only on a constraint the code cannot show (1–4 lines).
- `docs/user/` helps users accomplish tasks. Maintainer runbooks belong in `docs/operations/`. Track work in issues or project items. Keep plans, research and scratch files outside the worktree.
- Write user docs in the shipped product's voice, without implementation details. No em dashes in UI copy, docs or commit messages; use a period, comma or colon.

## Where code lives

- `apps/server`: WebSocket, event-sourced orchestration, providers, checkpointing. `apps/web`: React/Vite UI, wrapped by `apps/desktop`. `apps/mobile`: upstream's React Native app, rebranded. `apps/marketing`: our site. `apps/docs`: upstream's user guide site, never deployed here.
- `packages/tasks-*`: tasks, task agents, bots and the planner. `packages/computer-use-*`: computer use. `infra/relay`: UpComputer Connect.
- `packages/contracts`: wire contracts. `packages/shared`: server and client utilities. `packages/client-runtime`: client connection and domain state shared by web and mobile.
- Our own docs: [product flags](docs/internals/product-flags.md), [branding](docs/branding.md), [Up.computer's analytics events](docs/internals/product-analytics.md), [release](docs/operations/release.md) and [upstream sync](docs/operations/upstream-sync.md).
