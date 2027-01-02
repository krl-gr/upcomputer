# Install Up.computer

Up.computer runs coding agents on your computer and lets you control them from its desktop, web or phone app. Set up the computer with your code first.

[Download the desktop app](https://up.computer/download) and open it. It uses the coding agent you already have, or sets up OpenCode with a free model: see [first launch](./welcome-page.md#first-launch-of-the-desktop-app). To connect another [provider](#providers), open the [Welcome page](./welcome-page.md) from **Settings → About** and choose **Set up**. Then choose [New thread](./thread-sidebar.md#start-a-thread) and pick a project. [Getting started](./getting-started.md) walks you to your first finished task.

## Command line

The `up` command comes with the desktop app (see [below](#the-up-command)). On a
Linux server without a desktop, [install it on its own](#linux-server-without-a-desktop).

| Task                                  | Command                                                                 |
| ------------------------------------- | ----------------------------------------------------------------------- |
| Start the server and open the web app | `up` (or `up ./my-project`)                                             |
| Start the server without a browser    | `up serve`                                                              |
| Use it from your other devices        | `up remote` ([Remote access](./remote-access.md))                       |
| Keep it running in the background     | `up service install` ([Background service](./background-service.md))    |
| Reclaim database space                | `up doctor` ([Details](./background-service.md#reclaim-database-space)) |

If `up` reports a server is already running, connect with `up pair` or pass a separate
`--base-dir`. Run `up --help` for all commands.

### Linux server without a desktop

For a rented server or a computer without a screen, install only the Up.computer server
and its `up` command. This download is in Nightly builds only for now, for Linux on x64 and arm64:

```bash
curl -fsSL https://up.computer/install.sh | sh
up remote
```

Run it as your normal user, not as root. `up` goes to `~/.local/bin`; if that folder is not on
your `PATH`, the installer prints the command that adds it. `up remote` keeps Up.computer running
in the background and connects your other devices ([Remote access](./remote-access.md)).

- **Use the Nightly desktop app with it.** A Stable app can't update this server to its own version.
- **Providers**: Install and sign in to your coding agents on the server ([Providers](#providers)).
- **Browser**: Run `sudo up browser setup` once ([Browser host setup](./remote-access.md#browser-host-setup)).
- **Not available without a desktop**: computer use. Android devices need the Android tools on the server ([Devices](./devices.md#host-prerequisites)).
- **System**: It needs glibc, so it does not run on Alpine Linux.
- **Update or remove**: Run `up update` or `up uninstall`. Your chats and settings stay in `~/.upcomputer/userdata`.

Set `T3CODE_VERSION=<version>` before `sh` to install an exact Nightly version.

## Desktop app

Download Up.computer for macOS, Windows or Linux from
[up.computer](https://up.computer/download) or from
[GitHub Releases](https://github.com/krl-gr/upcomputer/releases). On Debian and
Ubuntu, install the `.deb` with `sudo apt install ./Up.computer-*.deb`.

The desktop app updates itself. The `.deb` asks for your password to install
each update. If your desktop has no password prompt, the update fails. Download
the new `.deb` and install it the same way.

### The `up` command

The desktop app includes the `up` command-line tool. To run it from any
terminal, open **Settings → About** and choose **Install** next to
**up command**. On macOS and Linux it adds an `up` link to a folder on your
`PATH`; on Windows it adds the app's command folder to your `PATH`. Open a new
terminal afterwards. **Remove** takes it off again.

- **Open a folder in the running desktop app**: Run `up app` (or `up app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar. Browsers do not share folder paths, so in the web app use **Add project** instead.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). Up.computer manages its own server runtime inside WSL automatically. The `up` command installs on Windows, also with **WSL only** on.

## Mobile app

Up.computer for iPhone (TestFlight) and Android (APK) is in beta. Get both from
[up.computer/download](https://up.computer/download/). Android asks you to allow installs from
your browser.

Your agents keep running on your computer. The phone connects to it with UpComputer Connect, your
local network or Tailscale. See [Remote access](./remote-access.md).

## Providers

In **Settings → Providers**, select the machine running your agents. Choose **Add provider** for another account. If the service can't find a working CLI, set **Command** to its absolute path on that machine.

| Provider           | Install and authenticate                                                                                                                | Guide                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**          | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**         | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**     | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**    | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**       | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**           | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**             | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**      | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**             | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **GitHub Copilot** | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the Welcome page or Settings.   | [GitHub Copilot](./providers-copilot.md)  |
| **ACP Registry**   | Add other agents in **Settings → Providers → Add provider → More agents**.                                                              | [ACP](./providers-acp.md)                 |

### Provider check timeouts

If a working CLI times out, set `T3CODE_CODEX_PROBE_TIMEOUT_MS=60000` on the server or in [`service.env`](./background-service.md#configure-the-service-environment) and restart. Replace `CODEX` with `CLAUDE`, `CURSOR` (Grok Build), `ANTIGRAVITY`, `KIRO`, `FX`, `PI`, `MUSE`, `OPENCODE`, `COPILOT` or `ACP_REGISTRY`.

## Import projects and conversations

Open **Settings → Projects → Import projects and their threads** on the right environment, or **Settings → About → Welcome page → Open**. Choose **Review all** for Claude Code, Codex and Pi sessions active in the last 30 days. Enable Pi under **Add more agents** first. For your home, Downloads or temp directory, add the folder as a project first.

Repeat for more than 100 conversations or 4 GiB per project. Import skips duplicates and inactive sessions older than 30 days. It also skips sessions over 4 GiB, 100,000 records or 32 MiB of retained history. Imported threads keep the first prompt and recent messages (200 total), omitting attachments and tool activity. For projects and threads from Up.computer, see [Coming from Up.computer](./getting-started.md#coming-from-t3-code). For an old Up.computer database, see [V1 recovery](./updating.md#recover-v1-threads).
