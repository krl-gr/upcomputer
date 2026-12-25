import { expect, it } from "@effect/vitest";

import { providerFailureReason } from "./providerFailureReason.ts";

const reasonOf = (code: string | null, message: string, detail?: string) =>
  providerFailureReason({
    class: "provider_error",
    code,
    message,
    retryable: null,
    ...(detail === undefined ? {} : { detail }),
  });

it.each([
  ["billing_error", "The Claude account in use has no credit.", "account"],
  ["ProviderAuthError", "OpenCode reported an error: x.", "account"],
  [null, "OpenCode reported an error: Invalid API key.", "account"],
  ["model_unavailable", "gpt-6 isn't available with your ChatGPT account.", "model_unavailable"],
  [null, "OpenCode reported an error: model kimi-k3 is no longer supported.", "model_unavailable"],
  ["context_too_long", "This conversation is too long.", "too_long"],
  [null, "400 input exceeds the context window of this model", "too_long"],
  ["api_error_529", "Claude stopped after several failed requests.", "service_down"],
  [null, "The model provider failed the request (HTTP 502).", "service_down"],
  [null, "OpenCode reported an error: fetch failed.", "service_down"],
  [null, "Anthropic rejected this request (HTTP 422).", "rejected"],
  ["process_exited_nonzero", "Claude Code exited with code 1.", "agent_stopped"],
  ["-32603", "Something nobody has seen in ~/Secret plan/notes.md", "other"],
] as const)("reads %s, %j as %s", (code, message, reason) => {
  expect(reasonOf(code, message)).toBe(reason);
});

it("leaves the classes that already say why alone", () => {
  expect(
    providerFailureReason({
      class: "usage_limit",
      code: null,
      message: "Codex usage limit reached.",
      retryable: true,
    }),
  ).toBeUndefined();
});
