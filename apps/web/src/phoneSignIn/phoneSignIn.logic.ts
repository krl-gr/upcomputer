import { isMacPlatform } from "@t3tools/shared/keybindingMatching";

export type PhoneSignInMethod = "github" | "google" | "email" | "passkey";

/** Which computer the copy names: "this Mac" on macOS, "this computer" on Windows and Linux. */
export type PhoneSignInPlace = "mac" | "computer";

export function phoneSignInPlace(platform: string): PhoneSignInPlace {
  return isMacPlatform(platform) ? "mac" : "computer";
}

/**
 * What the step shows. While the sign-in service loads, the likely methods show
 * disabled, so nothing moves when it answers.
 */
export type PhoneSignInView =
  | { readonly kind: "loading"; readonly methods: ReadonlyArray<PhoneSignInMethod> }
  | { readonly kind: "offer"; readonly methods: ReadonlyArray<PhoneSignInMethod> }
  | {
      readonly kind: "waiting";
      readonly methods: ReadonlyArray<PhoneSignInMethod>;
      readonly method: PhoneSignInMethod;
    }
  | { readonly kind: "failed"; readonly methods: ReadonlyArray<PhoneSignInMethod> }
  | { readonly kind: "done" };
