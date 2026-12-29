# Welcome page

The Welcome page shows what Up.computer found on a computer, on one page: your
agents, and the projects and conversations you can import from your Claude Code, Codex, and Pi
history. Only one ready agent is needed to start chatting.

- Open it from **Settings → About → Welcome page → Open**, or select **Connect another agent**
  in the composer while your first agent sets up. Direct links, such as Settings, open normally
  before setup is done.
- To import more projects later, open **Settings → Projects → Import projects and their threads**. It scans the environment shown there and opens the full project list; pick another environment in Settings to import from it.

## First launch of the desktop app

The Up.computer desktop app skips the Welcome page on a new installation. On a computer with no
agent installed it opens on **Let's get you an agent**, with three choices:

- **Install a free agent** opens a new chat and sets up OpenCode there.
- **Ask your own agent** copies a setup prompt for Claude, ChatGPT or any agent you already use.
- **Set up myself** opens the Welcome page.

If an agent such as Claude or Codex is installed but not signed in, the app opens on a new chat
and sets up OpenCode by itself.

While it sets up OpenCode, the composer shows
**Setting up your agent…**. The app downloads OpenCode, about 50 MB,
with no terminal and no account. New threads use OpenCode's automatic model, a free
OpenCode Zen model, which moves to another free model by itself if that one stops
being free. A model you choose in **Settings → Threads** stays chosen.
If OpenCode 1.14.19 or newer is already installed, the app uses it and
downloads nothing. If an agent you already use, such as Claude or Codex, is
installed and signed in, the app opens on a new chat, keeps that agent for new threads and
downloads nothing.

If the download or OpenCode's first start fails, for example without a network
connection, the app tries once more by itself. If that fails too, the composer says
why. Select **Retry**, or **Connect another agent** to set up Codex, Claude or
another agent on the Welcome page instead.

## Hosted app

The hosted app at app.up.computer does not open the page. With no computer connected,
it asks you to sign in to UpComputer Connect, then to install Up.computer and run
`up connect` on your computer. From home, it adds compatible computers linked to your account and
opens the app. To add more computers later, use **Settings → Environments**.

If Up.computer cannot confirm the workspace during startup, it shows
**Still connecting** instead of opening the app. Select **Reload** to try again.

If Up.computer cannot read your saved settings, it shows **Could not read settings**.
Select **Retry** after storage becomes available. Setup does not replace
unreadable settings with defaults.

## Agents

Claude Code, Codex, and Antigravity are always listed first. Other agents on the computer follow, then **Add more agents** for everything else.

**Set up** opens one agent and walks you through numbered steps. Only one agent is open at a time.

1. **Install**: Installs the official CLI with the vendor's own installer. **Show command** shows what runs. Skipped when the CLI is already installed.
2. **Sign in**: Press **Open** to open the vendor's sign-in page in a new tab. Nothing opens until you press it.
3. **Paste the code**: When the page shows a code, paste it and press **Finish**. On the same computer the page finishes the sign-in by itself, so there is no third step.

Codex on another device shows a code instead: copy it, then enter it on the page that **Open** shows. **Other ways to sign in** lists other methods, such as an API key, and a terminal. **Cancel** stops the agent's install or sign-in.

- **Set up all**: Installs every agent that is not ready at the same time, then opens them one by one. When one is ready, the next one opens.
- **Older servers**: When the computer cannot install or sign in for you, the step opens a terminal with the command typed in.
- **Outdated or other agents**: **Update** or selecting the agent opens its page in **Settings → Providers**. **Browse** opens the ACP Registry.
- **Desktop CLI**: Click **Add to PATH** if the `up` command isn't yet on your shell `PATH`.
- **From a chat**: When an agent is not installed or not signed in, its banner offers **Set up**, which opens this page with that agent's setup started.

Projects and the phone open once one agent is ready. Click **Start** then, or **Start without an agent** to enter the app immediately.

## Projects and conversation import

Up.computer scans directories used by Claude Code, Codex, and Pi (turn on Pi under **Add more agents** to include Pi sessions).

- Git repositories active in the last 30 days with at least three conversations are pre-selected (excluding already-added projects). Use **Review all** to customize the selection.
- Your home directory, the system temporary directory, and `Downloads` are never offered on their own. Add one as a project first, for example `up project add ~`, and it appears in **Review all** with its conversations.
- Codex chats kept in its scratch folder count toward their Codex project.
- Conversations active in the last 30 days are imported so you can continue them in Up.computer.

### Import limits

Conversation import is best-effort:

- Keeps the first user prompt and the most recent visible user/assistant messages (up to 200 messages total), omitting tool activity and attachments.
- Skips malformed/empty sessions, files over 4 GiB, sessions over 32 MiB of kept text/metadata, or sessions with over 100,000 records.
- Each import pass reads up to 100 conversations and 4 GiB per project. Reopen the Welcome page and select the project in **Review all** to continue importing a larger batch; already-imported conversations are skipped.
