# Remote access

On the host, [install and sign in to an agent](./install.md#providers) and keep the computer awake. Install the [mobile app](./install.md#mobile-app), use [app.up.computer](https://app.up.computer) or open Up.computer on another desktop.

## UpComputer Connect

1. On the host, sign in under **Settings → Sharing & access**. Signing in to the desktop app turns on UpComputer Connect and agent activity for this computer, and adds the other computers on your account, which then show under **Computers**. On a server run `up remote` as your normal user, choose UpComputer Connect and follow the printed sign-in link on any device. Verify with `up status`.
2. Sign in to the same account on the other device. Every computer on the account is added and connects by itself. If one fails, open [Details](./t3-connect-troubleshooting.md).
3. Keep the desktop app open or install the [background service](./background-service.md) for unattended use. On Windows and Linux with a system tray, **Settings → Labs → Keep running in tray** lets you close the last window.

Everything goes through the UpComputer Connect tunnel unless you allow [direct connections](#connect-directly-on-the-same-network).

- While UpComputer Connect is on, computers that join your account later are added too. One you removed on a device stays removed there until you add it again or sign out.
- If your account already has as many computers as it allows, the app says so and leaves this one off.
- To stop sharing a computer, turn **UpComputer Connect** off in **Settings → Sharing & access**. Signing in again later turns it back on.

### Add a computer without signing in on it

Run `up connect --for you@example.com` on the new host. **Verify the address first. Its owner can take control of this machine.** In your signed-in account menu → **UpComputer Connect**, compare the code with the terminal before choosing **Add machine**. Use `up connect request status` or `up connect request cancel`. Repeat if expired.

Rename a host in **Settings → Environments** or run `up environment name "Big Box"`.

### Approve new devices

By default any device signed into your account can connect. Enable **Require approval for new devices** in **Settings → Sharing & access**. Approve the code within ten minutes from an existing device or run `up auth connect-device approve <code>` on the host.

### Connect directly on the same network

Turn on **Direct connections** in **Settings → Sharing & access** to let the desktop and mobile apps skip the tunnel when they can reach the host over your LAN or Tailscale. This is faster and allows attachments up to 2 GB. It is off by default, and you can switch it at any time without a restart.

- Devices still need to sign in.
- The connection is plain HTTP, so on a LAN it is not encrypted. Leave it off on a network you don't trust.
- While it is off, the host accepts connections only through the tunnel and from the computer itself.
- The switch appears while UpComputer Connect is on. A host that already listens on the network, through **Network access**, `up remote --lan`, or `T3CODE_HOST`, does not use it.
- On Windows, allow Up.computer when Windows Firewall asks.

### Machine limit

Each UpComputer Connect account can link up to **3 host machines** (phones and browsers don't count). To link another machine, deregister one you no longer use.

## Pair over a LAN or private network

No account required. Only use plain HTTP on a trusted network. **Keep pairing links and codes private.**

1. On desktop enable **Settings → Sharing & access → Network access**, restart and create a one-time pairing link. On a CLI host use `up remote --lan` or `up serve --lan` in the foreground, then `up pair`.
2. On the phone add an environment and choose **Scan QR code** or paste the link, then connect. On a computer open the pairing URL. For plain HTTP use the direct URL since [app.up.computer](https://app.up.computer) needs HTTPS.
3. After 30 days of inactivity, pair again. For a lost link, [revoke it and any unknown sessions](#manage-or-revoke-access) before making another.

### Reach one machine several ways

The desktop and phone apps learn LAN and Tailscale routes from any host that has **Direct connections** or **Network access** on, and prefer them when reachable. **Even with UpComputer Connect, such a LAN route uses unencrypted HTTP.** On untrusted networks, leave both off or [bind the background service to loopback](./background-service.md#local-network-access).

On a trusted network, allow Up.computer through Windows Firewall if prompted. In **Settings → Environments**, use **Add route** or reorder routes. A route discovered through Connect still depends on that login. Choose **Pair directly** while connected for independent authentication. Signing out or switching accounts removes Connect routes from this device.

### Tailscale HTTPS

Join both devices to a tailnet with [MagicDNS and HTTPS certificates](https://tailscale.com/docs/how-to/set-up-https-certificates) enabled (on Linux, grant [operator permission](https://tailscale.com/docs/reference/troubleshooting/linux/linux-operator-permission)).

- **Desktop**: Enable **Settings → Sharing & access → Tailscale HTTPS**. In WSL-only mode, sign in to Tailscale on Windows and keep WSL localhost forwarding enabled.
  It stays with the tailnet you turned it on for: on another one it pauses, and it comes back when you switch back. If you turned it on before Up.computer remembered the tailnet, the one in use when you first start the updated app counts. To use it on the other tailnet instead, turn it off and on there. The route on the first tailnet stays until you switch back and remove it with the command below.
- **CLI**: Run `up serve --tailscale-serve` or `up pair --tailscale` (use `--tailscale-serve-port` if 443 is taken; remove with `tailscale serve --https=443 --set-path=/ off`).

### Switch between computers

Once a second computer is connected, the sidebar shows a **Computers** section above
Projects. Select **All computers**, **This Mac** or another computer: Projects, Bots,
Threads, Tasks and Workers then show only that computer, and a new chat without a
project starts there. Each computer's row shows how many runs are working, waiting
for you or failed since you last looked, so nothing on another computer goes
unnoticed. When the section is collapsed, its title names the computer the sidebar
shows. Opening a thread from another computer switches the sidebar to it.

The dot on a computer's icon shows whether it is online, offline or needs an update.
Hover its row and select the info button to open the computer's page. It shows how
busy the computer is and what each chat uses there. Select a chat to see its
processes, open it, or force stop it when it slows the computer down. A computer on
an older version may show the chats of one agent together. An offline computer still
shows what it had when it was last connected.

On a Mac, press **Ctrl+1** to **Ctrl+9** to pick a computer and **Ctrl+0** for All
computers; on Windows and Linux, add **Alt**.

### Balance new threads across machines

On web and desktop with 2+ connected machines, enable **Settings → Environments → Load balancing** (per client) to auto-select a host for new threads in shared projects. Set each machine to **Prefer**, **Normal**, **Less often**, or **Manual only**.

## Desktop-managed SSH

Choose **Settings → Environments → Add environment → SSH** and enter a host or SSH alias. For Duo or 2FA on macOS/Linux enable SSH `ControlMaster` and connect from a terminal first.

- The Nightly app downloads its runtime to `~/.upcomputer/runtime` on a Linux host (x64 or arm64) using `curl` or `wget` and `tar`. With the Stable app, a macOS host, or a host without internet, first install the same Up.computer version on the host, with its [`up` command](./install.md#the-up-command) on the host's `PATH`. Check `ssh user@host 'sh -lc "up --version; command -v claude codex"'`.
- Opening desktop on the host can replace the SSH server using the same Up.computer home and interrupt work. Revoke sessions under **Sharing & access**.

## Browser on a remote environment

On desktop use **Servers** or **Forwarded ports** in the command palette to forward a remote port to localhost. On mobile long-press a localhost link or choose **Open on this device**. Turning off **Settings → Sharing & access → Preview tunnel** on the host disables both. Streamed tabs still work.

### Browser host setup

The first streamed tab downloads about 120 MB of Chromium. On minimal Linux or Ubuntu 23.10+, run `sudo up browser setup` once to install libraries, fonts and the sandbox profile. Run Up.computer itself as a regular user.

## Link another environment

To let agents work across machines, open **Settings → Environments → Linked environments → Link** on the source. Select the target and access level. Links are one-way unless you choose **Also link … back**. They don't chain and expire after 30 idle days.

The link and thread permissions both limit access. Below Full access, agents can modify only threads they start and skip project setup scripts. Prefer HTTPS or Tailscale. For a private LAN IP over plain HTTP, put the exact IP in `NO_PROXY` to keep credentials out of proxies. An encrypted link won't fall back to plain HTTP.

### Read a linked machine's threads

Open a remote thread link to follow it read-only. Choose **Connect to interact** for files or actions.

### Continue a thread on another machine

Update both machines. Finish or stop subagents. On an idle thread choose **Continue on another machine** from the menu (long-press on mobile), select the destination and confirm. Choose **Add project and move** to clone a missing project.

The original becomes read-only. Recent messages travel with the thread. Recreate scheduled prompts on the destination.

- **Git** needs a commit. A new worktree receives unpushed commits, edits and new files. Ignored files stay behind. Push first for transfers over 50 MB. An already checked-out branch gives you a detached checkout. A divergent destination branch can block the move.
- Commit and push submodule edits and changed Git LFS content first. Commit parent gitlink changes or avoid **Skip** on the destination. Stage LFS renames, copies and deletions. LFS files arrive as pointers and need Git LFS and a trusted endpoint. LFS inside submodules can't move.
- **No project** allows 10,000 entries and 50 MiB. Ignored files, `.env` variants and `node_modules` stay behind. Links, nested repositories, special files and incompatible names can block transfer.
- Subagent threads stay behind. If one resumes after a usage limit, its result goes to the moved thread. When that machine is off, Up.computer keeps trying for about a week and then says so in the copy left behind. Check the report for leftover work and `t3code/moved/…` branches. If limited by the link, open the destination and choose **Make it a normal thread** to lift those restrictions.

## Manage or revoke access

In **Settings → Sharing & access** filter to the intended host first. Changes can affect every displayed environment. Revoke unused links and each session for a lost device. **Sign out all other clients** also ends unused pairing links and incoming machine links.

Use `up pair --scope orchestration:read` to limit access. Repeat `--scope` for additional permissions. Re-pair to change them. **Account → UpComputer Connect → Deregister** or `up connect unlink` removes the host from Connect. Separately paired devices retain access.

For remote-only desktop use, disable **Settings → Environments → Local environment**.

## Guest links

Enable **Settings → Labs → Guest links** and UpComputer Connect on the online host. Choose **Share with guest** in the thread menu. The link works in one browser for 24 hours without sign-in.

**Guests see messages, files, reasoning and command output.** They can't browse the workspace or answer approvals. Review each proposed message and attachment before choosing **Send** (runs with the thread's permissions) or **Dismiss**. Choose **Stop sharing** in the thread or **Settings → Sharing & access → Shared threads** to revoke.

To share one page instead of a whole thread, see [guest links for artifacts](./artifacts.md#share-an-artifact).

## Mobile notifications

In the [phone apps](./install.md#mobile-app), sign in to UpComputer Connect on the phone and each host. Direct pairing alone doesn't deliver push alerts. Enable **Settings → Sharing & access → Publish agent activity** on each host (shares titles, models and status with the relay) and **Settings → Notifications → Device Notifications** on the phone.

While you use Up.computer on a computer, a finished turn waits up to two minutes before your phone alerts. Reading the thread on any device first skips the alert. Approvals, questions and failures always alert right away. To alert for finished turns right away too, turn off **Hold phone alerts while you're at your computer** in **Settings → General** on a computer or **Settings → Notifications** on the phone. It applies to every connected environment that publishes activity, and appears after you reconnect to one that just started publishing.

Ordinary alerts are muted in the foreground. Android needs Google Play services. Reopen after a force-stop and check system **Agent alerts**. Enable **Live Activity Updates** on iOS, **Agent Live Updates** on Android 16+ or **Ongoing Agent Activity** on older Android.

### In a browser or on iPhone without the app

The web app can show the same alerts while it is closed: in Chrome, Edge or Firefox on a computer or Android, and in Safari on iPhone or iPad with iOS 16.4 or newer.

On iPhone or iPad, this works only in the web app added to the Home Screen:

1. Open Up.computer in Safari, tap **Share**, then **Add to Home Screen**.
2. Open Up.computer from the new Home Screen icon, not from a Safari tab.
3. Open Settings and choose **Sign in to UpComputer Connect** at the bottom of its sidebar.
4. In **Settings → General**, choose **Enable on this device** next to **Notifications on this device**, then allow notifications.

In other browsers, start at step 3. Each browser is enabled separately, and the same button turns it off. Signing out of UpComputer Connect also turns it off on that device. A device that is offline for more than 4 hours misses the alerts sent meanwhile. The desktop app uses its own notifications and does not show this option.
