import type { ExecutionEnvironmentPlatformOs } from "@t3tools/contracts/environment";

/** The words that differ by system. On Windows only Codex's installer puts its command on the PATH. */
function systemWords(os: ExecutionEnvironmentPlatformOs | null) {
  if (os === "windows") {
    return {
      onMine: "my Windows PC",
      here: "this PC",
      where: "PowerShell (Start menu, type PowerShell)",
      installClaude: "irm https://claude.ai/install.ps1 | iex",
      installCodex: "irm https://chatgpt.com/codex/install.ps1 | iex",
      signInWhere: "a new PowerShell window",
      claude: '& "$HOME\\.local\\bin\\claude.exe"',
      codex: "codex",
      newWindow: "new PowerShell window",
    };
  }
  const mac = os === "darwin";
  return {
    onMine: mac ? "my Mac" : os === "linux" ? "my Linux computer" : "my computer",
    here: mac ? "this Mac" : "this computer",
    where: mac ? "the Terminal app (Applications, Utilities, Terminal)" : "a terminal window",
    installClaude: "curl -fsSL https://claude.ai/install.sh | bash",
    installCodex: "curl -fsSL https://chatgpt.com/codex/install.sh | sh",
    signInWhere: mac ? "Terminal" : "a terminal",
    claude: "~/.local/bin/claude",
    codex: "~/.local/bin/codex",
    newWindow: mac ? "new Terminal window" : "new terminal window",
  };
}

/**
 * What "Copy a setup prompt for your own agent" copies, for the system Up.computer runs on. The
 * reader is an agent the user already talks to somewhere else (Claude on the web, ChatGPT,
 * Cursor), so it stays in English and names the commands the Welcome page also runs.
 */
export function noAgentSetupPrompt(os: ExecutionEnvironmentPlatformOs | null): string {
  const words = systemWords(os);
  // oxlint-disable-next-line t3code/no-untranslated-copy -- a prompt for an agent stays in English
  return `I just installed Up.computer on ${words.onMine}, a desktop app for coding agents. It runs the agents installed on ${words.here} with my own subscription, and it found none. Please help me set one up.

First: can you run commands on ${words.here} yourself?
- Yes: do each step yourself and tell me what you did.
- No (for example Claude or ChatGPT on the web): give me one step at a time for ${words.where}, wait for what I see, then go on.

1. Plan. Ask me once which plan I have. Claude Pro or Max: Claude Code. ChatGPT Plus, Pro or Business: Codex. None: tell me the cheapest way to start.

2. Install:
   - Claude Code: ${words.installClaude}
   - Codex: ${words.installCodex}

3. Sign in. I do this myself in ${words.signInWhere}, because it opens the browser:
   - Claude Code: ${words.claude} auth login
   - Codex: ${words.codex} login, then choose "Sign in with ChatGPT"

4. Check: ${words.claude} auth status, or ${words.codex} login status. If the command is not found, open a ${words.newWindow} and try again.

5. Back to Up.computer: open Settings, then Providers, and press Refresh, or quit Up.computer and open it again. It finds the agent and a new chat uses it.

Keep answers short. If a command fails, ask me for the full output before you guess.`;
}
