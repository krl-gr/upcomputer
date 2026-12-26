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
} as const;
