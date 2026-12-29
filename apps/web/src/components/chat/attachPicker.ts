import { ATTACH_PICKER_TARGET_ATTRIBUTE } from "@t3tools/contracts/ipc";

import { isWindowsPlatform } from "../../lib/utils";

/**
 * Opens a file input's picker, in the project's folder on the Windows desktop app: Chromium's own
 * picker starts in the app's program folder there. `projectPath` is a folder on this computer.
 */
export function openAttachPicker(input: HTMLInputElement | null, projectPath: string | null) {
  if (!input) return;
  const pick = isWindowsPlatform(navigator.platform)
    ? window.desktopBridge?.pickInputFiles
    : undefined;
  if (!pick) {
    input.click();
    return;
  }
  input.setAttribute(ATTACH_PICKER_TARGET_ATTRIBUTE, "");
  void pick(projectPath)
    .catch(() => false)
    .then((opened) => {
      input.removeAttribute(ATTACH_PICKER_TARGET_ATTRIBUTE);
      if (!opened) input.click();
    });
}
