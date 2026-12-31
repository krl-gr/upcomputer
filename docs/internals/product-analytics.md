# Product analytics

The server owns analytics delivery, opt-out, and identity for every connected client.
Up.computer sends events straight to its own PostHog project. Clients do not load the
PostHog browser SDK. UI events go through the `server.recordClientEvent` RPC, so they
carry the same identity and opt-out as server events. Client-use events require an
authenticated connection, so visiting the hosted app without connecting does not
count as product use.

Survey answers and feedback are the exceptions to opt-out: a person who presses Send chose to
send them. [UserSurveys](../../apps/server/src/userSurveys/UserSurveys.ts) sends them with
`AnalyticsService.sendNow`, which with analytics off sends only the answers under a one-off
random `distinct_id` and creates no install identity. Feedback sent without "Include app
version and system info" goes that way with analytics on too (`anonymous`), so it carries none
of the app details identified events add; dev and local test builds do not send feedback at
all. That entry also carries
`$ip: "127.0.0.1"` and `$geoip_disable: true`: PostHog's ingestion replaces a missing or empty
`$ip` with the request's address, so `null` would not keep it out. Shown, dismissed and the
partial responses follow opt-out: the card's answer, and the answers so far each time a step
is left with Continue or Skip. The survey is defined in the app, not in PostHog, so its events
carry an id PostHog's survey list does not know: read them as events. Who is asked is decided
from the local thread history (see
[UserSurveyEligibility](../../apps/server/src/userSurveys/UserSurveyEligibility.ts)), so
installs that predate the survey qualify without new tracking.

## Installs and owners

`distinct_id` is the install id: the hash of a random id in the state directory, which never
changes for the install. Events also carry it as `installId`, which reports count installs by,
because builds up to 0.0.40 derived `distinct_id` from the Codex or Claude sign-in files (and
pinned it in a `telemetry-id` file the server now deletes). Who an install belongs to is a
separate fact, sent as `install.owner_observed`. Owners are resolved at query time in our own
store, so a rule can change and apply to all history.

Identity never comes from a provider. Do not read a provider's sign-in files or derive an id or
owner from a user's OpenAI, Claude, or other provider account, even hashed: users did not sign in
to those to be identified by Up.computer.

[Owner sources](../../apps/server/src/telemetry/Identify.ts), strongest first: UpComputer
Connect, then the client device. The server reports the linked Connect account itself. A
connecting client reports its signed-in Connect account and its device, which links every
environment opened from one phone, browser, or desktop. Two Connect accounts are never the same
person.

Every id is SHA-256 hashed with [one helper](../../packages/shared/src/telemetryId.ts)
on both sides, so a Connect account hashes the same on the client and the server.
The server accepts only hashes from clients.

## Place

Only the country is kept, and the server works it out itself, from its time zone
([country.ts](../../apps/server/src/telemetry/country.ts)). PostHog could derive it from the
request's address, but then the city, postal code and coordinates arrive with it, and keeping
them out would depend on project settings and a transformation that lets events through when it
fails. So every event withholds the address and turns the lookup off, and puts the country where
reports already read it, `$geoip_country_code`. The time zone is the server's: a VPN no longer
changes the country, and a rented server (often set to UTC) has none. Do not send the time zone
or the region: both are finer than the country.

## Opt-out

Four things turn analytics off: `T3CODE_TELEMETRY_ENABLED=false`, `DO_NOT_TRACK=1` (which wins
over `T3CODE_TELEMETRY_ENABLED=true`), a managed policy with `telemetry: false`, and the user's
**Share usage data** switch, saved as a `telemetry-opt-out` marker in the state
directory. The variables and the policy win; the switch then shows locked. Switching off drops the buffer and the failed batch and sends no event about
it. Relay tracing reads the same marker through
[TelemetryOptOut](../../apps/server/src/telemetry/TelemetryOptOut.ts), and the server reports
the result to browsers as `observability.relayTracingAllowed`. The server also sends no relay
traces while its computer is not linked to UpComputer Connect
([relayTracesWanted](../../apps/server/src/cloud/relayTracesWanted.ts)): upstream traces requests
that every start makes, and our privacy page promises traces only for Connect.

