import type { OrchestrationV2ProviderFailure } from "@t3tools/contracts/orchestrationV2";
import { makeProviderFailure } from "@t3tools/provider-core/server/failure";

import { isCursorAgentSdkRunnerError } from "./CursorAgentSdk.ts";
import { isCursorSdkError } from "./sdk.ts";

export interface CursorFailureReason {
  readonly message: string;
  readonly code?: string | undefined;
}

// Local agent-loop failures reach RunResult.error as `{ message: "<title> <detail>" }` without
// the ErrorCode, so the server's own wording is the only signal left. limitFailure.ts reads coded
// errors; a passing rate limit is not a usage limit.
const usageLimitText = /\b(?:usage|spend) limit(?:s|ed)?\b|\bhit your\b[^.]*\blimit\b/i;

/** The SDK's own error under the runner wrapper. Other thrown values are defects and stay generic. */
export function cursorSdkErrorReason(cause: unknown): CursorFailureReason | undefined {
  const error = isCursorAgentSdkRunnerError(cause) ? cause.cause : cause;
  return isCursorSdkError(error, "CursorSdkError")
    ? { message: error.message, code: error.code }
    : undefined;
}

export function cursorRunFailure(input: {
  readonly reason: CursorFailureReason | undefined;
  readonly model: string;
  readonly class: "provider_error" | "transport_error";
  /** What cursorLimitKind read from the error: spent quota, or a passing rate limit. */
  readonly limit?: "usage" | "rate" | undefined;
  readonly cause?: unknown;
}): OrchestrationV2ProviderFailure {
  const code = input.reason?.code?.trim() || undefined;
  const raw = input.reason?.message.trim() || undefined;
  // Transport dumps arrive as `Error: ConnectError: [unavailable] <detail>`, and
  // ConnectError messages repeat their code as a `[resource_exhausted] ` prefix.
  const detail =
    raw
      ?.replace(/^Error:\s*/u, "")
      .replace(/^[A-Za-z]+Error:\s*/u, "")
      .replace(/^\[[a-z_]+\]\s*/u, "")
      .trim() || undefined;
  if (input.limit === "usage" || usageLimitText.test(detail ?? "")) {
    const model = input.model === "auto" || input.model === "default" ? "" : ` for ${input.model}`;
    // Cursor names its reset date only in prose; keep that sentence visible.
    const resetSentence = /[^.!]*\breset[^.!]*[.!]/iu.exec(detail ?? "")?.[0]?.trim();
    return makeProviderFailure({
      cause: input.cause,
      class: "usage_limit",
      driver: CURSOR_DRIVER,
      message: `Grok Build usage limit reached${model}.${
        resetSentence === undefined ? "" : ` ${resetSentence}`
      } Switch to another model or provider to keep working now.`,
      code: code ?? null,
      detail: raw,
    });
  }
  if (input.limit === "rate") {
    return makeProviderFailure({
      cause: input.cause,
      class: input.class,
      driver: CURSOR_DRIVER,
      message:
        "Grok Build is busy or limiting requests right now. Wait a moment, then send the message again.",
      code: code ?? null,
      detail: raw,
    });
  }
  // UpComputer: users know this driver as Grok Build, as PROVIDER_DISPLAY_NAMES shows it.
  const reason = detail?.replace(/[.\s]+$/u, "");
  if (input.class === "transport_error") {
    return makeProviderFailure({
      cause: input.cause,
      class: input.class,
      driver: CURSOR_DRIVER,
      message: `Grok Build's servers didn't respond${reason === undefined ? "" : ` (${reason})`}. Check your connection and send again.`,
      code: code ?? null,
      detail: raw,
    });
  }
  return makeProviderFailure({
    cause: input.cause,
    class: input.class,
    driver: CURSOR_DRIVER,
    message:
      reason === undefined
        ? undefined
        : `Grok Build reported an error: ${reason}. Send the message again.`,
    code: code ?? null,
    detail: raw,
  });
}

const CURSOR_DRIVER = "cursor";
