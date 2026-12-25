import type { OrchestrationV2ProviderFailure } from "@t3tools/contracts/orchestrationV2";

export type ProviderFailureReason =
  /** Not signed in, a rejected key, no credit or a blocked account. */
  | "account"
  | "model_unavailable"
  | "too_long"
  /** The model service was down, overloaded or unreachable. */
  | "service_down"
  /** The service refused this request for another reason. */
  | "rejected"
  /** The agent program ended or could not start. */
  | "agent_stopped"
  | "other";

const BY_CODE: ReadonlyArray<readonly [RegExp, ProviderFailureReason]> = [
  [
    /auth|unauthorized|api_?key|billing|credit|account|oauth_org|organization|verification/i,
    "account",
  ],
  [/model.*(unavailable|not_?found|unsupported)|not_?found.*model/i, "model_unavailable"],
  [/context_?(too_long|overflow|length|window)|output_?length|too_?large/i, "too_long"],
  [
    /overload|server_?error|connection_lost|stream(Disconnected|Connection)|timeout/i,
    "service_down",
  ],
  [
    /process_|crashed|session_open|turn_start|resume_failed|workspace_missing|instance_missing/i,
    "agent_stopped",
  ],
];

const BY_TEXT: ReadonlyArray<readonly [RegExp, ProviderFailureReason]> = [
  [
    /not signed in|isn't signed in|sign in|log ?in|unauthori[sz]ed|authenticat|api key|credit|billing|payment/i,
    "account",
  ],
  [/context (window|length)|too (long|large)|maximum (context|tokens)|prompt is too/i, "too_long"],
  [
    /model\b.{0,80}(not found|not supported|not available|isn't available|does not exist|no longer|unknown|retired)|(unknown|invalid|unsupported) model/i,
    "model_unavailable",
  ],
  [
    /overloaded|capacity|temporarily|unavailable|internal (server )?error|bad gateway|time(d )?out|fetch failed|econn|enotfound|socket|network|disconnected|high demand/i,
    "service_down",
  ],
  [/\bexited\b|quit while|couldn't start|spawn|enoent|killed/i, "agent_stopped"],
];

const STATUS = /(?:^|\b(?:HTTP|status|error|code|api_error)[\s:_(]*)([45]\d\d)\b/i;

function byStatus(status: number): ProviderFailureReason {
  if (status === 401 || status === 402 || status === 403) return "account";
  if (status === 404) return "model_unavailable";
  if (status === 413) return "too_long";
  return status >= 500 || status === 408 || status === 429 ? "service_down" : "rejected";
}

/**
 * The kind of a failure its class leaves open. The code and the text are read here and never
 * sent: a gateway can put anything in either.
 */
export function providerFailureReason(
  failure: OrchestrationV2ProviderFailure,
): ProviderFailureReason | undefined {
  if (failure.class !== "provider_error" && failure.class !== "unknown") return undefined;
  const code = failure.code ?? "";
  const text = `${failure.message}\n${failure.detail ?? ""}`;
  const coded = BY_CODE.find(([shape]) => shape.test(code))?.[1];
  if (coded !== undefined) return coded;
  const described = BY_TEXT.find(([shape]) => shape.test(text))?.[1];
  const status = STATUS.exec(code)?.[1] ?? STATUS.exec(text)?.[1];
  // A 400 often says which limit or model it is about, so its words come first.
  if (status !== undefined && (described === undefined || !status.startsWith("400"))) {
    return byStatus(Number(status));
  }
  return described ?? "other";
}
