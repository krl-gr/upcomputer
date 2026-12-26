import type { NoAgentScreenFailure } from "@t3tools/contracts/server";
import { msg } from "gt-react";

/**
 * Every string of the first agent's setup in the chat. A failure is one short
 * title, what happened, and one short line, why or what helps.
 */
export const FIRST_RUN_AGENT_COPY = {
  working: {
    downloading: msg("Setting up your agent"),
    starting: msg("Starting your agent"),
    slow: msg("Still starting your agent"),
    retrying: msg("Trying again"),
  },
  /** `slow` in one line, and the line under its title where it has one. */
  slow: msg("Still starting your agent. The first time can take a minute or two."),
  slowLine: msg("The first time can take a minute or two."),
  ready: msg("Your agent is ready"),
  failed: {
    timeout: {
      title: msg("Your agent didn't start"),
      line: msg("It took too long to respond."),
    },
    stopped: {
      title: msg("Your agent didn't start"),
      line: msg("It stopped while starting."),
    },
    download: {
      title: msg("Your agent didn't download"),
      line: msg("Check your internet connection."),
    },
    install: {
      title: msg("Your agent didn't install"),
      line: msg("Check your free disk space."),
    },
    locked: {
      title: msg("Your agent's files are in use"),
      line: msg("Restart your computer, then try again."),
    },
    blocked: {
      title: msg("Your agent was blocked"),
      line: msg("Allow OpenCode in your antivirus, then try again."),
    },
    settings: {
      title: msg("Your agent can't read its settings"),
      line: msg("Fix the mistake in opencode.json, then try again."),
    },
    data: {
      title: msg("Your agent can't open its files"),
      line: msg("They may be damaged."),
    },
    models: {
      title: msg("Free models aren't available"),
      line: msg("They may be back in a few minutes."),
    },
    auth: {
      title: msg("The free agent asks for a sign-in"),
      line: msg("Connect an agent you already use instead."),
    },
  } satisfies Record<NoAgentScreenFailure | "auth", { title: string; line: string }>,
  tryAgain: msg("Try again"),
  connectAnother: msg("Connect another agent"),
  report: msg("Report a problem"),
  /** Starts the feedback form's text. The reason is a fixed code, never a path or a log. */
  reportText: (reason: string) => msg`Setting up my first agent failed: ${{ reason }}`,
} as const;
