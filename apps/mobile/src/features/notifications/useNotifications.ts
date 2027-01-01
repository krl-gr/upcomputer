import { useServerConfigs } from "../../state/entities";
import { useWorkspaceState } from "../../state/workspace";
import { canUpdateProvider, isProviderUpdateActive } from "@t3tools/client-runtime/provider-update";
import {
  computerOutages,
  providerUpdates,
  type NotificationsEnvironment,
} from "./notificationsModel";

/** What the desktop's bell shows that the phone knows of: provider updates and computer outages. */
export function useNotifications() {
  const { environments } = useWorkspaceState();
  const configs = useServerConfigs();
  const kept: ReadonlyArray<NotificationsEnvironment> = environments
    .filter((environment) => environment.isEnabled)
    .map((environment) => ({
      environmentId: environment.environmentId,
      label: environment.environmentLabel,
      phase: environment.connectionState,
      providers: configs.get(environment.environmentId)?.providers ?? [],
    }));
  return {
    updates: providerUpdates(
      kept,
      (provider) => canUpdateProvider(provider) && !isProviderUpdateActive(provider),
    ),
    outages: computerOutages(kept),
  };
}

export function useNotificationCount() {
  const { updates, outages } = useNotifications();
  return updates.length + outages.length;
}
