import { ATTACH_PICKER_TARGET_ATTRIBUTE } from "@t3tools/contracts/ipc";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Electron from "electron";

import * as ElectronDialog from "../../electron/ElectronDialog.ts";
import * as IpcChannels from "../channels.ts";
import * as DesktopIpc from "../DesktopIpc.ts";

class AttachPickerTargetError extends Schema.TaggedError<AttachPickerTargetError>()(
  "AttachPickerTargetError",
  { cause: Schema.Defect() },
) {}

/** The folder last picked from, by the project folder the picker started in ("" without one). */
const lastFolders = new Map<string, string>();

/**
 * A page cannot say where its file picker opens, and on Windows the first one opens in the app's own
 * program folder. This opens the dialog itself and hands the picked files to the page's marked
 * input, so the page gets the same change event and the same files with a path. False, with no
 * dialog shown, when the input cannot be reached; the page then opens its own picker.
 */
export const pickInputFiles = DesktopIpc.makeIpcMethod({
  channel: IpcChannels.PICK_INPUT_FILES_CHANNEL,
  payload: Schema.NullOr(Schema.String),
  result: Schema.Boolean,
  handler: Effect.fn("desktop.ipc.attachFiles.pickInputFiles")(function* (projectPath, event) {
    const dialog = yield* ElectronDialog.ElectronDialog;
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const contents = event ? Electron.webContents.fromId(event.sender.id) : undefined;
    if (!contents) return false;

    const send = (method: string, params: object) =>
      Effect.tryPromise({
        try: () => contents.debugger.sendCommand(method, params),
        catch: (cause) => new AttachPickerTargetError({ cause }),
      });
    const isFolder = (folder: string) =>
      fileSystem.stat(folder).pipe(
        Effect.map((info) => info.type === "Directory"),
        Effect.orElseSucceed(() => false),
      );

    return yield* Effect.gen(function* () {
      yield* Effect.acquireRelease(
        Effect.try({
          try: () => {
            const attached = contents.debugger.isAttached();
            if (!attached) contents.debugger.attach();
            return attached;
          },
          catch: (cause) => new AttachPickerTargetError({ cause }),
        }),
        (wasAttached) =>
          Effect.sync(() => {
            if (wasAttached || contents.isDestroyed() || !contents.debugger.isAttached()) return;
            contents.debugger.detach();
          }),
      );
      const { result } = yield* send("Runtime.evaluate", {
        expression: `document.querySelector("input[${ATTACH_PICKER_TARGET_ATTRIBUTE}]")`,
      });
      if (typeof result?.objectId !== "string") return false;

      const startKey = projectPath ?? "";
      let defaultPath = Electron.app.getPath("documents");
      for (const folder of [lastFolders.get(startKey), projectPath]) {
        if (!folder || !(yield* isFolder(folder))) continue;
        defaultPath = folder;
        break;
      }
      const files = yield* dialog.pickFiles({
        owner: Option.fromNullishOr(Electron.BrowserWindow.fromWebContents(contents)),
        defaultPath: Option.some(defaultPath),
        filters: [],
        multiple: true,
      });
      const [first] = files;
      if (first === undefined) return true;
      lastFolders.set(startKey, path.dirname(first));
      yield* send("DOM.setFileInputFiles", { files, objectId: result.objectId });
      return true;
    }).pipe(
      Effect.scoped,
      Effect.catchTags({
        AttachPickerTargetError: (error) =>
          Effect.logWarning("could not reach the page's file input", error).pipe(Effect.as(false)),
      }),
    );
  }),
});
