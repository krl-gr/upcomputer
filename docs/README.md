# Up.computer docs

## Getting started

- [Getting started](./user/getting-started.md): from install to your first task done by a worker.
- [Install Up.computer](./user/install.md)
- [First launch and setup](./user/welcome-page.md)
- [FAQ](./user/faq.md)
- [Threads from older Up.computer versions](./user/thread-migration.md)

## Using Up.computer

- [Messages and context](./user/composer.md)
- [Working with threads](./user/thread-sidebar.md)
- [Diffs and workspace files](./user/diffs.md)
- [Subagents and delegation](./user/subagents.md)
- [Activity log](./user/activity-log.md)
- [Permission modes](./user/permission-modes.md)
- [Terminal](./user/terminal.md)
- [Source control](./user/source-control.md)
- [Project settings](./user/project-settings.md)
- [Project config (`t3.json`)](./user/t3-json.md)
- [Multi-repo projects](./user/multi-repo-projects.md)
- [Appearance and themes](./user/appearance.md)
- [Custom frontends on desktop](./user/custom-frontends.md)
- [Keyboard shortcuts](./user/keybindings.md)
- [Keyboard focus](./user/keyboard-focus.md)
- [Voice input](./user/voice-input.md)
- [Text generation models](./user/text-generation.md)
- [Workflows](./user/workflows.md)
- [MCP servers and skills](./user/tools.md)
- [SnapShots](./user/snap-shot.md)
- [Visual replies](./user/html-renders.md)
- [Prompt links](./user/prompt-links.md)
- [Built-in browser](./user/browser.md)
- [Import browser sessions](./user/browser-import.md)
- [Use Up.computer as your default browser](./user/default-browser.md)
- [Devices](./user/devices.md)
- [Usage and limits](./user/usage.md)
- [Secrets](./user/secrets.md) ([1Password service account](./user/secrets-1password-service-account.md) ·
  [1Password Connect](./user/secrets-1password-connect.md))
- [Product usage data](./user/telemetry.md)
- [Managed policy](./user/managed-policy.md)
- [Remote access](./user/remote-access.md)
- [Mobile notifications](./user/mobile-notifications.md)
- [Guest links](./user/guest-links.md)
- [UpComputer Connect troubleshooting](./user/t3-connect-troubleshooting.md)
- [Outside agents (MCP)](./user/outside-agents.md)
- [Running in the background](./user/background-service.md)
- [Command line (`up`)](./user/cli.md)
- [Maintenance and diagnostics](./user/diagnostics.md)
- [Updating Up.computer](./user/updating.md)
- [Portable handoffs](./user/portable-handoffs.md)
- [Question attachments](./user/question-attachments.md)
- [Open source licenses](./user/open-source-licenses.md)

[All user guides](./user/README.md) has the full index.

## Tasks, workers, bots and automations

- [Tasks and the planner](./user/tasks.md): statuses, tags, your own tasks and your days.
- [Workers](./user/workers.md): agents that do tasks in the background, and how to talk to a run.
- [Bots](./user/bots.md): one permanent chat with its own memory.
- [Automations](./user/automations.md): tasks created on a schedule.
- [Artifacts](./user/artifacts.md): pages and documents your bots keep up to date.

## Agents

- [Codex](./user/providers-codex.md) · [Claude](./user/providers-claude.md) ·
  [Grok Build](./user/providers-grok.md) (formerly Cursor) ·
  [OpenCode](./user/providers-opencode.md) · [Antigravity](./user/providers-antigravity.md) ·
  [Kiro](./user/providers-kiro.md) · [Pi](./user/providers-pi.md) ·
  [Muse Code](./user/providers-muse.md) · [fx](./user/providers-fx.md)
- [ACP providers](./user/providers-acp.md): agents from the ACP Registry or a local ACP command.

---

## Working on Up.computer

Start with the [development runbook](./operations/00_development.md),
[contribution policy](../CONTRIBUTING.md), and [trademark policy](../TRADEMARK.md).

Internal docs preserve architectural decisions, trust boundaries, conventions, and cross-cutting
traps that the source alone does not explain. Most code changes do not need an internal
documentation update. Follow the [documentation rules](../AGENTS.md#documentation) before adding
anything.

### Internals (in reading order)

- [00 · Glossary](./internals/00_glossary.md)
- [01 · Architecture](./internals/01_architecture.md)
- [02 · Effect services](./internals/02_effect-services.md)
- [03 · Providers](./internals/03_providers.md)
- [04 · Environment auth](./internals/04_environment-auth.md)
- [05 · Remote environments](./internals/05_remote.md)
- [06 · UpComputer Connect](./internals/06_t3-connect.md)
- [07 · Server updates](./internals/07_server-updates.md)
- [08 · Product analytics](./internals/08_product-analytics.md)
- [09 · Connection runtime](./internals/09_connection-runtime.md)
- [10 · Web UI](./internals/10_web-ui.md)
- [11 · Mobile layout](./internals/11_mobile-layout.md)
- [12 · Mobile navigation](./internals/12_mobile-navigation.md)
- [13 · Mobile development lifecycle](./internals/13_mobile-development.md)
- [14 · Translating the UI (i18n)](./internals/14_i18n.md)
- [15 · Testing](./internals/15_testing.md)
- [16 · Performance regression checks](./internals/16_performance-regressions.md)
- [17 · Scripts](./internals/17_scripts.md)

### More internals

- [Product flags](./internals/product-flags.md)
- [Branding](./branding.md)
- [Up.computer's analytics events](./internals/product-analytics.md)
- [Adding a provider](./internals/adding-a-provider.md)
- [Instruction updates](./internals/instruction-updates.md)

### Runbooks

- [00 · Development and local builds](./operations/00_development.md)
- [01 · Dev container](./operations/01_devcontainer.md)
- [02 · Connect setup (upstream)](./operations/02_connect-setup.md)
- [03 · Release (upstream)](./operations/03_release.md)
- [04 · Observability](./operations/04_observability.md)
- [05 · Relay observability](./operations/05_relay-observability.md)
- [Upstream sync](./operations/upstream-sync.md)
- [UpComputer Connect setup](./operations/upcomputer-connect-setup.md)
- [Up.computer release](./operations/release.md)
- [Phone app beta builds](./operations/upcomputer-mobile-beta.md)

### User guides for features Up.computer hides

These pages describe upstream features that the Up.computer build does not show (see
[product flags](./internals/product-flags.md)). They stay so upstream syncs stay cheap.

- [Triage an issue](./user/triage.md): hidden by the `triage` flag.
- [Home Screen widgets](./user/home-screen-widgets.md): needs the `home_widgets` server flag, and
  our phone app cannot place the widgets yet.
