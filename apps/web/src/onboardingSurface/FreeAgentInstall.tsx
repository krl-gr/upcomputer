import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { isProviderInstallActive } from "@t3tools/client-runtime/provider-install";
import { isProviderCheckPending } from "@t3tools/client-runtime/state/provider-instance-display";
import { useGT, useMessages } from "gt-react";
import { useState } from "react";

import { SettingsRow } from "../components/settings/settingsLayout";
import { Button } from "../components/ui/button";
import { toastManager } from "../components/ui/toast";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { FIRST_RUN_AGENT_INSTANCE_ID } from "./upComputerOnboarding.logic";

/**
 * Whether the app can install this agent: only the free one, once a check did not find it. The
 * install also turns it on. `binaryPath` is the instance's own setting.
 */
export function offersFreeAgentInstall(provider: ServerProvider, config: unknown): boolean {
  const { binaryPath = "", serverUrl = "" } = (config ?? {}) as {
    readonly binaryPath?: string;
    readonly serverUrl?: string;
  };
  return (
    provider.instanceId === FIRST_RUN_AGENT_INSTANCE_ID &&
    !provider.installed &&
    !isProviderCheckPending(provider) &&
    serverUrl.trim() === "" &&
    (["", "opencode"].includes(binaryPath.trim()) ||
      /[\\/]tools[\\/]opencode[\\/]/.test(binaryPath))
  );
}

/** Installs the free agent after the first screen is gone, and shows how far the download is. */
export function FreeAgentInstallButton({
  environmentId,
  agent,
  size,
  disabled = false,
}: {
  readonly environmentId: EnvironmentId;
  readonly agent: string;
  readonly size: "xs" | "sm";
  readonly disabled?: boolean;
}) {
  const gt = useGT();
  const m = useMessages();
  const target = { environmentId, input: { instanceId: FIRST_RUN_AGENT_INSTANCE_ID } };
  const install = useEnvironmentQuery(serverEnvironment.providerInstallState(target), m).data;
  const startInstall = useAtomCommand(serverEnvironment.startProviderInstall, {
    reportFailure: false,
    reportDefect: false,
  });
  const [starting, setStarting] = useState(false);
  const failed = install?.phase === "failed" || install?.phase === "cancelled";
  const running = starting || isProviderInstallActive(install);
  const percent =
    install?.phase === "downloading" && install.totalBytes
      ? Math.round((install.downloadedBytes / install.totalBytes) * 100)
      : null;
  const start = async () => {
    setStarting(true);
    const result = await startInstall(target);
    setStarting(false);
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return;
    const failure = squashAtomCommandFailure(result);
    toastManager.add({
      type: "error",
      title: gt`Could not install ${{ agent }}`,
      ...(failure instanceof Error
        ? { description: thrownErrorMessage(failure, m) ?? failure.message }
        : {}),
    });
  };
  return (
    <span className="flex items-center gap-2">
      {failed && install.message ? (
        <span role="alert" className="text-xs text-destructive">
          {install.message}
        </span>
      ) : null}
      <Button
        size={size}
        variant="outline"
        aria-label={gt`Install ${{ agent }}`}
        data-track="free_agent.install"
        disabled={disabled || running}
        onClick={() => void start()}
      >
        {running
          ? percent === null
            ? gt`Installing…`
            : gt`Installing ${{ percent }}%`
          : failed
            ? gt`Try again`
            : gt({ context: "verb, installs an agent" })`Install`}
      </Button>
    </span>
  );
}

/** The same install in the agent's own settings. */
export function FreeAgentInstallRow(props: {
  readonly environmentId: EnvironmentId;
  readonly agent: string;
}) {
  const gt = useGT();
  return (
    <SettingsRow
      title={gt`Not installed`}
      description={gt`Up.computer can install ${{ agent: props.agent }} for you. Its free models need no account.`}
      control={<FreeAgentInstallButton {...props} size="sm" />}
    />
  );
}
