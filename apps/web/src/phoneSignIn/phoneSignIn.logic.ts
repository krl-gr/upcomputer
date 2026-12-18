import { UPCOMPUTER_SITE_URL } from "@t3tools/shared/upcomputerIdentity";

export type PhoneSignInMethod = "github" | "google" | "email" | "passkey";

/** Which computer the copy names. */
export type PhoneSignInPlace = "mac" | "pc" | "computer";

/**
 * What the offer shows. `methods` is undefined while the sign-in service loads:
 * the likely methods then show disabled, so nothing moves when it answers.
 */
export type PhoneSignInView =
  | { readonly kind: "offer"; readonly methods: ReadonlyArray<PhoneSignInMethod> | undefined }
  | {
      readonly kind: "waiting";
      readonly methods: ReadonlyArray<PhoneSignInMethod>;
      readonly method: PhoneSignInMethod;
    }
  | { readonly kind: "failed"; readonly methods: ReadonlyArray<PhoneSignInMethod> }
  | { readonly kind: "done" };

export const LIKELY_PHONE_SIGN_IN_METHODS: ReadonlyArray<PhoneSignInMethod> = [
  "github",
  "google",
  "email",
  "passkey",
];

/** The page with the iPhone and Android apps. One code serves both phones. */
export const PHONE_APP_URL = `${UPCOMPUTER_SITE_URL}/download/`;
