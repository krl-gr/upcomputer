# Welcome page

The Welcome page shows what Up.computer found on a computer, on one page: your
agents, and the projects and conversations you can import from your Claude Code, Codex, and Pi
history. Only one ready agent is needed to start chatting.

- Open it from **Settings → About → Welcome page → Open**, or select **Connect another agent**
  in the composer while your first agent sets up. Direct links, such as Settings, open normally
  before setup is done.
- To import more projects later, open **Settings → Projects → Import projects and their threads**. It scans the environment shown there and opens the full project list; pick another environment in Settings to import from it.

## First launch of the desktop app

The Up.computer desktop app skips the Welcome page on a new installation and opens
straight into a chat. While it sets up your first agent, the composer shows
**Setting up your agent…**. The app downloads OpenCode by itself, about 50 MB,
with no terminal and no account. New threads use OpenCode's automatic model, a free
OpenCode Zen model, which moves to another free model by itself if that one stops
being free. A model you choose in **Settings → General** stays chosen.
If OpenCode 1.14.19 or newer is already installed, the app uses it and
downloads nothing. If an agent you already use, such as Claude or Codex, is
installed and signed in, the app keeps it for new threads and downloads nothing.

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

Up.computer lists detected agents first (ready ones on top), followed by **Add more agents** for all other supported providers:

- **Turn on**: Enables a disabled provider and checks its install and sign-in status.
- **Claude Code**: **Install** or **Sign in** opens a setup terminal using the vendor's installer (so **Update now** keeps working in Settings).
- **Codex**: **Set up** offers ChatGPT sign-in or your existing Codex CLI.
- **Outdated or other agents**: **Update** or selecting the agent opens its page in **Settings → Providers**. **Browse** opens the ACP Registry.
- **Desktop CLI**: Click **Add to PATH** if the `up` command isn't yet on your shell `PATH`.

Click **Start** once at least one agent is ready, or **Start without an agent** to enter the app immediately (checked projects still import).

## Projects and conversation import

Up.computer scans directories used by Claude Code, Codex, and Pi (turn on Pi under **Add more agents** to include Pi sessions).

- Git repositories active in the last 30 days with at least three conversations are pre-selected (excluding already-added projects, Codex scratch directories, and `Downloads`). Use **Review all** to customize the selection.
- Conversations active in the last 30 days are imported so you can continue them in Up.computer.

### Import limits

Conversation import is best-effort:

- Keeps the first user prompt and the most recent visible user/assistant messages (up to 200 messages total), omitting tool activity and attachments.
- Skips malformed/empty sessions, files over 4 GiB, sessions over 32 MiB of kept text/metadata, or sessions with over 100,000 records.
- Each import pass reads up to 100 conversations and 4 GiB per project. Reopen the Welcome page and select the project in **Review all** to continue importing a larger batch; already-imported conversations are skipped.
