---
# Publishes this page at the docs site's root.
slug: index
---

# Up.computer user guide

Up.computer runs the coding agents on your computer or server and gives them one app on **desktop**, **web** (`app.up.computer` or local) and **phone** (iPhone and Android, in beta). You can chat with an agent, or turn a chat into a task that a worker does in the background.

1. [Install Up.computer](./install.md) on the computer with your code. On [first launch](./welcome-page.md#first-launch-of-the-desktop-app) it uses the [coding agent](./install.md#providers) you already have, or sets up a free one.
2. Choose [New thread](./thread-sidebar.md#start-a-thread) and pick a project in its heading. For parallel work in a Git repo, choose **New worktree** to give each thread its own branch and files.
3. Check the [permission mode](./permission-modes.md) before sending your request.

To work from a [phone or browser](./remote-access.md), keep that computer awake. Each computer running your agents is an **environment**.

![Desktop, web, and phone clients connect to the Up.computer server on your host, which drives the coding agents installed there; agents talk directly to your provider](./images/how-it-works.svg)

## Documentation index

### Getting started

- [Getting started](./getting-started.md): from install to your first task done by a worker
- [Install, sign in and import conversations](./install.md)
- [First launch and the Welcome page](./welcome-page.md)
- [FAQ and licenses](./faq.md)

### Everyday workflow

- [Start, move, group or snooze threads](./thread-sidebar.md)
- [Messages, attachments, activity log and rewind](./composer.md)
- [Permission modes](./permission-modes.md)
- [Git, diffs, pull requests and issues](./source-control.md)
- [Subagents and delegation](./subagents.md)
- [Terminal](./terminal.md)

### Tasks, workers, bots and automations

- [Tasks and the planner](./tasks.md): statuses, tags, your own tasks and your days
- [Workers](./workers.md): agents that do tasks in the background, and how to talk to a run
- [Bots](./bots.md): one permanent chat with its own memory
- [Automations](./automations.md): tasks created on a schedule
- [Artifacts](./artifacts.md): pages and documents your bots keep up to date

### Workspace tools & media

- [Browser, profiles and recordings](./browser.md)
- [Devices](./devices.md)
- [Visual replies and MCP apps](./html-renders.md)
- [SnapShots](./snap-shot.md)
- [Voice input](./voice-input.md)
- [Prompt links](./prompt-links.md)

### Projects, automation & customization

- [Project settings, cleanup and scheduled prompts](./project-settings.md)
- [Project configuration (`t3.json`) and actions](./t3-json.md)
- [Projects with several repositories](./multi-repo-projects.md)
- [Workflows](./workflows.md)
- [Text generation models](./text-generation.md)
- [MCP servers and skills](./tools.md)
- [Appearance and themes](./appearance.md)
- [Custom frontends on desktop](./custom-frontends.md)
- [Shortcuts and keyboard focus](./keybindings.md)

### Providers

- [Codex](./providers-codex.md)
- [Claude](./providers-claude.md)
- [Grok Build](./providers-grok.md)
- [Antigravity](./providers-antigravity.md)
- [OpenCode](./providers-opencode.md)
- [Kiro](./providers-kiro.md)
- [Pi](./providers-pi.md)
- [Muse Code](./providers-muse.md)
- [fx](./providers-fx.md)
- [GitHub Copilot](./providers-copilot.md)
- [ACP providers](./providers-acp.md)

### Remote, mobile & integrations

- [Remote access, guest links, phone alerts and moving threads](./remote-access.md)
- [UpComputer Connect troubleshooting](./t3-connect-troubleshooting.md)
- [Connect outside agents over MCP](./outside-agents.md)
- [Secrets and headless 1Password](./secrets.md)

### Operations, monitoring & admin

- [Running Up.computer in the background](./background-service.md)
- [Updates, tracks and V1 recovery](./updating.md)
- [Usage, pricing and limits](./usage.md)
- [Diagnostics and power](./diagnostics.md)
- [CLI reference (`up`)](./cli.md)
- [Product usage data, feedback and surveys](./telemetry.md)
- [Managed policy](./managed-policy.md)
