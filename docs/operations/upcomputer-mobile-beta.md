# Phone app beta builds

Up.computer's phone apps ship as a beta: the iPhone app through TestFlight and the Android app as
a signed APK on GitHub releases. Two workflows build them on GitHub's runners. Upstream's EAS and
Play workflows (`mobile-eas-*`, `mobile-android-apk.yml`) run only in `pingdotgg/t3code`.

| Workflow                     | Runner         | Result                                                            |
| ---------------------------- | -------------- | ----------------------------------------------------------------- |
| `mobile-ios-testflight.yml`  | `macos-26`     | An App Store build uploaded to TestFlight                         |
| `mobile-android-release.yml` | `ubuntu-24.04` | `Up.computer-android.apk`, attached to a release when given a tag |

The release workflow builds the APK beside the desktop apps for every nightly and stable release
and publishes the release with it attached, so a failed Android build stops the release (rerun the
failed jobs). After every release, nightly and stable, it uploads the iPhone app to TestFlight. The
internal "Team" group gets every build automatically; the public group gets only the stable builds we
add to it. Both workflows can be dispatched by hand. The site links to
`https://github.com/krl-gr/upcomputer/releases/latest/download/Up.computer-android.apk`, the newest
stable release's APK.

## Versions

The app version is the release's core version (`apps/desktop`'s version when dispatched without
one). iOS gets its `X.Y.Z` part. The build number, used as both the iOS build number and the
Android `versionCode`, counts minutes since 2026-01-01 UTC
(`.github/scripts/mobile-build-version.cjs`), so every build is newer than the last without a
stored counter.

Both builds read UpComputer Connect's public config from the `production` environment, as the
desktop release does. Without it the app has no sign-in.

## Credentials

| Secret                                            | Used for                                                                                                                                     |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`                         | The APK signing key (PKCS12, alias `upcomputer`). Installed APKs update only from APKs signed with it, so a Play release must keep this key. |
| `ANDROID_KEYSTORE_PASSWORD`                       | Its store and key password                                                                                                                   |
| `IOS_DISTRIBUTION_PRIVATE_KEY`                    | Private key of the Apple Distribution certificate. The workflow creates the certificate once through the API and reuses it until it expires. |
| `ASC_API_KEY`, `ASC_API_KEY_ID`, `ASC_API_ISSUER` | App Store Connect API key (`.p8` text), Admin role. Without them the workflow uses `APPLE_API_KEY*`, the notarization key.                   |

The maintainer keeps backups of the Android keystore and the iOS private key outside the
repository. Apple's side needs, registered by hand: the App Group
`group.computer.up.upcomputer.mobile`, App IDs `computer.up.upcomputer.mobile` (App Groups, Push
Notifications), `.sharing` and `.widgets` (App Groups), and an App Store Connect app for
`computer.up.upcomputer.mobile`. The iPhone workflow checks these first. When one is missing it
still builds the app unsigned, then fails with the missing pieces in the run summary.

Each run recreates the App Store profiles named `UpComputer CI <bundle id>`, so a capability added
on Apple's side reaches the next build without manual steps.
