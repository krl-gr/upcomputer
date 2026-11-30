# OpenCode

Run OpenCode **1.14.19+** or **OpenCode 2.0.18+** in Up.computer. Install and authenticate OpenCode on the server machine, then enable it in **Settings → Providers** (see [provider setup](./install.md#providers)).

On a new installation, the Up.computer desktop app installs OpenCode for you (see
[first launch](./welcome-page.md#first-launch-of-the-desktop-app)). That copy lives
in the app's own data directory, under `tools/opencode`, and is the binary path in
OpenCode's provider settings. It does not replace an OpenCode you install yourself;
to use yours instead, set its path there. The app's copy is updated with app releases,
not by **Update now**.

## OpenCode 1.x vs. 2.x

Up.computer detects your installed version automatically. OpenCode 1.x has **Limited support**,
except the copy the desktop app installs, a 1.x release that Up.computer pins and tests.

- OpenCode 2 ships as a separate package (`@opencode/cli`, e.g. `npm install -g @opencode/cli`). Up.computer's provider updates upgrade your installed package without switching 1.x to 2.x.
- Do not run 1.x and 2.x side by side on the same machine: OpenCode 2 converts the shared database on first run. Existing 1.x threads continue on 2.x.

## Local or external server

- **Managed local server** (default): Leave **Server URL** empty. Uses your configured password, `OPENCODE_SERVER_PASSWORD`, or a generated password.
- **External server**: Set **Server URL** and password in provider settings (does not forward local `OPENCODE_SERVER_PASSWORD`).
- **Updating a local service**: When **Server URL** points to a local OpenCode background service (using its exact host/port—`127.0.0.1` for `0.0.0.0`, `[::1]` for `[::]`, not `localhost`), Up.computer upgrades the CLI and restarts the service (interrupting active turns; configure service env vars with `opencode service set env <name> <value>`). Other external servers must be restarted manually.

## Compaction, approvals, and catalog refresh

- **Compaction**: Send `/compact` manually, or configure `compaction` (`auto`, `buffer`, `keep.tokens`) in `opencode.json` on OpenCode 2.
- **Approvals**: Follows [permission modes](./permission-modes.md); **Auto** behaves like **Supervised**. Reading `.env` / `.env.local` asks for approval in restricted modes (`.env.example` is allowed). **Allow for workspace** applies across all OpenCode sessions sharing that workspace—use **Allow once** on shared servers.
- **Refreshing config**: Click **Refresh provider status** (web/desktop) or **Refresh models** (mobile) after auth/config changes. Local helper caches clear after 30 seconds of inactivity; external servers may need a restart. Project-specific models in `opencode.json` load when opening that project's model picker.
