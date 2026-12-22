import { createPhoneSwitch, type PhoneSwitchStorage } from "../../lib/phoneSwitch";

/** Up.computer: the browser and device pills over the composer are off until asked for. */
export function createPreviewPillsSwitch(storage: PhoneSwitchStorage) {
  return createPhoneSwitch(storage, "upcomputer.preview-pills-shown.v1", false);
}

/** Which of the environment's previews the thread counts for its pills. */
export function previewPillSources(
  shown: boolean,
  environment: { readonly devices: boolean; readonly browser: boolean },
) {
  return { devices: shown && environment.devices, browser: shown && environment.browser };
}