## Test traffic

Most identities in the project were our own dev, e2e and test-build runs, so every
event carries `buildKind`, `isInternal` and `sessionId`. Product reports should keep
`isInternal = false` and the build kinds real users run (`stable`, `rc`, `nightly`).

- `buildKind` comes from build metadata only. The packaged desktop app derives it from
  its version and passes it to its backend; an unpackaged app is `dev`, and its
  `desktopVersion` is the workspace version, since Electron then answers
  `app.getVersion()` with its own. Other servers classify themselves, and a server run
  from source (no bundle define) is `dev`. Local test and demo builds are `localtest`,
  preview builds `nightly`. `releaseChannel` is only set by builds with an update feed.
- `isInternal` is the `telemetry-internal-device` file in the state directory, read for
  every event. It is a file because env vars do not reach apps started from Finder or
  the Dock, and the state directory survives updates. Settings > Diagnostics has the
  switch; creating the file by hand works too.
- `sessionId` is a random UUID per desktop app launch, kept across backend restarts, or
  per server start. Client events share the server's session, so one session can span
  several windows and devices.

## Attribution boundaries

Client dimensions belong to the event's WebSocket connection. A server-global
"current client" would misattribute simultaneous web, desktop, and mobile use.
Provider execution has its own events because a turn can outlive the requesting
connection.

Keep client and server dimensions separate. A desktop host can serve a phone or a
remote browser, and a direct connection can cross a network. Older clients omit
metadata. Missing client values must stay unknown rather than being backfilled
from server properties. The legacy `clientType` property describes how the server
runs; use `surface` for the connected client.

## Interpreting events

Use `client.turn.requested` for active-use reports. There is no connection event,
because T3 Connect sessions expire hourly and each reconnect would count again.
A command whose id was already accepted is a retry, so it records nothing again.
One identity can appear in several client groups during a period; adding those
groups double-counts users.

Provider send and completion counts need not match. `provider.turn.completed`
is one provider turn, and `segment` says what started it: the run's first
attempt (`initial`), a `steering_restart`, a provider `continuation` such as a
Codex goal turn, or a `native_child` subagent. `createdBy`, `creationSource`,
`scheduled`, and `subagent` describe the run's starting message, and `childKind`
separates native subagents from T3-managed child threads. Use this event for
per-turn measurements, not for counting requests.

`provider.request.completed` is one run, recorded when the run settles in the
server process that ran it. It adds each root turn once, so continuations,
steering, and replayed provider events do not add rows. `requestKind: "user"`
counts what people asked for. Native subagent turns are summed apart from the
root (`childUsageStatus`, `childInputTokens`); T3-managed child threads report
their own requests as `t3_child`. A child still running at settlement is never
added later, and the summary sets `childrenRunning`. A server restart loses the
summary of a run in progress. A run that continues after a restart reports its
own usage with `restartContinuation` and `lifecycleObserved: false`; it cannot
recover the original request's count or kind. A run whose provider session never
opens has no summary, and a start the provider rejects reports
`providerTurns: 0`. A Stop that lands while a steering restart is starting ends
the run without a summary. Collection is best effort, with no scan or backfill of
provider history.

Counts cover the main agent. `otherInputTokens` and `otherOutputTokens` are what
a provider's own ledger recorded beyond it during the turn: Claude's per-process
`modelUsage` growth, which covers native subagents, compaction, and helper
calls. They need a baseline from the same process, so they stay absent when it
is unknown or the ledger goes backwards, and background work that ends between
turns lands in the next one. Claude subagents have no turns of their own, so
this never overlaps child turns.

