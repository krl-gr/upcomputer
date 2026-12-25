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
- When you steer an active turn in OpenCode 2, Up.computer asks OpenCode to move blocking shell commands and eligible Code Mode scripts to the background. OpenCode can then read your message while the work continues. Queuing a message leaves the work in the foreground.
- The copy the desktop app installs works beside an OpenCode 2 you install, on macOS, Windows and Linux. When OpenCode 2 already keeps its data on the computer, that copy uses a database of its own, `opencode-upcomputer.db` in OpenCode's data directory, so neither lists the other's sessions.
- Do not run an OpenCode 1.x you installed yourself beside 2.x: they share one database, and OpenCode 2 converts it on first run. Existing 1.x threads continue on 2.x.
- Until you pick a model, OpenCode 2 threads use a provider you signed in to or set up, and a free model only when there is none. With several, the provider of OpenCode's own default model comes first: the `model` in `opencode.json`, or else, in newer OpenCode releases, the model of your last OpenCode session.
- OpenCode 2 also lists the models of an Ollama or LM Studio it finds running on the computer. If you have only those and the free models, and never chose a local one, a free model is the default. The local ones stay the default once you choose one in OpenCode: define the provider or set a `model` in `opencode.json`, set the `model` of an agent, or, in newer OpenCode releases, use a local model in your last OpenCode session.

## Local or external server

- **Managed local server** (default): Leave **Server URL** empty. Uses your configured password, `OPENCODE_SERVER_PASSWORD`, or a generated password.
- **External server**: Set **Server URL** and password in provider settings (does not forward local `OPENCODE_SERVER_PASSWORD`).
- **Updating a local service**: When **Server URL** points to a local OpenCode background service (using its exact host/port—`127.0.0.1` for `0.0.0.0`, `[::1]` for `[::]`, not `localhost`), Up.computer upgrades the CLI and restarts the service (interrupting active turns; configure service env vars with `opencode service set env <name> <value>`). Other external servers must be restarted manually.

## Compaction, approvals, and catalog refresh

- **Compaction**: Send `/compact` manually, or configure `compaction` (`auto`, `buffer`, `keep.tokens`) in `opencode.json` on OpenCode 2.
- **Background compaction**: Turn on **Settings → Labs → Background compaction** to prepare a summary before the context fills up. Preparing a summary uses tokens even if you never need it.
  - On OpenCode 1.x, Up.computer prepares the summary in a copy of the session.
  - On OpenCode 2.3.1+, OpenCode prepares the summary itself. The switch takes effect the next time Up.computer starts the OpenCode server. It leaves running sessions alone and respects `compaction.background: false` and `compaction.auto: false`. If you set **Server URL**, configure background compaction on that server instead.
    - If Up.computer can't parse `OPENCODE_CONFIG_CONTENT`, for example because it contains an unquoted `{env:CONFIG}` substitution, it passes the value to OpenCode unchanged. Background compaction can stay on even with Labs off. To disable it, set `compaction.background` to `false` in OpenCode's configuration.
  - On OpenCode 2.1.4 through 2.3.0, only OpenCode's experimental `background_compaction` flag controls this feature. Earlier 2.x versions lack it. Upgrade to 2.3.1 or later to use the Labs switch.
- **Approvals**: Follows [permission modes](./permission-modes.md); **Auto** behaves like **Supervised**. Reading `.env` / `.env.local` asks for approval in restricted modes (`.env.example` is allowed). **Allow for workspace** applies across all OpenCode sessions sharing that workspace—use **Allow once** on shared servers.
- **Refreshing provider status**: After upgrading OpenCode outside Up.computer or changing credentials or config, select **Refresh provider status** (web/desktop) or **Refresh providers** (mobile). This lets Up.computer detect the new version and settings. Local helper caches clear after 30 seconds of inactivity. External servers may need a restart. Project-specific models in `opencode.json` load when opening that project's model picker.
