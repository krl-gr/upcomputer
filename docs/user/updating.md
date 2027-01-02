# Updating Up.computer

On web or desktop, a dot on the bell at the bottom of the sidebar means an update or a notification is waiting. Open the bell and choose **Update everything** to update outdated providers, servers and the desktop app in one step. It lists what will update. Check active threads first. While it runs, a progress bar next to the bell shows each step; select it to see each machine or retry a failure. Choose **Later** to postpone the desktop restart.

Use **Settings → Environments** for a single server or **Settings → Providers → Update** for one agent. Running chats keep their CLI until the session ends. On mobile use **Update all** in either section.

To update the phone app itself:

- **iPhone**: Update the app in TestFlight.
- **Android**: The app offers a new version when your computers move to one, and shows it under **Settings → About**. You can also download the latest APK from [up.computer/download](https://up.computer/download/) and install it over the old one.

## Switch between Stable and Nightly

The desktop app does not move itself to the other track. To switch, pick the track in **Settings → About → Update track**, then install that track's app in place of this one: Nightly from the [Nightly releases](https://github.com/krl-gr/upcomputer/releases?q=nightly), Stable from [up.computer/download](https://up.computer/download/). The **Download** button beside the track opens the right page. Your threads and settings carry over.

- Going from Nightly to Stable, wait for a Stable release newer than your Nightly build. An older Stable may not support the database the Nightly build already updated.
- Moving a background service to an older Stable release requires running `up update --channel stable --allow-downgrade` on that host.

## Continue threads after restarts

**Settings → Maintenance → Continue threads after restarts** is enabled by default. After an update, crash, or reboot (once Up.computer starts again), supported active threads automatically resume—and threads waiting on subagents or monitors are woken and notified that background work stopped.

- Threads waiting for your approval, answer, or secret, and archived or snoozed threads, are not auto-resumed.
- After 3 consecutive crash recoveries of an unfinished turn, the thread waits for your next message.

## Update a connected server manually

| Situation                           | Action                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Background service / desktop server | Click **Update server** in **Settings → Environments** (desktop hosts relaunch automatically).        |
| Foreground `up serve`               | Update Up.computer on that machine, then restart `up serve`.                                          |
| Installed `up` CLI                  | Run `up update <version>` on the host (then `up service restart` if you declined the restart prompt). |

Up.computer is not published to npm. The desktop app and its server update from
[GitHub Releases](https://github.com/krl-gr/upcomputer/releases). So does a
[Linux server without the desktop app](./install.md#linux-server-without-a-desktop),
to Nightly versions only for now. Updating a server to a version without a server
download fails, and it keeps running its current version.

Providers installed with npm check for updates through the server's own npm, so
those checks use npm's configured registry, authentication, and proxy settings.
Configure npm on the server's machine. Providers installed with Homebrew or pnpm
check through those tools.

## Troubleshooting

For a version mismatch, update the side named in the notice. Reload the web app. Check that only one server owns the Up.computer home. If desktop reports incompatible migrations, use the last build that wrote the database or a compatible update.

### Update refused: old service launcher

An app update replaces the server process, but the launcher that restarts the service can be older. An old one can damage the database if an update rolls back, so Up.computer refuses the update and changes nothing. Launchers from before `0.0.44-nightly.20261220.793` need one restart.

If the error gives an `up service restart` command, run it on the host including any `--base-dir`, wait for reconnect and retry the app update. Otherwise, for an unverified launcher or database timeout directing you to update manually, follow these steps.

**Manual updates make no automatic database backup.** Work from a terminal outside Up.computer. Stopping the service closes integrated terminals.

1. Identify the home with `up service status`. Check `T3CODE_HOME` in the systemd unit or macOS LaunchAgent, or `--base-dir` in Windows Task Scheduler. Substitute that path throughout.
2. Disconnect all desktop SSH environments for this home until recovery finishes. Stop the service without uninstalling it. Wait for both launcher and server to exit.
   - If you ran `__service-launcher` in the foreground, press `Ctrl-C` in its terminal.
   - Linux: `systemctl --user stop t3code.service` then check `systemctl --user status t3code.service` for inactive.
   - macOS: `launchctl bootout gui/$(id -u)/com.t3tools.t3code.service` then wait until `launchctl print gui/$(id -u)/com.t3tools.t3code.service` reports no service.
   - Windows: disable then end `t3code-<domain>-<user>` in Task Scheduler. Verify no `t3.exe` for this home remains.
3. Copy the database and any `-wal` and `-shm` files to a **new directory**. Verify all copies before proceeding. For the default home on Linux or macOS:

   ```sh
   mkdir -m 700 ~/upcomputer-backup && cp ~/.upcomputer/userdata/statev2.sqlite* ~/upcomputer-backup/
   ```

   On Windows use PowerShell:

   ```powershell
   New-Item -ItemType Directory "$HOME\upcomputer-backup" -ErrorAction Stop | Out-Null
   Copy-Item "$HOME\.upcomputer\userdata\statev2.sqlite*" "$HOME\upcomputer-backup\" -ErrorAction Stop
   ```

4. Run the host's update command, typically `up update --yes --base-dir ~/.upcomputer`. Use `"$HOME\.upcomputer"` in PowerShell. Keep the correct home and add `--channel nightly` for Nightly. Follow database progress in `userdata/logs/boot-service.log`.
5. Check `up service status --base-dir <home>`. If stopped, disabled or missing, run `up service install --base-dir <home>` with the updated CLI. Reconnect SSH once running.

## Recover V1 threads

First launch copies `state.sqlite` to `statev2.sqlite`. Later changes don't sync. Messages carry over, live sessions and checkpoints don't. Repeat key constraints on the next turn.

Up.computer does not have a whole-thread export command. Before a major server update, stop the server and back up your `userdata` directory (`~/.upcomputer/userdata` by default, or `<base-dir>/userdata`).

If a migrated transcript is missing, inspect your backup read-only without pointing a server at it:

```sh
sqlite3 -readonly /path/to/recovery-copy/state.sqlite
```

```sql
-- List legacy threads
.headers on
.mode tabs
SELECT thread_id, title, updated_at
FROM projection_threads
ORDER BY updated_at DESC;

-- Print one transcript
SELECT role, text, created_at
FROM projection_thread_messages
WHERE thread_id = '<thread-id>'
  AND role IN ('user', 'assistant')
ORDER BY created_at, message_id;
```
