# OpenCode

On a new installation, the Up.computer desktop app sets up OpenCode for you with a free model (see [first launch](./welcome-page.md#first-launch-of-the-desktop-app)). That copy lives in the app's own data directory, under `tools/opencode`, and is the binary path in OpenCode's provider settings. It is a 1.x release that Up.computer pins and tests, and it is updated with app releases, not by **Update now**. To use your own OpenCode instead, set its path there.

To install your own, run `npm install -g @opencode/cli` on the host (OpenCode 2.0.18+), run `opencode auth login` and enable **Settings → Providers → OpenCode**. An OpenCode 1.x you install yourself (1.14.19+) has limited support. The updater doesn't switch major versions.

- **Don't run a 1.x you installed yourself beside 2.x.** They share one database, and version 2 converts it. The copy the desktop app installs is safe beside 2.x: when OpenCode 2 already keeps its data on the computer, that copy uses its own database, `opencode-upcomputer.db`, so neither lists the other's sessions.
- Until you pick a model, OpenCode 2 threads use a provider you signed in to or set up, and a free model only when there is none. With several, the provider of OpenCode's own default model comes first: the `model` in `opencode.json`, or else, in newer OpenCode releases, the model of your last OpenCode session.
- OpenCode 2 also lists the models of an Ollama or LM Studio it finds running on the computer. If you have only those and the free models, a free model is the default until you choose a local one in OpenCode: in `opencode.json`, as an agent's `model`, or, in newer releases, in your last OpenCode session.

## Local or external server

- **Managed local server** (default): Leave **Server URL** empty. Uses your configured password, `OPENCODE_SERVER_PASSWORD`, or a generated password.
- **External server**: Set **Server URL** and password in provider settings (does not forward local `OPENCODE_SERVER_PASSWORD`).
- **Updating a local service**: When **Server URL** points to a local OpenCode background service (using its exact host/port—`127.0.0.1` for `0.0.0.0`, `[::1]` for `[::]`, not `localhost`), Up.computer upgrades the CLI and restarts the service (interrupting active turns; configure service env vars with `opencode service set env <name> <value>`). Other external servers must be restarted manually.

## Approvals and compaction

**Allow for workspace** applies to all sessions sharing it. Prefer **Allow once** on shared servers. Auto behaves like Supervised.

Use `/compact` manually. Background compaction can use tokens even for unused summaries. On 2.3.1+ change **Settings → Labs → Background compaction** and restart the managed server. Configure external servers directly.

Up.computer passes unparseable `OPENCODE_CONFIG_CONTENT` (such as an unquoted `{env:CONFIG}`) through unchanged. Background compaction can then stay on with Labs off. Set `compaction.background` to `false` in OpenCode to disable it.

Restart external servers yourself and refresh provider status after updates or credential changes.
