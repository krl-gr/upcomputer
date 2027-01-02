# Product usage data and diagnostics

Up.computer sends lightweight product usage events and relay connection traces to keep the app
reliable and fast. Prompts, responses, file contents, and credentials are never included (unless
you explicitly approve an [agent feedback](#agent-feedback) card with conversation text attached).

## Product usage events

The Up.computer server sends product usage events to PostHog, which stores them on servers in the
United States. They are sent for everyone until you [turn them off](#turn-it-off), and are
associated with a hashed random identifier for the installation. To count how many installations one
person uses, the server also sends a hashed identifier for your UpComputer Connect account when you
are signed in to one, and a random identifier for each device that connects. Usage data never
includes identifiers from your provider accounts, such as your OpenAI or Claude account, and
Up.computer never reads them for it. (Versions up to 0.0.40 could send a hash of that account.)

The only thing events say about where you are is the country, worked out from the time zone of the
computer the server runs on. Up.computer tells PostHog not to store your IP address or look up your
location from it. Earlier versions let PostHog store the address and an approximate location, such
as the city.

PostHog deletes usage events after one year; removal can take up to two more months, and backups
another two weeks.

Events say which app version, operating system (under WSL, also which kind of Linux), processor
type, browser and phone model you use, and how a device connects. Events about agent work include
the provider, model (a model that is not in the provider's public catalog is reported only as
custom), reasoning effort, permission mode, turn result and, for a failed turn, a category of why
(such as a usage limit or a provider that is down), duration, release channel, and main-agent token
totals when available. They also say whether the agent could connect to Up.computer's tools and how
many of your own MCP servers failed, without their names or addresses, and how often an agent called
each of Up.computer's own tools, with a reason from a fixed list when a call failed. When an agent
hands work to another agent, they say which providers and models were involved, how it ended and how
long it took. During setup they also include which welcome steps you reached, how many chats you
imported, which agent you tried to install or sign in to, and whether each agent CLI is installed
(with its version) and signed in. When you connect a ChatGPT account in the app, they say whether it
worked and how many ChatGPT accounts and connections you have there, never which. In the app they
include which sections you open (such as Tasks, Workers, or Settings), how long a window stays
connected, which buttons you click, when you first type in a chat's message box (never what you
type), when a message could not be sent, with a reason from a fixed list (such as no agent, signed
out, or no connection), when you first create a task, worker, bot, artifact, automation, or
scheduled task, and when an agent first answers. A server used without the desktop app sends the
same first times. Turn events also say how long the agent took to start answering, and app events
say how long the app ran. A button is reported by a fixed name from the app's code, never by its
text. Every event also says what kind of build sent it (such as a release or a test build) and
carries a random ID that is new each time the app or server starts, so events from one session can
be grouped.

Events also say when you use certain features, by a fixed name from the app's code and sometimes a
fixed choice, such as which editor you open. They cover:

- **Chats:** forking, merging back, archiving, snoozing, pinning, settling or moving a chat, going
  back to an earlier point, switching the agent, changing the permission or interaction mode,
  stopping a turn, editing or sending a queued message early, and importing earlier agent sessions.
- **Tools:** opening a terminal, a preview, a device or an editor.
- **Code:** creating a worktree, committing or pushing, cloning or publishing a repository, signing in
  to a code host, and linking, watching, reviewing, commenting on or acting on a pull request.
- **Sharing:** sharing a chat with a guest, a guest joining or writing, and closing the share. The same for an artifact, with keeping or discarding what the guest did.
- **Other:** saving or running a scheduled task and changing a keyboard shortcut.

They never say which chat, file, artifact, repository, pull request or guest it was.

When you connect a phone or another device, events say that a pairing code was shown, what kind of
device used it, and whether pairing worked, with a reason from a fixed list when it did not. They
never include the code, the device's name or an address. Update events say whether an update was
found, downloaded and installed, the version you had and the new one, and a category of why an
update failed.

For tasks and workers, events say how each worker run ended (such as completed, blocked, or failed,
with a reason from a fixed list), what started it, which agent CLI ran it, and how long it took.
They say whether an automation, scheduled task, or webhook fired, and why one did not. When the
server starts, they say exactly how many chats and projects you have, roughly how many tasks,
workers, bots, automations, scheduled tasks, webhooks, and working agent CLIs (as ranges such as
"2-4"), and whether remote access is on. They never include task or worker text, webhook addresses
or request contents.

When something goes wrong, events say where an error happened (the server, the app window or
the desktop app), the kind of error from a fixed list of names, the name of the app file it
came from and a fingerprint of the code path. They also say when a server stopped
unexpectedly, when a window crashed, and when the app did not shut down cleanly the last time.
They never include the error message, file paths or what you were working on.

Events do not include prompts, responses, file contents, authentication tokens, conversation IDs,
names or titles of your threads, tasks, projects, or workers, raw provider events, or child-agent
output. Child-agent token use is excluded from the totals.

## Relay connection diagnostics

Up.computer also sends relay connection traces to Axiom to diagnose UpComputer Connect connectivity.
Traces carry connection timings, request paths, environment and thread identifiers, and error
types. They omit machine addresses, query strings, log lines, error messages, and stack frames.

## Turn it off

Turn off **Share usage data** in **Settings > About**. Product events, error reports and
relay traces stop at once, events waiting to be sent are dropped, and nothing announces the
change. The choice is kept across restarts and updates. Turning it back on resumes with the same
installation identifier.

Each server has its own switch. If you also use chats on other servers, turning off the switch on
your own server (the one your app or page belongs to) also stops two events for those chats: when
you first type in a message box and when a message could not be sent. Other product events follow
the switch of the server that sends them.

You can also set `UPCOMPUTER_TELEMETRY_ENABLED=false` (or `T3CODE_TELEMETRY_ENABLED=false`) or
`DO_NOT_TRACK=1` in the server's environment before starting it. `DO_NOT_TRACK=1` wins over a
variable that turns telemetry on. The desktop app reads these from your shell profile (for
example `~/.zshrc`) on macOS and Linux, so export them there and restart the app. On Windows, set
them as user environment variables. Relay tracing also stops when `T3CODE_OTEL_SDK_DISABLED` or
`OTEL_SDK_DISABLED` turns OpenTelemetry export off.

On a CI runner (detected from variables such as `CI`, `GITHUB_ACTIONS`, `GITLAB_CI` or
`JENKINS_URL`), the server sends no product events or relay traces unless
`T3CODE_TELEMETRY_ENABLED=true`.

An administrator can turn product events and relay tracing off with a
[managed policy](./managed-policy.md#other-capabilities). The variables and the policy win over
the Settings switch, which then shows as off and cannot be changed.

A browser opened from an Up.computer server sends relay traces only while connected and allowed by
that server. The hosted web app sends relay traces when configured.

## Phone app diagnostics

The phone apps have their own switches in **Settings → About → Diagnostics**, both on by default. A
computer's **Share usage data** switch does not change them.

- **Send crash reports**: when the app crashes or hits an error, it sends the error message, the
  stack trace, the app version, and the device model and OS version. Each launch also sends startup
  timings. Reports carry a random ID for this install.
- **Send connection traces**: when the app connects through UpComputer Connect, it sends how long
  each step took, any error type, an ID for this app session, and the app version.

[Phone alerts](./remote-access.md#mobile-notifications) are separate too. **Settings → Sharing &
access → Publish agent activity** on a host shares project and thread titles, models and status with
the relay.

## Agent feedback

Agents can report Up.computer bugs or missing capabilities. Choose how in
**Settings > Maintenance > Agent feedback**:

- **Off**: the feedback tools and `up feedback` are turned off.
- **When I ask** (default): an agent sends a report only when you ask, shown as a card you approve
  before anything leaves your machine.
- **Automatic**: also sends small automatic reports (the kind of problem and the tool or command
  name only, no text or conversation) when an agent hits a failure in an Up.computer tool, and
  turns on `up feedback` reports from the command line (up to 10 an hour).

Reports go to the Up.computer team, through the same analytics service as **Send feedback**. The
approval card shows the report: what was expected, what happened, any workaround, an outline of the
turn with no text, and, only if you choose **Include the conversation**, up to 16 KB of it. The app
version, the agent and its model are sent with it. File paths, usernames, hostnames, git remotes
and secret-like strings are removed before the report is saved, and each report goes out on its own
under a one-off random ID, not linked to your installation. With usage data
[turned off](#turn-it-off), no report is sent, not even one you approve. To see the reports kept on
your computer, run `up feedback list [--json]`. Saving a report deletes local copies older than 90
days.

## Surveys

After you have used Up.computer for a week, on at least three different days, the notifications
button may show a short survey from the Up.computer team. It asks at most once a month, and the
questions come with the app, so nothing is fetched to show it. With product events on, your
answers are sent as you go: the card's answer when you pick it, your answers so far each time
you press **Continue** or **Skip**, and the rest when you press **Send**. With product events
off, nothing is sent until you press **Send**. Then the answers go out alone, under a random
identifier, with nothing about your installation, and Up.computer asks the analytics service
not to keep your IP address or work out your location from it. Close the card to dismiss the
survey; it does not come back. A managed policy that turns usage data off also turns
surveys off.

## Send feedback

To report a bug or share an idea, open the notifications button and choose **Send feedback**
at the bottom, or search for it in the command palette. Only what you write is sent, with two
optional extras: **Include app version and system info** (on by default) adds the app version,
your operating system and the names of your connected providers, and **You can email me about
this** adds your email. Chats, files, paths and tokens are never included. Feedback is sent when
you press **Send**, also with product events off; then it goes out the same way as survey
answers, under a random identifier. Without system info it always goes out that way. With
product events on and system info included, feedback is sent with the same identity as your
other usage data, so an email you add is linked to it too. A managed
policy that turns usage data off also turns feedback off.

## Mark a team or test device

If you work on Up.computer or test it, open **Settings > Maintenance > Diagnostics**, select the
environment, and turn on **Internal device** under **Product usage data**. Its events are then
marked as internal, so they can be left out of product numbers. The setting is kept across
updates. Turn it off the same way.

<a id="export-diagnostics-to-your-own-receiver"></a>

## Export diagnostics to your own OpenTelemetry receiver

Open **Settings → Maintenance → Diagnostics** (per environment) and enter OTLP HTTP endpoints (e.g. `http://localhost:4318/v1/traces`), save, and restart the server. Use **Test** to verify connectivity.

`T3CODE_OTLP_*_URL` and standard `OTEL_EXPORTER_OTLP_*` env vars override saved settings (use `T3CODE_OTLP_HEADERS` / `T3CODE_OTLP_PROTOCOL=http/protobuf` or the standard `OTEL_EXPORTER_OTLP_*` equivalents for auth and protobuf). Saved endpoints are sent without headers (neither `T3CODE_OTLP_HEADERS` nor `OTEL_EXPORTER_OTLP_*HEADERS`). For a collector that needs auth headers, set its endpoint with `T3CODE_OTLP_*_URL` plus `T3CODE_OTLP_HEADERS`, or with `OTEL_EXPORTER_OTLP_ENDPOINT` / `OTEL_EXPORTER_OTLP_<SIGNAL>_ENDPOINT` plus the matching `OTEL_EXPORTER_OTLP_[<SIGNAL>_]HEADERS`.
