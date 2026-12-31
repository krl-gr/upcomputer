import { useAuth } from "@clerk/react";
import { managedCapabilityDenial } from "@t3tools/client-runtime/contract-labels";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { useT3ConnectAuthPrompt } from "~/components/clerk/useT3ConnectAuthPrompt";
import { ScopedSwitch } from "~/components/settings/ScopedSwitch";
import { useOptionalSettingsScope } from "~/components/settings/SettingsScopeContext";
import { SettingsRow } from "~/components/settings/settingsLayout";
import { useSearchableSetting } from "~/components/settings/settingsSearch";
import {
  useScopedSettings,
  useUpdateScopedSettings,
} from "~/components/settings/useScopedSettings";
import { Button } from "~/components/ui/button";
import { firstManagedDenial, usePrimaryManagedPolicy } from "~/state/managedPolicy";

/** The Labs switch for guest links for artifacts. */
export function ArtifactGuestLinksRow() {
  // Clerk is only mounted when this build has UpComputer Connect.
  return hasCloudPublicConfig() ? <RowWithSignIn /> : <SwitchRow />;
}

function RowWithSignIn() {
  const searchableSetting = useSearchableSetting();
  const gt = useGT();
  const { isSignedIn } = useAuth();
  const { openAuthPrompt } = useT3ConnectAuthPrompt();
  if (isSignedIn !== false) return <SwitchRow />;
  return (
    <SettingsRow
      {...searchableSetting("artifact-guest-links")}
      description={gt`Share an artifact with a guest who uses it live in a browser. You keep or discard what they do. Sign in to UpComputer Connect to use it.`}
      control={
        <Button size="sm" variant="outline" onClick={openAuthPrompt}>
          <T>Sign in</T>
        </Button>
      }
    />
  );
}

function SwitchRow() {
  const searchableSetting = useSearchableSetting();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const gt = useGT();
  const messages = useMessages();
  const scope = useOptionalSettingsScope();
  const primaryPolicy = usePrimaryManagedPolicy();
  const connectDenial = firstManagedDenial(
    scope
      ? scope.connectedEnvironments.map((environment) => environment.serverConfig?.managedPolicy)
      : [primaryPolicy],
    (policy) => managedCapabilityDenial(policy, "connect", messages),
  );
  return (
    <SettingsRow
      serverScoped
      {...searchableSetting("artifact-guest-links")}
      settingKeys={["artifactGuestLinksEnabled"]}
      managed={settings.artifactGuestLinksEnabled ? undefined : connectDenial}
      description={
        <T>
          Share an artifact with a guest who uses it live in a browser. You keep or discard what
          they do. Needs UpComputer Connect: link this machine in{" "}
          <Link to="/settings/access" className="underline underline-offset-2">
            Sharing & access
          </Link>
          . Turning it off ends every link.
        </T>
      }
      control={
        <ScopedSwitch
          settingKeys={["artifactGuestLinksEnabled"]}
          checked={settings.artifactGuestLinksEnabled}
          onCheckedChange={(checked) =>
            updateSettings({ artifactGuestLinksEnabled: Boolean(checked) })
          }
          aria-label={gt`Guest links for artifacts`}
        />
      }
    />
  );
}
