import {
  ARTIFACT_GUEST_PARAM,
  ARTIFACT_GUEST_ROUTE_PREFIX,
  ArtifactGuestEvent,
  ArtifactGuestPage,
  type ArtifactGuestSave,
} from "@t3tools/tasks-contracts/artifactGuestPage";
import type { GuestSaveOutcome } from "@t3tools/tasks-client/artifacts/guestSaves";
import { ArtifactFile } from "@t3tools/tasks-contracts/v1";
import * as Schema from "effect/Schema";

import type { ArtifactFramePage } from "../ui/ArtifactFrame.tsx";

const decodePage = Schema.decodeUnknownSync(ArtifactGuestPage);
const decodeFile = Schema.decodeUnknownSync(ArtifactFile);
const readEvent = Schema.decodeUnknownOption(Schema.fromJsonString(ArtifactGuestEvent));

export { readEvent as readGuestEvent };

export const guestUrl = (route: string, linkId: string, params: Record<string, string> = {}) =>
  `${ARTIFACT_GUEST_ROUTE_PREFIX}/${route}?${new URLSearchParams({ [ARTIFACT_GUEST_PARAM]: linkId, ...params })}`;

export interface LoadedGuestPage extends ArtifactFramePage {
  readonly round: number;
}

const readJson = async (url: string): Promise<unknown> => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The guest page got ${response.status}.`);
  return response.json();
};

export async function loadGuestPage(linkId: string): Promise<LoadedGuestPage> {
  const { assets, round, ...version } = decodePage(await readJson(guestUrl("page", linkId)));
  const files: Array<readonly [string, string]> = [];
  const unread = assets.entries();
  const readNext = async () => {
    for (const [index, name] of unread) {
      const url = guestUrl("asset", linkId, { version: String(version.version), name });
      const { mediaType, base64 } = decodeFile(await readJson(url));
      files[index] = [name, `data:${mediaType};base64,${base64}`];
    }
  };
  await Promise.all(Array.from({ length: 4 }, readNext));
  return { round, version, assets: Object.fromEntries(files) };
}

/** Null on success, or what to tell the guest. */
export async function redeemGuestLink(
  credential: string,
  name: string,
): Promise<"offline" | "unknown" | { readonly message: string } | null> {
  try {
    const response = await fetch(`${ARTIFACT_GUEST_ROUTE_PREFIX}/redeem`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ credential, name }),
    });
    if (response.ok) return null;
    const body = (await response.json().catch(() => null)) as { readonly message?: unknown } | null;
    return typeof body?.message === "string" ? { message: body.message } : "unknown";
  } catch {
    return "offline";
  }
}

export async function saveGuestState(
  linkId: string,
  save: ArtifactGuestSave,
  leaving = false,
): Promise<GuestSaveOutcome> {
  const response = await fetch(guestUrl("state", linkId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(save),
    keepalive: leaving,
  });
  if (response.ok) return "saved";
  // 429 came too soon; 5xx and an owner who is offline for a moment may pass.
  if (response.status === 429 || response.status >= 500) return "retry";
  if (response.status !== 409) return "refused";
  const body = (await response.json().catch(() => null)) as { readonly reason?: unknown } | null;
  return body?.reason === "unreachable" ? "retry" : "refused";
}
