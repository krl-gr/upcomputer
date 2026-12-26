import {
  type AccessSettingsEnvironment,
  accessSettingTarget,
} from "@t3tools/client-runtime/access-settings";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react";

import { AccessSwitch, useAccessSettingsEnvironment } from "./AccessSettingsSection";
import { useSearchableSetting } from "./settingsSearch";

/** The direct connections switch of one environment, while UpComputer Connect is on there. */
export function DirectConnectionsRow(props: { readonly environmentId: EnvironmentId }) {
  const entry = useAccessSettingsEnvironment(props.environmentId);
  return entry === undefined ? null : <DirectConnectionsSwitch entry={entry} />;
}

export function DirectConnectionsSwitch({ entry }: { readonly entry: AccessSettingsEnvironment }) {
  const gt = useGT();
  const setting = useSearchableSetting();
  if (accessSettingTarget("direct", entry) === null) return null;
  return (
    <AccessSwitch
      id="direct"
      title={setting("direct-connections").title}
      description={gt`Lets devices on the same network connect without the tunnel. They still need to sign in. This connection is not encrypted.`}
      settings={[entry]}
    />
  );
}
