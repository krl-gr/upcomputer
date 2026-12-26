// oxlint-disable effecttsgo/node-builtin-import -- clone-preserving copies have no Effect API
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import type { ThreadId } from "@t3tools/contracts/baseSchemas";

import {
  createDeterministicAttachmentId,
  parseAttachmentFileExtension,
  parseAttachmentUuid,
} from "../attachmentStore.ts";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

interface SourceAttachment {
  readonly id: string;
  /** The file itself, and text extracted from it. */
  readonly files: Array<string>;
}

export type SourceAttachments = ReadonlyMap<string, ReadonlyArray<SourceAttachment>>;

/** T3 Code's attachments by the UUID in their id. */
export function listAttachments(userdata: string): SourceAttachments {
  const byId = new Map<string, SourceAttachment>();
  const byUuid = new Map<string, Array<SourceAttachment>>();
  let names: ReadonlyArray<string> = [];
  try {
    names = NodeFS.readdirSync(NodePath.join(userdata, "attachments"));
  } catch {
    // No attachment was ever added.
  }
  for (const name of names) {
    const id = name.split(".", 1)[0]!;
    const uuid = parseAttachmentUuid(id);
    if (uuid === null || name.endsWith(".part")) continue;
    let attachment = byId.get(id);
    if (attachment === undefined) {
      attachment = { id, files: [] };
      byId.set(id, attachment);
      byUuid.set(uuid, [...(byUuid.get(uuid) ?? []), attachment]);
    }
    attachment.files.push(name);
  }
  return byUuid;
}

/**
 * Gives a thread its own copy of every attachment its history names. Ids carry their thread, and
 * deleting a thread deletes the files under its ids, so an imported thread cannot share them.
 */
export function makeAttachmentCopier(input: {
  readonly attachments: SourceAttachments;
  readonly userdata: string;
  readonly attachmentsDir: string;
  readonly threadId: ThreadId;
}) {
  const renamed = new Map<SourceAttachment, string>();
  const written: Array<string> = [];

  const newId = (attachment: SourceAttachment) => {
    let id = renamed.get(attachment);
    if (id === undefined) {
      const extension = parseAttachmentFileExtension(attachment.id);
      id = `${createDeterministicAttachmentId(input.threadId, attachment.id)}${
        extension === null ? "" : `-${extension}`
      }`;
      renamed.set(attachment, id);
    }
    return id;
  };

  return {
    rename: (stored: string) => {
      let result = "";
      let from = 0;
      for (const { 0: uuid, index } of stored.matchAll(UUID)) {
        for (const attachment of input.attachments.get(uuid) ?? []) {
          const start = index - attachment.id.indexOf(uuid);
          if (start < from || !stored.startsWith(attachment.id, start)) continue;
          result += stored.slice(from, start) + newId(attachment);
          from = start + attachment.id.length;
          break;
        }
      }
      return from === 0 ? stored : result + stored.slice(from);
    },
    copy: async () => {
      if (renamed.size === 0) return;
      await NodeFS.promises.mkdir(input.attachmentsDir, { recursive: true });
      for (const [attachment, id] of renamed) {
        for (const file of attachment.files) {
          const target = NodePath.join(
            input.attachmentsDir,
            `${id}${file.slice(attachment.id.length)}`,
          );
          written.push(target);
          await NodeFS.promises.copyFile(
            NodePath.join(input.userdata, "attachments", file),
            target,
            NodeFS.constants.COPYFILE_FICLONE,
          );
        }
      }
    },
    undo: async () => {
      for (const file of written) await NodeFS.promises.rm(file, { force: true });
    },
  };
}

export function attachmentBytes(userdata: string, attachments: SourceAttachments): number {
  let total = 0;
  for (const { files } of [...attachments.values()].flat()) {
    for (const file of files) {
      total +=
        NodeFS.statSync(NodePath.join(userdata, "attachments", file), { throwIfNoEntry: false })
          ?.size ?? 0;
    }
  }
  return total;
}