`model`, `effort`, and `serviceTier` are what the run selected. `serviceTier`
is `standard`, `flex`, `fast`, or `ultrafast`, from Codex's tier option or
Claude's fast mode, and is absent when the selection does not set one. `observedModel` and
`mixedModels` appear only when the provider reported the models for the counted
work (Codex thread settings and reroutes, Claude root messages, OpenCode steps).
`mixedModels: false` without `reportVersion` was never checked. Model labels
come from the bundled model manifest and the Cursor and Grok catalogs, also for
routed ids such as `anthropic/claude-opus-5-5`, and efforts come from a closed
list, so user-configured names stay out. Any other model id can name a user, a
deployment or a local file, so it reports only `custom:<driver>`.

Status and counters answer different questions. `usageReported: false` means
the adapter attached no usage; a harness where every row says so is unsupported,
not idle. `partial` keeps valid counts that cannot establish a whole-turn total,
such as an OpenCode step that ended without a report, an OpenCode stream
reconnect, or an interrupted segment.
Explicit zeros are sent and unknown counts stay absent. `localCommand` marks a
provider-local command such as Claude's `/compact`, whose result counters are not
model work. Reasoning tokens are a subset of output.

Charts built on these events should say "output tokens per measured provider
completion", compare matching provider, observed model, effort, interaction mode,
and terminal status, and show eligible and measured counts by harness, origin,
and status so unknown models and unsupported adapters stay in the denominator.
Divide summed totals for output/input ratios; averaging per-turn ratios lets
small-input turns dominate. Rows without `reportVersion` keep their missing
fields unknown; a missing origin is never a person.

## Onboarding funnel

Measure a new install with ordered steps for one identity, not period-wide counts.
`app.first_launch` starts it. A server run without the desktop app has a funnel of its own,
`server.first_launch` and then `server.first_*` for the same steps, so the two never mix. It
starts only where no install id existed, so older servers stay out. A container without a kept
home is new at every start, and a server the desktop app starts over SSH counts too: divide by
installs that also reached `server.first_message_sent`. `app.launched` is a desktop launch and
`server.started` with `startupContext: "restart"` is a backend restart inside one.
`server.stopped.uptimeMs` is the desktop session length, and
`client.disconnected.connectedMs` covers a closed window or tab.

Read the latest `provider.status.observed` per provider to tell "no CLI", "CLI but
signed out" and "ready" apart; it is sent when the state changes, so an install or
login landing shows up as a change. OpenCode adds `statusReason`, the start categories below, when
its check does not reach `ready`. First-run setup sends `onboarding.*` events per
step and per agent action, and `flow` says which screens sent them. Without it they
come from upstream's wizard (builds before the agent table): `step` is `connection`,
`agents`, then `import`, always in that order. `flow: "upcomputer"` was our agent table
(builds up to core-v0.0.39), which had one step, `agents`. `flow: "welcome"` is upstream's
Welcome page, which replaced both: one step, `agents`, viewed when the page opens and
completed by **Start** (`continued`) or **Start without an agent** (`skipped`), with
project import on the same page; `onboarding.completed` follows once setup is saved,
with what it imported. From 0.0.44 the optional phone sign-in step before it sends `step: "connection"` in the same flow, to the people who would see it (a signed-out desktop install with UpComputer Connect): viewed when it opens, completed by **Continue to agent setup** after a sign-in (`continued`) or **Skip for now** (`skipped`). Funnels comparing the flows should stop at `agents`.
`flow: "first_run"` is no screen at all: the desktop app opens a new user's
workspace directly and installs OpenCode, sending `onboarding.first_run_agent` with
`outcome` `started`, then `ready` (followed by `onboarding.completed`) or `failed`, and
`retried` or `connect_other` from the chat's setup buttons. `failed` carries a `reason`
(older builds send none, and `failed` only for install failures), always from this closed
list and never text from the computer. The install failed:

