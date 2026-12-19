# CLI reference (`up`)

The `up` command runs and manages Up.computer servers, background services, remote access, threads, workflows, and diagnostics. Run `up --help` or `up <command> --help` for full flags.

See [Install Up.computer](./install.md#command-line) for installation.

## Running and connecting

| Command                  | Description                                                                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `up [path]` / `up start` | Start a foreground server and open the web app (optionally in a project directory).                                                      |
| `up serve`               | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                             |
| `up app [path]`          | Open a directory as a project/thread in the running desktop app.                                                                         |
| `up remote`              | Interactive setup for remote access (UpComputer Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `up connect`             | Manage UpComputer Connect (`up connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).                     |
| `up status`              | Show how other devices can reach this host (`--json`).                                                                                   |
| `up pair`                | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                            |

## Background service and updates

| Command               | Description                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `up service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `up update [version]` | Update `up` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                                    |
| `up install`          | Install this version as the `up` command. To install the background service, run `up service install`.                                              |
| `up uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.upcomputer/userdata` and `service.env`).                                |

## Threads, projects, and workflows

| Command       | Description                                                                                                                                                                                                                |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `up thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `list`; supports `--wait`, `--json`, `--worktree`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-t3-thread). |
| `up project`  | Manage projects on the host (e.g. `up project add <path> --track <folder>`).                                                                                                                                               |
| `up workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                     |

## Environments, auth, themes, and policy

| Command          | Description                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `up environment` | Name this environment on every device (`up environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `up auth`        | Manage pairing codes, sessions, and UpComputer Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                        |
| `up theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                   |
| `up policy`      | Validate, inspect, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`).                                             |

## Diagnostics and maintenance

| Command            | Description                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| `up doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `up browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `up browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `up trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `up triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Up.computer triage playbook.           |
| `up feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
