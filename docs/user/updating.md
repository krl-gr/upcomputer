# Updating Up.computer

Up.computer clients and servers can run on different machines and must share a compatible orchestration protocol. When a server or provider is behind, the bell at the bottom of the sidebar and **Settings → Environments** handle updates. A dot on the bell means an update or a notification is waiting.

## Update everything at once

On a machine that is always on (up about 22 hours a day for two of the last three days), the desktop app and the Up.computer background service download updates for their current track in advance. On other machines, such as laptops and new installs, updates download when you choose to update. Preparing an update leaves the app and server running. Choose when to install it, since restarting can interrupt work. Nightly builds can download several times a day. The desktop app also waits for you when Windows or NetworkManager marks the connection as metered.

Choose **Update everything** under Updates in the sidebar's bell (web or desktop) to update outdated providers, behind servers, and the desktop app in one step.

- The bell says what will update. While it runs, a progress bar next to the bell shows each step; click it to view per-machine progress or retry failures.
- Confirmation dialogs show which machines are skipped (offline or manual-only) and how many active threads will pause/resume.
- Choose **Later** on the desktop restart countdown to restart from the progress bar when ready.

## Switch between Stable and Nightly

The desktop app does not move itself to the other track. To switch, pick the track in **Settings → About → Update track**, then install that track's app in place of this one: Nightly from the [Nightly releases](https://github.com/krl-gr/upcomputer/releases?q=nightly), Stable from [up.computer/download](https://up.computer/download/). The **Download** button beside the track opens the right page. Your threads and settings carry over.

- Going from Nightly to Stable, wait for a Stable release newer than your Nightly build. An older Stable may not support the database the Nightly build already updated.
- Moving a background service to an older Stable release requires running `up update --channel stable --allow-downgrade` on that host.

## Continue threads after restarts

**Settings → Maintenance → Continue threads after restarts** is enabled by default. After an update, crash, or reboot (once Up.computer starts again), supported active threads automatically resume—and threads waiting on subagents or monitors are woken and notified that background work stopped.

- Threads waiting for your approval, answer, or secret, and archived or snoozed threads, are not auto-resumed.
- After 3 consecutive crash recoveries of an unfinished turn, the thread waits for your next message.
- Updating from V1? Read [Threads from older Up.computer versions](./thread-migration.md).

## Update a connected server manually

| Situation                           | Action                                                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Background service / desktop server | Click **Update server** in **Settings → Environments** (desktop hosts relaunch automatically).        |
| Foreground `up serve`               | Update Up.computer on that machine, then restart `up serve`.                                          |
| Installed `up` CLI                  | Run `up update <version>` on the host (then `up service restart` if you declined the restart prompt). |

