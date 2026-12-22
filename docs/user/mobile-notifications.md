# Mobile notifications

In the [phone apps](./install.md#mobile-app), get push alerts, Live Activities, and home-screen widgets on iOS and Android when agents finish, fail, or need your approval or input.

## Prerequisites

- Sign in to **UpComputer Connect** on both your phone and host machine (direct/Tailscale connections alone do not deliver background push notifications).
- Enable **Publish agent activity** in **Settings → Sharing & access** on the host.
- Enable **Device Notifications** in **Settings → Notifications** on mobile (Android requires Android 7.0+ and Google Play services).

## Live updates and widgets

- **Live progress**: Enable **Live Activity Updates** (iOS), **Agent Live Updates** (Android 16+, check **Live Update Settings** if missing), or **Ongoing Agent Activity** (older Android). Finished results stay visible for up to 15 minutes.
- **Silent live updates (Android 8+)**: Keep **Ongoing agent activity** on and disable **Agent alerts** in Android system notification settings.
- **iOS widget**: Add the **Agent Activity** widget to your Home Screen or Lock Screen (refreshes when you open Up.computer; marks unfinished work stale after 10 minutes).

## Notes

- Ordinary alerts are muted while the mobile app is in the foreground, though viewing a thread on another device does not silence your phone.
- Force-stopping Up.computer in Android system Settings pauses push delivery until you reopen the app.

## In a browser or on iPhone without the app

The web app can show the same alerts while it is closed: in Chrome, Edge or Firefox on a computer
or Android, and in Safari on iPhone or iPad with iOS 16.4 or newer.

On iPhone or iPad, notifications work only in the web app added to the Home Screen:

1. Open Up.computer in Safari, tap **Share**, then **Add to Home Screen**.
2. Open Up.computer from the new Home Screen icon, not from a Safari tab.
3. Open Settings and choose **Sign in to UpComputer Connect** at the bottom of its sidebar.
4. In **Settings → General**, choose **Enable on this device** next to **Notifications on this
   device**, then allow notifications.

In other browsers, start at step 3. Each browser is enabled separately, and the same button turns
it off. Signing out of UpComputer Connect also turns it off on that device. A device that is offline
for more than 4 hours misses the alerts sent meanwhile. The desktop app uses its own notifications
and does not show this option.
