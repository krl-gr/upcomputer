# Running Up.computer in the background

Run Up.computer as a background user service on Linux, macOS, or Windows so your host stays reachable without keeping a terminal open.

## Manage the service

Install the `up` CLI first ([Command line](./install.md#command-line)), then run these commands on the host machine:

| Task                                    | Command                                                           |
| --------------------------------------- | ----------------------------------------------------------------- |
| Set up access from other devices        | `up remote`                                                       |
| Check how other devices reach it        | `up status`                                                       |
| Install and start (or repair)           | `up service install`                                              |
| Check status and log path               | `up service status`                                               |
| Update to a newer release               | `up update`                                                       |
| Restart                                 | `up service restart`                                              |
| Stop and remove from startup            | `up service uninstall`                                            |
| Remove service, launcher, and downloads | `up uninstall` (keeps `~/.upcomputer/userdata` and `service.env`) |

- Pairing codes are never written to logs; run `up pair` or `up remote` on the host to connect a device.
- `up update` asks before restarting (pass `--yes` in scripts). Pin a version with `up update 0.0.42`, switch tracks with `--channel nightly`, or downgrade with `--allow-downgrade`.

## Local network access

With UpComputer Connect on, your devices connect through its tunnel. To let your signed-in desktop and mobile apps connect directly over your LAN or Tailscale when they can reach the host there, turn on **Direct connections** in **Settings → Sharing & access** on any connected device. It is off by default, and switching it needs no restart. Direct connections use plain HTTP, so leave it off on a network you don't trust. A Linux virtual machine opens only Tailscale this way, because its other network can belong to a hosting provider. If it is on your own LAN, run `up remote --lan`. `T3CODE_HOST=127.0.0.1` in `service.env` rules out direct connections whatever the setting says. Hosted `app.up.computer` always uses UpComputer Connect.

To pair devices over your LAN or tailnet without UpComputer Connect, run `up remote --lan` (sets `T3CODE_LAN=true` in `service.env`), or `up remote --no-lan` to stop. `T3CODE_HOST` overrides `T3CODE_LAN`.

## Configure the service environment

Add `KEY=VALUE` entries to `service.env` in your Up.computer home directory (`~/.upcomputer/service.env` by default). Values are literal (quote spaces or `#`; no shell expansion) and survive installs and updates.

```dotenv
T3CODE_PORT=3773
T3CODE_HOST=127.0.0.1
```

- `PATH`, `T3CODE_HOME`, `T3_BOOT_SERVICE_UNIT`, and `T3_SERVICE_LAUNCHER_CONTEXT` cannot be overridden here.
- Run `up service restart` after editing (and `chmod 600 ~/.upcomputer/service.env` if it holds secrets).

## Platform support

- **Linux**: Requires systemd user services with lingering enabled so Up.computer starts at boot and survives logout.
- **macOS**: Starts at login, stops at logout. Keep the Mac logged in and awake for unattended access. If agents can't read Desktop/Documents/Downloads, grant Full Disk Access to the `up` path in `~/Library/LaunchAgents/com.t3tools.t3code.service.plist`. That path stays the same across updates, so the grant carries over; a service installed by an older version moves to it on its next update and needs the grant once more.
- **Windows**: Runs windowless via Task Scheduler (`t3code-<domain>-<user>`) while signed in and auto-restarts on exit. Lock the screen instead of signing out for unattended access.

> Note: Signing out of UpComputer Connect does not stop or uninstall the background service.

## Keep the server responsive under memory pressure (Linux)

On Linux, agents run at lower priority than the server, but heavy memory use can still trigger the OOM killer. Run as your normal user:

```sh
up service protect
```

It previews system changes, asks for confirmation and `sudo`, and optionally protects Tailscale and SSH too. Run `up service restart` for OOM-killer protection to take effect, or `up service protect --undo` to remove it.

When the host is in trouble, the sidebar (or a pill at the bottom of the thread
list on mobile) says so: **Low on memory** (this can happen before
memory runs out), **Almost out of disk space** (where Up.computer keeps its data and
worktrees), **Machine overloaded** (work waiting for a CPU), or **Disk I/O waits**
(some tasks are waiting for disk reads or writes).
A machine that is merely busy shows nothing. With several machines in trouble,
one notice covers them all. On Linux the warning names the agents using the most
memory or CPU, and you can force stop one there to free the machine for the
rest. Their threads also show a warning icon in the thread list.

You can hide the notice until the problem clears, for an hour, or until tomorrow
(on mobile, swipe the pill away to hide it until the problem clears). Hiding
lasts only on that device, and a different problem always shows. A notice hidden
until the problem clears also shows again if the problem comes back later, or if
no device was connected to that machine for a while. The thread warning icons
stay. A machine running an older Up.computer
can't tell when a problem clears, so there only the timed choices are
offered and a swipe hides the pill for an hour.

## Troubleshooting

Run `up service status` on the host to see the log path and health checks:

| Status                                 | Fix                                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `linger-disabled`                      | Run `sudo loginctl enable-linger "$(id -un)"` (or `ssh -t your-server '...'`), then retry setup as your normal user. Never run Up.computer as root. |
| `linger-unavailable`                   | Check `loginctl show-user "$(id -un)" --property=Linger` and verify `systemd-logind`.                                                               |
| `user-manager-unavailable`             | Run `systemctl --user status` in a login session to verify systemd user support.                                                                    |
| `service-disabled` / `service-stopped` | Check the log and `systemctl --user status t3code.service`, then run `up service install`.                                                          |
| `restart-pending`                      | Run `up service restart` to switch to the newly installed version.                                                                                  |

For UpComputer Connect issues, see [UpComputer Connect troubleshooting](./t3-connect-troubleshooting.md).

## Reclaim database space

Up.computer automatically prunes old internal history while keeping conversations. To keep large databases small, turn on **Settings → Labs → Delete old tool calls** on each machine. Once its database passes 1 GiB, Up.computer then permanently deletes tool calls, their output and reasoning that nobody has needed for a while:

- **Subagents:** after 2 days without activity. The parent thread keeps the prompt and the answer.
- **Other threads:** after 30 days without activity.
- **Compacted threads:** 2 days after a compaction, long tool input and output from before it goes. The calls stay with the start and end of a long input, and commands keep the last 2,000 characters of their output.

Messages, answers, plans, failed steps, checkpoints, rendered pages, side chats and anything a live fork still shows stay. Turning it off stops the deletion but does not bring anything back. The provider's own session files are separate and are not changed.

With or without it, very long tool input and output is shortened when it is saved.

Up.computer returns freed space to the disk in the background while you keep working. With 1 GiB or more to return, that takes minutes to a few hours. To get it back at once, use **Reclaim** in **Settings → Maintenance** on any client. Up.computer on that machine goes offline for a few minutes, and running agents stop. Databases from older versions never shrink on their own until you do this once.

For manually started servers (or CLI use), stop any hand-started server or desktop app and run:

```sh
up doctor          # Interactive repair (auto-stops/restarts a background service)
up doctor --dry-run
up doctor --fix    # Non-interactive recommended repairs
```

- Needs free disk space of ~2× active data size (in `TMPDIR`/`/var/tmp` and beside the database). Large databases can take over an hour.
- `up doctor` optionally offers to remove the legacy pre-0.0.33 `state.sqlite` backup only when all active projects and threads exist in the current database (`--fix` never deletes it automatically).
