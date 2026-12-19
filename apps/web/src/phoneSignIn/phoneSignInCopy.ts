import { msg } from "gt-react";

/** Every string of the phone sign-in step, so the copy changes in one place. */
export const PHONE_SIGN_IN_COPY = {
  optional: msg("Optional."),
  headline: msg("Sign in to use Up.computer on your phone."),
  intro: {
    mac: msg(
      "An account links the iPhone and Android app to this Mac. Your agents work without it.",
    ),
    computer: msg(
      "An account links the iPhone and Android app to this computer. Your agents work without it.",
    ),
  },
  skip: msg("Skip for now"),
  later: msg("You can sign in later in Settings, Sharing & access."),
  doneTitle: {
    mac: msg("This Mac is ready for your phone."),
    computer: msg("This computer is ready for your phone."),
  },
  continue: msg("Continue to agent setup"),
  methods: {
    github: { long: msg("Sign in with GitHub"), short: msg("GitHub") },
    google: { long: msg("Sign in with Google"), short: msg("Google") },
    email: { long: msg("Sign in with email"), short: msg("Email") },
    passkey: { long: msg("Sign in with a passkey"), short: msg("Passkey") },
  },
  cancel: msg("Cancel"),
  waiting: msg("Finish signing in in your browser."),
  failed: msg("Couldn't sign in. Try again, or skip for now."),
  scan: msg("Scan to get the app for iPhone or Android, then sign in there with the same account."),
  qrTitle: msg("Up.computer app for iPhone and Android"),
} as const;
