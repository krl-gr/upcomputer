# Running Up.computer in the background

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

## Use the desktop app on the same computer

Only one server can use an Up.computer home at a time. If the service is already running when you open the desktop app, choose **Turn off and open**. This turns off **Settings → Environments → Local environment** and leaves the service running.

If your projects don't appear, sign in to UpComputer Connect, or run `up pair` and add the link in **Settings → Environments**. To go back to the app's own server, run `up service uninstall`, then turn **Local environment** back on.

## Local network access

With UpComputer Connect on, your devices connect through its tunnel. To let your signed-in desktop and phone apps connect directly over your LAN or Tailscale, turn on [**Direct connections**](./remote-access.md#connect-directly-on-the-same-network) in **Settings → Sharing & access** on any connected device. It is off by default, and switching it needs no restart. Direct connections use plain HTTP, so leave it off on a network you don't trust. Linux VMs open only Tailscale this way.

To [pair devices](./remote-access.md#pair-over-a-lan-or-private-network) over your LAN without UpComputer Connect, run `up remote --lan`, or `up remote --no-lan` to stop. `T3CODE_HOST=127.0.0.1` in `service.env` rules out direct connections whatever the setting says. It also overrides `T3CODE_LAN`.

## Configure the service environment

Add `KEY=VALUE` entries to `service.env` in your Up.computer home directory (`~/.upcomputer/service.env` by default). Values are literal (quote spaces or `#`; no shell expansion) and survive installs and updates.

```dotenv
T3CODE_PORT=3773
T3CODE_HOST=127.0.0.1
```

- `PATH`, `T3CODE_HOME`, `T3_BOOT_SERVICE_UNIT`, and `T3_SERVICE_LAUNCHER_CONTEXT` cannot be overridden here.
- Run `up service restart` after editing (and `chmod 600 ~/.upcomputer/service.env` if it holds secrets).

If an agent is missing, set **Settings → Providers → Command** to its absolute path on the host. After restarting, check `up service status` and refresh the provider.

## Keep running after logout

- Linux needs systemd user services and lingering. For memory pressure run `up service protect` as your user, review the changes before granting sudo, then restart the service. Reverse with `up service protect --undo`.
- On macOS and Windows stay logged in and lock the screen. On macOS, if protected folders fail, grant Full Disk Access to the program path in `~/Library/LaunchAgents/com.t3tools.t3code.service.plist`.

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

**Settings → Labs → Delete old tool calls** permanently removes older tool details and reasoning above 1 GiB, including inactive subagent output after two days and ordinary thread output after 30. Compaction can shorten older calls after two days. Messages remain. Turn this off on each host to stop deletion. Lost details stay lost and long outputs can still be truncated.

Space returns gradually. **Settings → Maintenance → Reclaim** forces compaction and **stops running agents**. Older databases need this once before they shrink automatically.

For manually started servers (or CLI use), stop any hand-started server or desktop app and run:

```sh
up doctor          # Interactive repair (auto-stops/restarts a background service)
up doctor --dry-run
up doctor --fix    # Non-interactive recommended repairs
```

- Needs free disk space of ~2× active data size (in `TMPDIR`/`/var/tmp` and beside the database). Large databases can take over an hour.
- `up doctor` optionally offers to remove the legacy pre-0.0.33 `state.sqlite` backup only when all active projects and threads exist in the current database (`--fix` never deletes it automatically).
