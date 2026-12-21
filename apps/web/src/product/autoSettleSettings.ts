import { isProductFeatureShown } from "./productFlags";

/**
 * Whether Settings, Threads shows Auto-settle. Without thread settlement the server never starts
 * the settlement worker and drops `threadAutoSettlement`, so the switches would do nothing; a
 * connected server that still settles threads keeps them.
 */
export function showsAutoSettleSettings(
  environments: ReadonlyArray<{
    readonly serverConfig?: {
      readonly environment: { readonly capabilities: { readonly threadAutoSettlement?: boolean } };
    } | null;
  }>,
  settlementShown = isProductFeatureShown("threadSettlement"),
): boolean {
  return (
    settlementShown ||
    environments.some(
      (environment) =>
        environment.serverConfig?.environment.capabilities.threadAutoSettlement === true,
    )
  );
}