Up.computer is not published to npm. The desktop app and its server update from
[GitHub Releases](https://github.com/krl-gr/upcomputer/releases). Release
downloads for servers that run without the desktop app are not published yet, so
updating such a server fails and it keeps running its current version.

Providers installed with npm check for updates through the server's own npm, so
those checks use npm's configured registry, authentication, and proxy settings.
Configure npm on the server's machine. Providers installed with Homebrew or pnpm
check through those tools.

## Update providers

Open **Settings → Providers** and click **Update now** on individual providers or **Update all** across connected environments. Running chats keep using their current CLI until they end; new sessions and model catalogs refresh automatically. (Provider update checks in **Settings → Maintenance** must be enabled to fetch model catalog updates.)

Turn on **Automatically update provider CLIs** (**Automatic updates** on mobile) in **Settings → Providers → Advanced** to install compatible updates per environment when no agent is working or waiting for your approval. A new release is installed once it has been out for a day, and a failed update is retried once a day later (requires provider update checks).

## Mobile updates

- Update connected environments and providers from **Settings → Environments** on mobile. A provider's own page in **Settings → Providers** can also install a recommended version and copy the update command, and **Update all** at the top of **Providers** updates every provider that is behind on the environments you have selected. It leaves out environments you can only view and installations Up.computer can't update itself, and it is hidden while a project is selected.
- **iPhone**: Update the app in TestFlight.
- **Android**: The app offers a new version when your computers move to one, and shows it under **Settings → About**. You can also download the latest APK from [up.computer/download](https://up.computer/download/) and install it over the old one.

## Troubleshooting

- **Version mismatch**: Update whichever side (app or server) the connection notice names.
- **Failed update**: Retry once; confirm you updated the host machine (not just the client) and that only one server owns the Up.computer home directory.
- **Update refused: run the command from the refusal on the server machine**: A background service last started by an older version may roll an update back when its database upgrade takes long. After an earlier timeout, or with a large database, the server refuses the update from the app and keeps running. Update on the host once instead, in a terminal outside Up.computer, since stopping the service closes Up.computer's terminals. It has no time limit but makes no backup, and the server is down until the upgrade ends. On Linux:
  1. Stop the service: `systemctl --user stop t3code`.
  2. Copy the database file that the message names, with any `-wal` and `-shm` files beside it. For the default home folder: `mkdir -m 700 ~/upcomputer-backup && cp ~/.upcomputer/userdata/statev2.sqlite* ~/upcomputer-backup/`.
  3. Run the command from the message (`up update --yes --base-dir <home folder>`). It returns right away and the service finishes the upgrade; follow "Upgrading database (N of M)" in `userdata/logs/boot-service.log` in that home folder. If the upgrade is interrupted, finished steps are kept and only the interrupted one starts over. Later updates can run from the app again, however long the database upgrade takes.
- **Desktop won't start?** If the recovery window reports an incompatible migration history, use the build that last wrote to the database or install a compatible update. Select **Update** if available or **Copy details** for a bug report.

### Update refused: old service launcher

An app update replaces the server process, but an older background service launcher keeps running until the service restarts. Launchers from before `0.1.17-nightly.20261217.6373` (or launchers whose version cannot be verified) can damage the database if an update rolls back, so Up.computer refuses the remote update and leaves everything running unchanged.

#### If the error gives a `up service restart` command

Your service definition already points to a safe launcher, and only the old launcher process is still running. Run the `up service restart` command from the error on the server machine (keeping its `--base-dir` flag if shown), wait for the server to reconnect, and update from the app again. You do not need the manual steps below.

#### Manual update on the server

Use these steps when a restart is not enough or the running launcher could not be verified.

> **Warning:** This manual update path makes **no automatic database backup**. Do not skip the backup step below.

First, identify the Up.computer home directory (`<Up.computer home>`) and database path for the service:

- The default Up.computer home is `~/.upcomputer` on Linux/macOS and `%USERPROFILE%\.upcomputer` on Windows (`$HOME\.upcomputer` in PowerShell).
- If the service uses a custom home, run `up service status` or inspect the installed service definition:
  - **Linux**: Check `T3CODE_HOME` in `systemctl --user cat t3code.service` (`~/.config/systemd/user/t3code.service`).
  - **macOS**: Check `T3CODE_HOME` in `~/Library/LaunchAgents/com.t3tools.t3code.service.plist`.
  - **Windows**: Check the `--base-dir` argument in the `t3code-<domain>-<user>` task's action in Task Scheduler.
- The database is `<Up.computer home>/userdata/statev2.sqlite` (versions before `0.1.0` use `state.sqlite`).

Then follow these steps in order:

1. **Disconnect all Up.computer SSH environments for this home** on every desktop before stopping the service. Keep them disconnected on every desktop until recovery is complete, so a desktop SSH environment does not reconnect and start another server against the same database while the service is stopped. Regular SSH terminals can stay open.
2. **Stop the running service** while keeping its service definition installed:
   - If you started `__service-launcher` in the foreground, press `Ctrl-C` in its terminal.
   - **Linux**: Run `systemctl --user stop t3code.service`. Keep the unit installed.
   - **macOS**: Run `launchctl bootout gui/$(id -u)/com.t3tools.t3code.service`. Keep the plist (`~/Library/LaunchAgents/com.t3tools.t3code.service.plist`).
   - **Windows**: Open Task Scheduler, find the `t3code-<domain>-<user>` task (for `%USERDOMAIN%` and `%USERNAME%`), **disable** it, and then **End** it. Keep the task.
3. **Wait for both the launcher and server processes to exit completely** before touching the database:
   - **Linux**: Confirm `systemctl --user status t3code.service` shows the service is inactive with no running processes.
   - **macOS**: Confirm `launchctl print gui/$(id -u)/com.t3tools.t3code.service` reports that the service could not be found (plain `bootout` can return before shutdown finishes).
   - **Windows**: Confirm the task shows Ready/Disabled in Task Scheduler and no `t3.exe` process for this home is still running.
4. **Copy the database with its `-wal` and `-shm` files** (this path makes no automatic backup):
   - **Linux / macOS** (replace `~/.upcomputer` with your `<Up.computer home>` and `statev2.sqlite` with `state.sqlite` if pre-0.1.0):
     ```sh
     mkdir -m 700 ~/t3-backup && cp ~/.upcomputer/userdata/statev2.sqlite* ~/t3-backup/
     ```
   - **Windows (PowerShell)** (replace `$HOME\.upcomputer` with your `<Up.computer home>` and `statev2.sqlite` with `state.sqlite` if pre-0.1.0):
     ```powershell
     New-Item -ItemType Directory "$HOME\upcomputer-backup" -ErrorAction Stop | Out-Null
     Copy-Item "$HOME\.upcomputer\userdata\statev2.sqlite*" "$HOME\upcomputer-backup\" -ErrorAction Stop
     ```
   Use a new backup directory name if `t3-backup` already exists so you never overwrite an earlier backup or mix `-wal` files from different runs. Verify that the main database file and any `-wal` and `-shm` files beside it were copied.
5. **Run the update in a fresh terminal outside Up.computer** (a fresh PowerShell window on Windows):
   - **Linux / macOS**:
     ```sh
     up update --yes --base-dir ~/.upcomputer
     ```
   - **Windows (PowerShell)**:
     ```powershell
     up update --yes --base-dir "$HOME\.upcomputer"
     ```
   Replace `~/.upcomputer` / `$HOME\.upcomputer` with your `<Up.computer home>` so an outside shell's `T3CODE_HOME` cannot redirect the update. Pass `--channel nightly` if this host tracks Nightly, or pass an exact release (`up update <version> --yes --base-dir <Up.computer home>`).
6. **Check and repair the service**: With the updated `up` CLI and the same `--base-dir`, check `up service status --base-dir <Up.computer home>`. If the service is stopped, disabled, or missing (including on Windows after disabling the Task Scheduler task), run `up service install --base-dir <Up.computer home>`. Once the service is running again, you can reconnect the Up.computer SSH environments from step 1.
