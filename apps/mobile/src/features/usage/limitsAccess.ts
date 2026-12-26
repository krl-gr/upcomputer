import type { UsageAccessPrompt } from "@t3tools/client-runtime/state/usage-access";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ServerProvider } from "@t3tools/contracts/server";

/**
 * The prompts Limits has to ask. Most agents show their limits without usage access, as the side
 * panel does, so only those whose limits wait for it are left.
 */
export function limitsAccessPrompts(
  prompts: readonly UsageAccessPrompt[],
  providersByEnvironment: ReadonlyMap<EnvironmentId, readonly ServerProvider[]>,
): readonly UsageAccessPrompt[] {
  return prompts.filter(({ environmentId, instanceId }) =>
    providersByEnvironment
      .get(environmentId)
      ?.some(
        (provider) =>
          provider.instanceId === instanceId && provider.usageLimits?.needsUsageAccess === true,
      ),
  );
}
