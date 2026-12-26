# Install Up.computer

Up.computer runs coding agents on your computer and lets you control them from its
desktop, web or phone app. Set up the machine where the agents will work first.

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread.
You can launch Up.computer first and set up providers from **Settings → Providers**.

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

Open **Settings → Providers**, select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**. The mobile app lists each account once for all your environments: tap one, then an environment, to turn it on, sign in, or change its settings and environment variables. **Add provider** adds another account or provider to the environments you choose. If Codex, Claude or Antigravity is missing on an environment, you can install it there as you sign in. The same page updates a provider that is behind, or shows the command to run when Up.computer can't update that installation.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during Up.computer's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 up serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [Getting started](./getting-started.md): your first chat, task and worker.
- [User guide index](./README.md): overview of how Up.computer works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Running in the background](./background-service.md): keep a host available.
- [Updating Up.computer](./updating.md): keep apps, servers, and providers up to date.
- [Managed policy](./managed-policy.md): configure Up.computer for everyone on a machine.
