import { msg } from "gt-react";

/** Every string of the no-agent screen, so the copy changes in one place. */
export const NO_AGENT_COPY = {
  offer: {
    title: msg("Let's get you an agent"),
    intro: {
      mac: msg(
        "We didn't find Claude Code, Codex or another coding agent on this Mac. Up.computer works with the agents you already have.",
      ),
      pc: msg(
        "We didn't find Claude Code, Codex or another coding agent on this PC. Up.computer works with the agents you already have.",
      ),
      computer: msg(
        "We didn't find Claude Code, Codex or another coding agent on this computer. Up.computer works with the agents you already have.",
      ),
      /** A client on another device: the agents belong to the named computer. */
      remote: (computer: string) =>
        msg`We didn't find Claude Code, Codex or another coding agent on ${{ computer }}. Up.computer works with the agents you already have.`,
    },
    installTitle: msg("Install a free agent"),
    installTag: msg("Easiest"),
    installDescription: msg("OpenCode with free models. It will help you set up the rest."),
    readyTitle: msg("Use the free agent"),
    readyTag: msg("Ready"),
    readyDescription: msg("OpenCode is installed. Start chatting."),
    askTitle: msg("Ask your own agent"),
    askDescription: msg("Copy a setup prompt for Claude, ChatGPT or any agent you already use."),
    askCopied: msg("Copied. Paste it into your agent."),
    setupTitle: msg("Set up myself"),
    setupDescription: msg("Install or connect Claude Code, Codex, Antigravity and more."),
  },
  installing: {
    downloading: {
      title: msg("Installing OpenCode"),
      line: (percent: number) => msg`Downloading… ${{ percent }}%`,
    },
    starting: {
      title: msg("Starting OpenCode"),
      line: msg("Installed. Getting your agent ready."),
    },
    slow: {
      title: msg("Still starting OpenCode"),
      line: msg("This can take a minute or two the first time."),
    },
    retrying: {
      title: msg("Trying again"),
      line: msg("Getting OpenCode ready."),
    },
  },
  failed: {
    install: {
      title: msg("Couldn't install OpenCode"),
      line: msg("Something went wrong while installing. Check your free disk space and try again."),
    },
    download: {
      title: msg("Couldn't download OpenCode"),
      line: msg("Check your internet connection and try again."),
    },
    locked: {
      title: msg("OpenCode's files are in use"),
      line: msg("Another program is using them. Close it or restart the computer, then try again."),
    },
    blocked: {
      title: msg("OpenCode was blocked or removed"),
      line: msg("Your antivirus may have stopped it. Allow OpenCode there and try again."),
    },
    settings: {
      title: msg("OpenCode can't read its settings"),
      line: msg("There's a mistake in its opencode.json file. Fix the file and try again."),
    },
    data: {
      title: msg("OpenCode can't use its files"),
      line: msg(
        "The files it saved on this computer are damaged or can't be opened. Try again, or set up another way.",
      ),
    },
    stopped: {
      title: msg("OpenCode didn't start"),
      line: msg("It stopped while starting. Try again, or set up another way."),
    },
    timeout: {
      title: msg("OpenCode didn't respond"),
      line: msg("It took too long to start. Try again."),
    },
    models: {
      title: msg("Free models aren't available"),
      line: msg("OpenCode can't reach its free models right now."),
    },
  },
  tryAgain: msg("Try again"),
  setUpAnotherWay: msg("Set up another way"),
} as const;
