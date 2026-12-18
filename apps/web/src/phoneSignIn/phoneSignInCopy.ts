import { msg } from "gt-react";

/** Every string of the phone sign-in offer, so the copy changes in one place. */
export const PHONE_SIGN_IN_COPY = {
  /** The offer's name, wherever it shows. */
  title: msg("Use Up.computer on your phone"),
  /** For the sidebar card, which is too narrow for the full name on one line. */
  titleShort: msg("Up.computer on your phone"),
  /** The agent setup page's label for the band. */
  band: msg("Phone"),
  optional: msg("Optional."),
  step: {
    headline: msg("Sign in to use Up.computer on your phone."),
    intro: {
      mac: msg(
        "An account links the iPhone and Android app to this Mac. Your agents work without it.",
      ),
      pc: msg(
        "An account links the iPhone and Android app to this PC. Your agents work without it.",
      ),
      computer: msg(
        "An account links the iPhone and Android app to this computer. Your agents work without it.",
      ),
    },
    skip: msg("Skip for now"),
    later: msg("You can sign in later in Settings, Sharing & access."),
    doneTitle: {
      mac: msg("This Mac is ready for your phone."),
      pc: msg("This PC is ready for your phone."),
      computer: msg("This computer is ready for your phone."),
    },
    continue: msg("Continue to agent setup"),
  },
  /** One line for the smaller surfaces: the setup page row and the sidebar card. */
  line: {
    mac: msg("Sign in to reach this Mac from the phone app."),
    pc: msg("Sign in to reach this PC from the phone app."),
    computer: msg("Sign in to reach this computer from the phone app."),
  },
  methods: {
    github: { long: msg("Sign in with GitHub"), short: msg("GitHub") },
    google: { long: msg("Sign in with Google"), short: msg("Google") },
    email: { long: msg("Sign in with email"), short: msg("Email") },
    passkey: { long: msg("Sign in with a passkey"), short: msg("Passkey") },
  },
  signIn: msg("Sign in"),
  notNow: msg("Not now"),
  cancel: msg("Cancel"),
  done: msg("Done"),
  getApp: msg("Get the app"),
  waiting: msg("Finish signing in in your browser."),
  failed: msg("Couldn't sign in. Try again, or skip for now."),
  failedShort: msg("Couldn't sign in. Try again."),
  failedRow: msg(
    "Couldn't sign in. Try again, or set this up later in Settings, Sharing & access.",
  ),
  ready: msg("Ready for your phone"),
  signedIn: msg("Signed in. Get the app and sign in there with the same account."),
  scan: msg("Scan to get the app for iPhone or Android, then sign in there with the same account."),
  scanShort: msg("Scan to get the app, then sign in there with the same account."),
  qrTitle: msg("Up.computer app for iPhone and Android"),
} as const;
