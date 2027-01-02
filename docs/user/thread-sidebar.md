# Working with threads

## Start a thread

On web or desktop, **New thread** (`mod+n`) next to **Threads** opens an empty chat without a project. Pick a project in its heading, or leave it [without one](#start-without-a-project). To pick the project first, Shift-click **New thread**. To start in the project you have open, press `mod+shift+n`. Mobile reuses the last project unless you turn off **Settings → General → Use last project**.

Threads in one checkout share files and a branch. Choose **New worktree** for isolation, or **New thread on** and the branch name in a thread's title menu to keep working on its branch. On web and desktop, Shift-click several models in a new Git thread to give each the same prompt in its own worktree.

Press `Cmd/Ctrl+Enter` to send and open another draft or, from an idle thread, advance to the next thread. Add Shift if that's already your send shortcut.

### Start without a project

Click **New thread**, pick **No project** or press `mod+alt+n` (web and desktop). **Turn into project** keeps the scratch folder in place. Use [Git actions](./source-control.md#show-git-actions) → **Initialize Git** for version control. Deleting the thread leaves its folder under `~/.upcomputer/scratch`. Scratch threads aren't available inside a Git-managed Up.computer data directory.

## Move or repair a thread

On an idle thread choose **Move to project…**, then a project on the same computer, or no project. The conversation, its side chats and [subagents](./subagents.md), and its link follow you. Files stay behind. A side chat or subagent that is still working, or a subagent with its own worktree, blocks the move. A bot's chat moves with the bot's project, which you change on the bot's page. [Moving between machines](./remote-access.md#continue-a-thread-on-another-machine) can transfer files too.

For a missing workspace, restore it and choose **Check again**, **Choose folder** for a worktree, or **Continue without project** for an empty folder. **Change project folder** affects every thread using that project folder.

## Find and organize work

- Search by title, branch, project or message with `Cmd/Ctrl+K` or mobile thread search. Quote an exact phrase. Missing results? On web or desktop check **Projects → All environments** beside Search.
- Use **Copy link** in the thread menu (**Copy thread** on mobile) or `mod+shift+c` for a link that pastes into any composer as a thread chip. With **Pull requests** turned on, `mod+shift+c` copies the linked PR's URL instead when there is one. Use **Copy other → Thread ID** for scripts.
- Pin a thread from its menu or its hover button to keep it in the **Pinned** section above **Threads**. Drag threads to reorder, pin or unpin them. On mobile use **Arrange threads**.
- **Settings → General → Working section** moves busy threads below the other active ones until they finish or need you. **Boring sidebar (group by project)** disables this and manual thread ordering.
- **Settings → Appearance → Thread list** switches between compact and detailed rows on web and desktop.
- Drag the sidebar's edge to change its width. Narrower than about 170 pixels, it becomes a column of icons. `mod+b` switches between the two, and a double-click on the edge resets the width.
- Enable **Settings → Labs → Thread groups** on each machine. From the thread menu choose **Add to group**, **Move to group** or **Remove from group** (on mobile, long-press the thread). Use the group menu to start a thread, edit or ungroup. Joining an entirely snoozed group can snooze the new member too.

## Snooze and archive

Use the thread menu. On web and desktop, `mod+z` undoes a change while the notice is visible.

- **Snooze** until a preset time, **Custom…** or **Indefinitely**. Work continues. Input requests, errors and messages can wake it early. Expand **Snoozed** in the sidebar and choose **Wake thread**. Edit presets in **Settings → Threads → Snooze options**. Snoozing works offline and syncs when you reconnect.
- **Archive** removes it from the sidebar and search and blocks messages, including scheduled prompts: their runs fail until you unarchive the thread. Restore in **Settings → Archive**. Check [worktree cleanup](./project-settings.md#storage-cleanup) before leaving uncommitted work.

## Link a pull request

Open PRs that match the thread's branch link by themselves, and agents link the PRs they create, so they can [watch checks and reviews](./source-control.md#linked-pull-requests-and-watching). To see the links and change them yourself on web and desktop, turn on **Settings → General → Pull requests**. Then right-click a PR link in a thread to link or unlink it.

## Resume after a usage limit

Choose **Resume** in an empty composer after reset. If the provider gives a reset time, choose **Resume at reset** or **Snooze until reset**. Set defaults in **Settings → Threads**. A thread set to resume continues early once its usage readings show the used-up limit clearing. Choose **Cancel auto-resume** to stop retries.

- **Delegated work** can wait up to five minutes for a known quota reset. For longer waits, the parent receives the limit and reset time. Archiving the parent prevents automatic retries of its local subagents. A **Resume at reset** choice on the child still applies. Cancel a task you’ve replaced so it stays stopped.
- **Workflow steps** follow the workflow’s retry policy. You can still choose **Resume at reset** on a specific step.

## Side chats

On web or desktop send `/side <question>` or `/btw <question>`, or select reply text and choose **Ask in side chat**. The side chat shares the parent's folder, permissions and starting context. Find it under **Side chats** in thread details or above the mobile composer. Choose **Add to chat** to bring back results. Deleting or archiving the parent also affects its side chats.

Side chats open beside the thread, and so do [subagents](./subagents.md) once you turn on **Settings → General → Subagents**. Cmd/Ctrl-click to open in the main view. Change the default in **Settings → Chat → Open side chats in**. For a separate desktop window enable **Settings → Labs → Thread pop-out windows** and choose **Pop out into window** from the thread menu.

## Thread details

On web and desktop, the thread details card stays closed until you open it with its button in the chat header. Choose its rows in **Settings → Appearance → Thread details**.

## Bots

A bot is one permanent chat with its own memory. Its chat is listed under **Bots** instead of **Threads**. To create one, click **+** next to **Bots**, or right-click an idle chat and choose **Turn into bot**. See [Bots](./bots.md).
