# UpComputer Connect troubleshooting

When a connection fails, open **Settings → Environments**, select the environment, and choose **Details** (**What went wrong** on mobile). The first failed stage identifies the cause below. On the host itself, run `up connect status` or check **Settings → Sharing & access**.

## The host's tunnel is offline

UpComputer Connect could not reach the host's tunnel (host is asleep/offline, Up.computer isn't running, or outbound port 7844 is blocked).

1. Confirm the host is awake and running Up.computer.
2. Run `up connect status` on the host.
3. If the host was offline for 7+ days on an older version, start and update Up.computer on the host to recreate its tunnel.

## Port 7844 is blocked on the host

`cloudflared` connects outbound to Cloudflare on **TCP and UDP port 7844** (normal web traffic still works when 7844 is blocked).

- **Tailscale exit node**: Run `tailscale set --exit-node=` on the host or allow outbound 7844 on the exit node.
- **Work VPN / firewall**: Allow outbound TCP/UDP 7844, or bypass UpComputer Connect by adding a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

<a id="the-tunnel-works-but-t3-code-does-not-answer"></a>

## The tunnel works, but Up.computer does not answer

The tunnel is up, but Up.computer didn't respond on `127.0.0.1` (crashed, starting up, port changed, or `T3CODE_HOST` bound only a non-loopback IP).

Restart Up.computer on the host (`up service restart` for a background service) and run `up connect status`.

<a id="t3-code-on-the-host-returned-an-error"></a>

## Up.computer on the host returned an error

The host answered but couldn't complete the request. A full disk on the host is one cause.

1. Check that the host has free disk space.
2. Restart Up.computer on the host (`up service restart` for a background service).
3. If it keeps failing, copy the diagnostics from **Details** and look for the trace ID in Up.computer's log on the host.

<a id="the-t3-connect-address-does-not-resolve-or-answer"></a>

## The UpComputer Connect address does not resolve or answer

The host's UpComputer Connect address failed DNS, TLS, connection, or timed out.

1. Confirm the host is online and run `up connect status`.
2. If only the host fails, check DNS/VPN/proxy (stale DNS caches clear in ~30 minutes).
3. If the address is missing from public DNS, wait: the host asks UpComputer Connect to publish it again after 5 minutes, and it can take 30 more to appear everywhere.
4. If the address no longer points to this host, re-link it: toggle **UpComputer Connect** off and on in **Settings → Sharing & access**, or run `up connect link` and restart the server.

<a id="this-device-cant-reach-t3-connect"></a>

## This device can't reach UpComputer Connect

If the app says **UpComputer Connect did not answer in time**, UpComputer Connect itself may be slow. Wait a few minutes while Up.computer retries.

If it keeps failing, or the app says **This device can't reach UpComputer Connect**, check the client device's network:

1. Check for captive portals or dead Wi-Fi.
2. Check VPN, firewall and DNS filtering.
3. Try another network or add a direct Tailscale route ([Reach one machine several ways](./remote-access.md#reach-one-machine-several-ways)).

## Sign-in, account, or link problems

- **Different account**: Sign in to the same UpComputer Connect account on both sides (on host: `up connect logout && up connect`).
- **UpComputer Connect disabled on host**: Turn on **Settings → Sharing & access → UpComputer Connect** or run `up connect`.
- **Host needs to reconnect**: The host signs with a different key than the one UpComputer Connect stored when it was linked. Open Up.computer on the host while signed in to UpComputer Connect and it links itself again (a host set up with `up connect` does this when it starts). If it still fails, turn **UpComputer Connect** off and on in **Settings → Sharing & access** on the host.
- **Link not yet applied**: Restart Up.computer on the host (`up service restart` or restart desktop app).
- **Expired session**: Sign out of UpComputer Connect and sign back in.
- **Waiting for device approval**: Approve the displayed code from an existing device or run `up auth connect-device approve <code>` on the host ([Approve new devices](./remote-access.md#approve-new-devices)).
- **Machine limit reached**: Remove an unused host from your account's UpComputer Connect page, then restart the host.

## The clock is off

UpComputer Connect uses short-lived signed proofs. Enable automatic date and time on both the host and client device, then retry.

<a id="the-host-runs-an-older-t3-code"></a>

## The host runs an older Up.computer

Update Up.computer on the host machine ([Updating Up.computer](./updating.md)).

<a id="t3-connect-returned-an-error"></a>

## UpComputer Connect returned an error

| Error                                            | Fix                                                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `environment_link_limit_exceeded` / tunnel limit | Remove an unused host from your account's UpComputer Connect page, then restart the host.                                     |
| `auth_invalid` / `invalid_bearer`                | Run `up connect login` (or `up connect logout && up connect`), then restart the server.                                       |
| Expired or invalid link proof                    | Sync system clock, update Up.computer, and restart.                                                                           |
| HTTP 403 (unrecognized)                          | If device approval is on, update the client and approve it; otherwise check proxies/firewalls and save any Cloudflare Ray ID. |
| HTTP 408, 429, or 5xx                            | Temporary—wait a few minutes for automatic retry.                                                                             |

After fixing a permanent error, restart the host (`up service restart` or restart `up serve`). If Up.computer stops when SSH disconnects, see [background-service troubleshooting](./background-service.md#troubleshooting).

## Report a problem

Remove sensitive details before sharing diagnostics in an issue on [GitHub](https://github.com/krl-gr/upcomputer/issues) with:

- **Copy diagnostics** from the environment's **Details**
- Output of `up connect status` on the host
- Trace ID (if shown)
- `~/.upcomputer/userdata/logs/relay-client.ndjson` (tunnel tokens are already stripped)
