import type {
  DesktopUpdateEvent,
  DesktopUpdateFailureReason,
} from "@t3tools/contracts/errorTelemetry";
import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import * as Effect from "effect/Effect";

import * as DesktopProductEvents from "../telemetry/DesktopProductEvents.ts";
import type { DesktopUpdateInstallRecord } from "./updateMachine.ts";

/** The kind of an updater failure. `text` is read here and never sent: it can hold paths. */
export function updateFailureReason(text: string): DesktopUpdateFailureReason {
  const lower = text.toLowerCase();
  if (
    /enotfound|eai_again|econnrefused|econnreset|etimedout|net::err|network|socket hang up/u.test(
      lower,
    )
  )
    return "network";
  if (/signature|code sign|not signed|checksum|sha512/u.test(lower)) return "signature";
  if (/enospc|no space/u.test(lower)) return "disk_full";
  if (/eacces|eperm|permission denied|read-only/u.test(lower)) return "permission";
  return "other";
}

const RELEASE_VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-nightly\.[0-9.]{1,32})?$/;
// An administrator's own update feed can name a build anything.
const releaseVersion = (version: string | null | undefined) =>
  version != null && RELEASE_VERSION.test(version) ? version : "other";

/** Reports how app updates go. Each step of one version counts once per app session. */
export const make = (installedVersion: string) =>
  Effect.map(DesktopProductEvents.optional, (events) => {
    const seen = new Set<string>();
    const record = (event: Omit<DesktopUpdateEvent, "event" | "fromVersion">, from: string) => {
      const key = `${event.result} ${event.stage} ${event.toVersion}`;
      if (seen.has(key)) return Effect.void;
      seen.add(key);
      return events.record({
        event: "desktop.update",
        fromVersion: releaseVersion(from),
        ...event,
      });
    };
    let offered: string | null = null;

    return {
      observe: ({ status, availableVersion, downloadedVersion }: DesktopUpdateState) => {
        offered = downloadedVersion ?? availableVersion;
        if (status === "downloaded") {
          return record(
            { result: "downloaded", toVersion: releaseVersion(downloadedVersion) },
            installedVersion,
          );
        }
        return status === "available" || status === "manual"
          ? record(
              { result: "found", toVersion: releaseVersion(availableVersion) },
              installedVersion,
            )
          : Effect.void;
      },
      failed: (stage: "check" | "download" | "install", text: string) =>
        record(
          {
            result: "failed",
            stage,
            reason: updateFailureReason(text),
            ...(offered === null ? {} : { toVersion: releaseVersion(offered) }),
          },
          installedVersion,
        ),
      /** The record an earlier run left when it handed over to the installer. */
      settled: ({ fromVersion, targetVersion }: DesktopUpdateInstallRecord) => {
        const toVersion = releaseVersion(targetVersion);
        if (targetVersion === installedVersion && fromVersion !== installedVersion) {
          return record({ result: "installed", toVersion }, fromVersion);
        }
        return fromVersion === installedVersion && targetVersion !== installedVersion
          ? record(
              { result: "failed", stage: "install", reason: "not_applied", toVersion },
              fromVersion,
            )
          : Effect.void;
      },
    };
  });