- `install_download`: the download failed, stalled, or did not match its checksum.
- `install_unpack`: the archive did not unpack.
- `install_check`: the unpacked program was removed or did not run.
- `install_write`: its folder could not be written.
- `install_locked`: another program held its files open.
- `install`: the install did not say why, for example its request failed. Builds before the
  ones above send it for every install failure.

Or the installed OpenCode's start failed, with OpenCode's own status category:

- `startup_timeout`: OpenCode's own start deadlines passed, or it answered nothing within
  the composer's 90 s start timeout.
- `migration`: its database stayed locked, usually by another first start.
- `config_invalid`: its settings file has a mistake.
- `data_unusable`: its database is damaged or belongs to another OpenCode version.
- `folder_unusable`: a folder it needs cannot be made or written, or the disk is full.
- `not_found`: the program is gone, for example removed by antivirus.
- `blocked`: the computer refused to run the program.
- `exited`: it stopped, or the system killed it, while starting and its output matched none of
  these.
- `version_unsupported`: its version is unreadable or one the app refuses.
- `models_missing`: it started but listed no models.
- `auth`: a configured server rejected the password.
- `unknown`: none of these. Builds before this list sent it for every one but
  `startup_timeout`, `migration`, `models_missing` and `auth`.

`provider.install.finished` carries the same `install_*` value as `reason` when OpenCode's
download failed. `onboarding.no_agent_screen` reports what the person read instead, in
groups: `download`, `install`, `locked`, `blocked`, `settings`, `data`, `stopped`, `timeout`, `models`.
After an install that screen started, the chat's two buttons send its `try_again_clicked` (with
`retried`) and `setup_another_way_clicked` (instead of `connect_other`, since it leads back there).
`started` is sent once per install operation and an install `failed` once per operation, so
a Retry that downloads again sends both again; a start `failed` is sent once per attempt,
and a Retry after a good install is a new attempt. After the first `failed` that another try can
fix (not `auth`, `models_missing`, `config_invalid`, `data_unusable`, `folder_unusable` or
`version_unsupported`), the app tries once more by itself and sends `retried` with
`automatic: true`; a `ready` after it is that second try working. After `not_found` or `blocked`
that try, like **Try again**, installs OpenCode again. A `failed` is not final:
a slow start or a later recheck can still turn the same attempt `ready`, so count an
attempt as failed only when no `ready` follows. `started`
means the app began installing its own OpenCode; `ready` without `started` is a new user
whose own agent, or own OpenCode, already worked, so nothing was downloaded. The download itself is
`provider.install.*` with `provider: "opencode"`. The free agent's first message after that sends
`onboarding.agent_setup_offer` once with `action: "shown"`, then `choice_clicked` with the `choice`
per quick reply clicked. Each `provider_sign_in` call an agent makes sends
`onboarding.provider_sign_in` with its `outcome` (the tool's status, or `failed` with a `reason`). `onboarding.step.completed` with
`step: "agents"` and
`readyProviders: 0` is a user who left setup without a working agent, and
`onboarding.agent.terminal_closed` with `installed: false` after an install is an
install that did not finish, or a CLI outside the PATH the server searches. `composer.provider_setup.*` records where "Open
provider settings" sends them. `provider.readiness.failed.errorCategory` explains a
session that would not open (see Failure categories), and `app.first_thread_created` and
`app.first_message_sent` mark first use. Later first uses are `app.first_task_created`,
`app.first_agent_created`, `app.first_automation_created`,
`app.first_scheduled_task_created` (`trigger` is `schedule` or `webhook`),
`app.first_agent_run`, `app.first_bot_chat` and `app.first_turn_completed` (the first
turn that completed, with its `provider`). `via` says whether the person made it in
the app or asked an agent, which used a task tool; tasks that imports, automations or
bots create on their own are not first uses. Milestones are claimed with marker files in
the state directory, and only for installs first launched by a build that has them,
so an upgraded install does not report a second first thread.
`feature.used` counts WebSocket requests that start a feature. RPCs are observed in
the RPC authorization middleware after the request succeeds; dispatched commands
are recorded by the dispatch handler, which can tell a retry apart.
[Feature mapping](../../apps/server/src/telemetry/FeatureUsage.ts) allowlists
the methods and commands, and takes variants only from closed contract enums,
so paths, ids, and text never reach analytics. Guests of a shared thread have no
WebSocket connection, so the guest share service records their joins and messages
itself, with no `surface`. `ArtifactGuestLinks` does the same for a shared artifact.

Agent tool events report driver kinds, never instance ids: users name
instances, so an instance id can identify an account or employer.
[Provider dimensions](../../apps/server/src/telemetry/ProviderDimensions.ts)
report a model only when it is a non-custom entry in a vendor catalog. OpenCode,
Pi, and ACP agents list models from user configuration, such as local Ollama
tags, so their models stay out. Handoff settings come from closed enums and
booleans in tool arguments; prompts, titles, and ids are never read. Thread ids
are used only to look up the threads on each side and never leave the server,
which is also why tool events carry no per-thread sequence. A handoff to several
threads, such as `create_threads`, records one `mcp.tool.invoked` per target, each
repeating the call's outcome and duration, so event counts are not call counts.

## Typing and failed sends

`app.first_message_typed` and `composer.send_failed` split installs that never send a message
into those that had nothing to ask and those that tried. Both go to the environment the composer
belongs to, the one that records `app.first_message_sent`, so hosted pages and desktops with
their local environment off send them too. Two opt-outs apply: that server's, and the primary
environment's, which the client checks, so a person who opted out at home sends neither from chats
on other servers. Until the primary environment has answered in this session the client holds them.
Only someone who may send messages counts: a read-only visitor can type in the box too, and would
use up the install's one typing mark.

`app.first_message_typed` is a milestone: the client may repeat it, and the server's marker file
keeps it to one per install. Only a key press or IME text in the message box counts. A restored
draft, text the app inserts, a paste, a drop, app dictation and a click on a starter prompt
(`ui.click` with `starter_prompts.send`) do not, so an install can send its first message without it. An install that already sent messages before updating reports it at its
next typing, after its `app.first_message_sent`: order the funnel from `app.first_launch`.

`composer.send_failed` is one press of send, with something to send, that ended without the
message accepted. `client.turn.requested` counts only accepted messages, so one press is in both
only in three cases: the connection dropped after the server accepted it and before it answered
(`not_connected`), the server accepted it but did not answer in time or failed while taking it
(`unconfirmed`), or the send compacted the chat first, which is an accepted message of its own,
and the message then failed. What goes wrong after acceptance belongs to
`provider.readiness.failed` and `provider.turn.completed`. The app's own resends after a dropped
socket are part of the same press; a person pressing send again is a new one, unless the same
draft is still going out, and the same reason within a second is folded. For a send to several
models it counts only when none started. Answers to an agent's question, feedback on an approval, edits of a queued message,
Codex feedback and sends the person cancelled do not count, and a click on a disabled send
button is not seen.

Three failures are missed. The message that starts a chat has no time limit, unlike later ones, so
a server that hangs on it reports nothing. A press with only expired terminal context to send
counts as empty. A dictated message refused before it is sent, because the person left the chat
before the dictation finished, is not counted.

`reason` comes from the app's state or the error's type, never its text:

| `reason`            | Meaning                                                                       |
| ------------------- | ----------------------------------------------------------------------------- |
| `no_agent`          | No agent is installed, turned on or working                                   |
| `agent_starting`    | The agent is still being installed, started or checked                        |
| `signed_out`        | The agent is installed but signed out                                         |
| `no_model`          | No usable model is chosen                                                     |
| `no_project`        | The draft's project is gone                                                   |
| `workspace_missing` | The chat's folder is gone                                                     |
| `needs_choice`      | The app asks for a machine, a base branch, a single bot or a pasted key first |
| `not_allowed`       | A managed policy, or a permission beyond sending messages, forbids it         |
| `not_ready`         | The app is busy, such as loading the chat or preparing its worktree           |
| `still_sending`     | Another message is still going out                                            |
| `not_connected`     | No connection, or it dropped before the server answered                       |
| `unconfirmed`       | No answer in time, or an internal error; the server may have the message      |
| `attachment`        | An attachment or attached context cannot be sent                              |
| `too_long`          | The message is over the length limit                                          |
| `rejected`          | The server refused the message                                                |
| `other`             | Anything else, such as a draft edited while it was being sent                 |

Unlike clicks, these two wait in memory for the environment to connect (at most 20, lost when
the app closes), because a lost connection is one of the reasons. Each carries its age, which
dates it, and the server drops one from before the person last turned analytics on or from before
the server started, since an earlier run may have been opted out. So failures while the server
itself was down are missing, and typing the server dropped counts again only after the app is
reopened. The phone app sends neither: its own composer queues messages while offline.

## Failure categories

`provider.readiness.failed.errorCategory` is read from error tags, JSON-RPC and errno
codes and structured fields, never from text: matching messages classified every
failure as `unknown`, and adapter errors nest through wrappers and PlatformError
reasons. The [classifier](../../apps/server/src/telemetry/ProviderTelemetry.ts) takes
the outermost decisive error. A new failure that only its message tells apart needs a
structured field, as `OpenCodeRuntimeError.reason` has. Claude and Cursor open sessions
lazily, so their missing CLI or sign-in failures show up at the first turn instead.

`config_invalid` means settings that cannot work, or a request whose parameters the agent
refused. Builds up to 0.0.44 also sent it for a chosen model the agent or the account does not
offer, which is `model_unavailable` now, and sent `unknown` for an Antigravity that asked for a
Google sign-in, which is `not_authenticated` now.

`provider.mcp.attach` is sent when a session's MCP status changes: `server: "t3"` for
our own server, with `outcome` `attached`, `failed`, `timeout` or `disconnected` and a
bounded `reason`, and `server: "user"` when the user's own servers start failing, fail
more, or recover. `userServerCount` and `failedCount` are counts; the names stay in the
thread's provider session, where the composer notice reads them. Claude reports
`disconnected` from a turn's init or the status probe after each result, Codex from the
t3-code `runtimeStatus` read after each root turn, so a drop shows one turn late at most.
Codex gives a startup failure only as text plus a reauthentication flag; the adapter
reads a timeout from that text and sends only the enum.

`provider.turn.completed` carries `failureClass` and `retryable` for failed and
interrupted turns, and `ttftMs`, the time from the turn's start to the first item the model
produced (an answer, reasoning, a plan or a tool call), not to the first assistant text. The usage arrives with `provider_turn.updated` and the failure with
`turn.terminal`, in either order, so the ingestor records the turn once it has both, or
after 30 seconds without a failure class.

## Tasks, agents and schedules

`agent_run.finished` is recorded where a run is finalized, and its `reasonCode` is chosen
there: the blocker, provider error and recovery note stay in the task's history, and
classifying them later would mean sending or parsing that text. A new way for a run to end
needs its own code in [agentRuns.ts](../../packages/tasks-server/src/telemetry/agentRuns.ts).
`trigger` has no `webhook`: scheduled tasks and webhooks start chat turns, not runs, so their
work shows up as `schedule.fired` and `webhook.received`, and a run on a task an automation
created reports `schedule`. `provider` is the driver behind the run's instance, since users
name instances.

`schedule.fired` covers automations (`kind: "automation"`, which create tasks) and scheduled
tasks (`kind: "scheduled_task"`, which send a prompt). Fires another pass already claimed and
stale polls send nothing. Anyone who knows a tunnel hostname can call the webhook route, so
rejected deliveries are reported at most once a minute per reason.

`server.boot.heartbeat` sends what an install set up as buckets (`0`, `1`, `2-4`, `5-9`,
`10-24`, `25-99`, `100-499`, `500+`); `threadCount` and `projectCount` stay exact, as before.
Feature packages add counts with `registerHeartbeatCounts`. The heartbeat waits up to 30
seconds for provider probes, which otherwise report every CLI as missing on a fresh start, so
it runs apart from the startup output.

## Errors and crashes

`app.error` is our own event, not a third-party tracker, so it carries only what the
[fingerprint](../../packages/shared/src/errorFingerprint.ts) keeps: a class name from
`APP_ERROR_CLASSES` in contracts (anything else is `other`), the file name of the first
frame, and a hash of each frame's function and file name. Messages, stack text, paths and
line numbers never leave the process that saw the error, so the hash is the same on every
machine and across builds whose function names do not change. To make a new class
visible, add it to the whitelist; never send its name unchecked, since dependencies and
runtime code define classes too. The server deduplicates per `where` and stack hash and
caps each process; web pages and the desktop main process deduplicate and cap again
before sending, because a render or retry loop repeats one error thousands of times.

Crash hooks must not change what a crash does. The server observes uncaught errors with
`uncaughtExceptionMonitor`, so Node still exits, and writes the error to
`telemetry-pending-errors` for the next start, which sends it under the session that
crashed. The Cursor SDK's rejection guard exits on its own instead of letting Node do
it, so it notifies those monitors first, as Node does. Electron's main process only
warns about unhandled rejections and keeps running after an uncaught error, so the
desktop app listens to both and sends them live. Defects reach `app.error` through the
RPC server's error reporter and when one ends the server.

The desktop main process has no identity or opt-out of its own, so `desktop.*` events
and its errors go to the primary backend over the telemetry pipe. They wait in a small
queue while no backend runs, which is how a backend's own `desktop.backend.exited`
reaches the backend that replaces it.

`app.unclean_exit` comes from a marker the server writes at start and removes at a clean
stop. A desktop backend restart keeps the app's session, so `previousSessionId` equal to
`sessionId` is a backend that died inside a running app; a different one is an app or
server that did not stop. A start after ten unclean starts within an hour records
nothing until it has stayed up for ten minutes, so a crash loop cannot flood PostHog.

The event's time is when the session that left the marker started, and its uuid was
written into that marker, so a marker the server could not replace or remove is sent
again as the same event and PostHog keeps one copy (count distinct uuids to be exact
before its merge). A marker write or remove that still fails after retries puts its
errno code in `sessionMarkerError` on `server.started` or `server.stopped`.

A dead backend cannot say why it died, so the desktop app keeps its session's last
lifecycle change in `telemetry-desktop-state` beside the marker, written synchronously
because Windows may end the process as soon as a session-end listener returns. The
next desktop backend turns it into `reason`: `os_shutdown`, `suspended`,
`renderer_gone` (with `rendererReason` and `exitCode`), `backend_exited` (with
`exitCode` or `exitSignal`), `stopping` when the app was quitting, updating or
restarting the backend and it did not finish in time, `app_ended` when the app's last
word was that it was running (a force-quit or a killed app), or `unknown` when it left
nothing, such as a kill before the backend was ready, and for every non-desktop server.
Builds up to 0.0.44 sent `unknown` for `stopping` and most `app_ended`, and cut exit
codes to 255, so 255 from them can be any Windows crash code. A main window
that reloads after its renderer crash records `running` again, so a later force-quit
is not blamed on that crash. Nothing replaces `os_shutdown` in its session, since the
OS then also kills the renderer and the backend. Crash rates should leave out
`os_shutdown`, which also does not count toward `uncleanStarts` or the crash-loop
quiet period. The file is not written when telemetry is off by environment or managed
policy.

## Views and clicks

`app.view.opened` names the section a window shows, `ui.click` a click on a
button, link, tab or menu item there, and `app.session.ended` (server-side, when a
connection that reported views closes) the views it saw and how long it stayed
connected. A reconnect starts a new session, and the window reports its current view
again on every connection.

The [click listener](../../apps/web/src/uiAnalytics.ts) reads nothing from the page
but the control's role and its `data-track` name. Our buttons, links and their
labels, titles and hrefs carry thread, task and project names and ids, so text-based
capture, PostHog autocapture or session replay would leak them. A control without a
valid name counts as `untracked`, which still shows click volume per view; name a
control by adding `data-track="area.action"` where it is rendered. Name what it does, not where
it sits (`projects.pick`, `bots.create`), so the name survives a redesign; `view` says where. The view comes from
the route's shape, never its params; a section the URL does not tell apart names
itself with `useAnalyticsView`, as `/tasks` does for automations. Clicks
are counted only while the primary environment is connected, folded when the same
control is clicked again within a second, and capped per minute.

The phone app reports the same events to its first connected computer, whose server
applies that install's opt-out and adds the phone's `surface` and `clientOs`, as it does
for every client event; `app.error` from a phone has `where: "mobile"`. A screen's view
comes from its route name, never its params ([mapping](../../apps/mobile/src/features/observability/uiAnalytics.ts)).
React Native has no document to listen on, so taps are counted by the shared controls
(`Button`, `IconButton`, `RowPressable`, `Menu`, the app bar's menus) and the tab bars, and a
control is named with its `track` prop. A raw `Pressable` counts only when its handler goes
through `trackedPress`. A phone control with a desktop twin uses the desktop's `data-track`
name, so the two funnels line up.

A menu has one name, and each choice in it counts as a `menuitem` tap under that name. Two
kinds of menu name their choices instead, always with fixed strings written in our code. The
Android create menu (Home's + button) gives each create choice its own name, `fab.new_thread`,
`bots.create` or `tasks.create`, because each is the first step of its own funnel. A menu
whose choices do different things, such as a provider's "Sign in with" menu with its sign-in
methods and removals, passes `track={null}` and names each choice in its handler
(`settings.providers.sign_in`, `settings.providers.remove`).

A choice worth counting may carry a small number in its name, when our code fixes every value it
can have. The ready bots card in the sidebar does: `ready_bots.add_1` to `ready_bots.add_6` say how
many bots were added, never which, and `ready_bots.close` is the card closed. Each bot added there
sends its first message as the person when its chat first opens, so it counts in
`client.turn.requested` and can be an install's `app.first_message_sent` with nothing typed.

## Delivery

The server sends batches straight to PostHog's US host, `us.i.posthog.com`. A send can fail
after the endpoint has stored the batch, so every retry is a copy.
[Delivery](../../apps/server/src/telemetry/AnalyticsService.ts) gives each event a
uuid when it is recorded (the endpoint rejects events without one), backs off after
a failed send, and drops a batch after a few tries. Without these limits, one stuck
batch was sent every second for days.

## Collection boundary

Keep analytics payloads to product metadata and normalized measurements. Do not
send prompts, authentication material, raw provider payloads, user-assigned device
names, provider instance IDs (users name them), paths, error text, or conversation
identifiers. Classify errors into a bounded category or a whitelisted class name. Client metadata is best effort; invalid values
must not reject a connection. PostHog person profiles remain disabled.

Dev-runner servers, servers on CI runners (`isCiEnvironment` in
[otelEnvironment.ts](../../packages/shared/src/otelEnvironment.ts)) and the CI archive smoke test
turn telemetry off, which also stops relay tracing, because each would count as a new install. Set
`T3CODE_TELEMETRY_ENABLED=true` to test analytics or relay tracing from a dev server.

Upstream's `agent.feedback` ([FeedbackService](../../apps/server/src/feedback/FeedbackService.ts))
is the one event that may carry conversation traces, scrubbed, and only after the user previews and
sends them. Each report goes under its own id without `installId` or host properties, in a request
of its own, so it links to no install or other report.
