# Working with threads

Use a separate thread for each task. Choose **New worktree** when a task needs its own Git branch and working directory; threads sharing a checkout share its branch, so Up.computer blocks branch switches while one is running.

## Filter the thread list

On web and desktop, open **Projects** beside Search. If you have multiple environments, expand **All environments** and uncheck the ones you want to hide. This also hides their drafts and search results. Check **All environments** to show everything again.

The app remembers your choices on this device. New environments appear by default. If you hide the last environment that contains your selected project, the filter switches to **All projects**. If you uncheck every environment, the app remembers the project and restores it when you select an environment that contains it.

## Start a thread

- **Web and desktop**: **New thread** (`mod+n`) next to **Threads** opens an empty chat without a project. Pick a project in the chat's heading, or leave it as [a chat without a project](#start-without-a-project). To pick the project first, `Shift`-click **New thread**, or run **New thread in...** from the command palette. To start in the project you have open, press `mod+shift+n`. To keep working on an existing worktree's branch, choose **New thread on** and the branch name from a thread's title menu.
- **Mobile**: **New thread** uses the current, filtered, or last-opened project. Disable **Settings → General → Use last project** to pick every time.
- **Defaults**: New threads inherit your last model and mode unless the project sets its own model default.

### Start without a project

Threads don't require a project. Click **New thread**, pick **No project**, or press `mod+alt+n` (web and desktop) to start a scratch thread in `~/.upcomputer/scratch/<date>-<slug>-<id>`.

- Deleting a scratch thread leaves its folder on disk.
- Git branch, worktree, and diff controls are hidden (and scratch threads are unavailable if your Up.computer data directory itself is inside a Git repo).
- Choose **Turn into project** from the thread menu to make the folder a project in place. To start a repository, choose **Initialize Git** in [Git actions](./source-control.md#show-git-actions).

### Start in the background and multi-model runs

- **Background start** (web/desktop): Press `Cmd+Enter` (macOS) or `Ctrl+Enter` (Windows/Linux) in a new thread to submit it and immediately open another draft with the same workspace mode and base branch.
- **Send and go to next** (web/desktop): Press the same shortcut in an existing idle thread to send and open the next thread in the list. After the last thread, it opens a new thread. If your send shortcut already requires `Cmd/Ctrl+Enter`, add `Shift`.
- **Same prompt, multiple models** (web/desktop, Git projects): `Shift`-click models in a new thread's model picker to select several. Sending starts a separate thread and worktree for each model.

### Move a thread to another project

On web and desktop, right-click a thread in the sidebar or open its thread menu and choose
**Move to project...**, or run **Move thread to project...** from the command palette, then pick
a project on the same computer, or no project. The conversation, title and pin move with
the thread, and a note in the thread says where it came from.

Only an idle thread can move. A thread in its own worktree works in the new project's folder
afterwards; the command palette does not offer to move it. A bot's chat moves with the bot's
project, which you change on the bot's page. Moving clears what belonged to the old project: the branch, linked projects
and pull requests, and the agent's session there. Your next message starts a new session in the
new folder that picks up the conversation. Diffs of earlier turns still come from the old
project's folder.

If a turn fails because its workspace folder is missing, Up.computer pauses sending and shows
recovery options at the end of the conversation. If you restore the folder yourself, use
**Check again** to send again.

- **Change project folder** opens the folder picker on the thread's computer. Threads that use
  the project folder pick up the new path. For a thread in a missing worktree, **Choose folder**
  changes only that thread's workspace.
- **Continue without project** moves only this thread to an empty folder that Up.computer
  manages. Use **Move to project...** to attach it to a project again.

## Sidebar layout and organization

- **Resize or narrow** (web/desktop): Drag the sidebar's edge to change its width. Narrower than about 170 pixels, it becomes a column of icons: hover one for its name, and a dot on an icon stands for a status or a task count. Sections you collapsed stay hidden in the column. Press `mod+b` to switch between the full sidebar and the column; the full sidebar comes back at the width it had. Double-click the edge to reset the width. On a phone the sidebar opens as a sheet.
- **Drop files onto a thread** (web/desktop): Drag files from your computer onto any thread row to open it and attach them to its composer.
- **Pin and reorder**: Pin a thread from its menu (on web and desktop, also from the pin button that appears when you hover or focus its card) to keep it in the **Pinned** section above **Threads**. The section appears once a thread is pinned; click its header to collapse or expand it. On web and desktop, drag threads between **Pinned** and **Threads** (or drag out of **Snoozed** to wake); a collapsed section takes no drops, and with no pins you can drag a thread above the **Threads** header to pin it. On mobile, use **Arrange threads** or **Move up / Move down** in the thread menu. Custom order syncs across devices (requires an up-to-date server).
- **Undo** (web/desktop): Unpinning, snoozing, archiving, or discarding a draft shows a 5-second **Undo** toast (`mod+z`).
- **Titles**: Choose **Regenerate title** from a thread's menu, or customize title style in **Settings → Threads → Text generation → Thread title instructions** (global or per-project).

### Working section (beta)

Enabled by default (**Settings → General → Working section**, per device). Unpinned threads that are running, or waiting on subagents, watched PRs, or monitors, collapse into a **Working** section below the other active threads. They return to the top when they finish, fail, or need input. Threads in a group (beta) stay with their group.

On web and desktop, drag an active thread to change its position. When a thread returns from **Working**, it goes to the top. The other threads keep their order.

### Thread groups (beta)

Enable **Settings → Labs → Thread groups** for each machine. The setting belongs to the machine, so web, desktop, and mobile all follow it. A group keeps threads with a shared goal together in the sidebar. Its threads can be in different projects and on different machines.

Typing a listed group's name joins that group.

- **Add threads** (web/desktop): Open a thread's sidebar menu and choose **Add to group…**. When the menu has more organize actions, it is under **Organize**. In the dialog, pick a group, or type a name and click **Create group**. **Remove from group** takes a thread out.
- **Add threads** (mobile): Long press a thread. On an Android tablet or unfolded foldable, or an iPad with an older iPadOS, then open **More** (iOS) or **More → Organize** (Android). **Add to group** lists the groups to join and **New group…**, which asks for a name. When there is no group to join, **Add to group…** asks for a name right away. For a thread already in a group, **Move to group** and **Remove from group** show; on an iPad with an older iPadOS, both are under **More → Group**.
- **Add several threads** (web/desktop): Select the threads and right-click one of them. Choose **Add to group**, then pick a group or **New group…**. When there is no group to join, **Add to group…** opens the same dialog. In both menus, **Add** becomes **Move** when the thread, or any selected thread, is already in a group.
- **Start a thread in a group** (web/desktop): Choose **New thread in group** in the group's **⋯** menu. It opens a draft that joins the group when you send it. When the group's threads are in more than one project or on more than one machine, pick where the thread starts. The draft is separate from the project's normal new-thread draft.
- **Drag** (web/desktop): In **Pinned** and among your active threads, drop a thread on a group's heading or between its threads to add it. Drag a thread out of the group to remove it. Drag the heading to move the whole group. Groups list above ungrouped active threads.
- **Threads an agent starts**: When a thread starts another thread, the new thread joins its group. If the first thread has no group, both join a new group named after it. This also applies to a thread started on a linked machine when both machines have the setting on. A fork joins the group of the thread you forked, and a thread with no group joins a new group with its first fork. Subagents, side chats, delegated tasks, and workflow steps do not join groups, and a thread one of them starts gets no new group. A thread you take out of a group stays out. If you take the first thread out, the next thread it starts joins a new group with it.
- **Ask an agent**: Agents can read each thread's group and add or remove threads, on this machine and on linked machines. Ask one to organize your threads, or schedule a task that keeps them organized. Agents can also choose an icon for a group.
- **What each row shows**: On web and desktop, grouped rows follow your sidebar row settings and show the provider icon without the model name. On mobile, grouped rows look like your other rows; on an Android tablet or unfolded foldable, or an iPad with an older iPadOS, they show only the details that differ between the group's threads.
- **Collapse a group**: Click or tap its heading. Groups in **Snoozed** start collapsed. On web and desktop, a collapsed group shows its most urgent thread status in place of the count. Mobile shows a status dot. Working and waiting threads take priority over unread results. The thread you have open stays visible. Each device remembers which groups you opened or closed.
- **Act on the group**: Right-click the group's heading or open its **⋯** menu (web/desktop), or long press the heading or tap its **⋯** (mobile). It ungroups the group's threads, or opens **Edit group** to change its name and icon. Pin, snooze, and wake act on the threads under that heading. **Unpin group** in **Pinned** unpins every pinned thread in the group, also threads in other projects and snoozed threads. Snoozed threads stay snoozed. A group with threads in more than one section has a heading in each. Each thread still has its own menu and hover controls.
- **Order**: A group stays in place while its threads run, ask for input, or finish, also with the **Working** section on. The first thread in the group lists first, and new threads join below the others. Snoozed threads stay in their section.
- **Snoozed groups**: A thread you add to a group whose open threads on that machine are all snoozed is snoozed with them, until the latest wake time set when it joins. Archived threads do not count, and a thread that waits on you stays awake.

While the setting is off for a machine, its threads list as normal threads on every device, and its agents cannot see or change groups. The threads keep their groups, which show again when you turn the setting on. A group with threads on several machines shows only the threads from machines that have it on.

Mobile cannot start a thread in a group, drag threads, or add several selected threads to a group; use web or desktop for those. Threads on a machine with an older server cannot join a group until you update it. Rename and ungroup do not reach archived threads.

### Group threads by project (beta)

Enable **Settings → Labs → Boring sidebar (group by project)** on web, desktop, or mobile (per device) to group active threads into collapsible project folders. Pinned threads stay above; Snoozed stays below. In this mode, the Working section and active thread reordering are disabled (dragging a thread onto the composer on web/desktop still works). On web and desktop, drop a thread on another project's folder to open **Move to project…** with that project chosen.

On web and desktop, set **Settings → General → Project order** to **Manual**, then drag a project heading onto another heading to move the folder and its threads. Pinned projects stay above unpinned projects.

## Snooze and archive

| Action      | When to use       | Effect                                                                                                                                           |
| ----------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Snooze**  | Defer until later | Hides until wake time (thread keeps working in the background). Wakes early on approvals, questions, errors, or new messages.                    |
| **Archive** | Out of the way    | Leaves sidebar and search; lives in **Settings → Archive**. Refuses new messages (including from agents and scheduled prompts) until unarchived. |

Don't archive a thread that a scheduled prompt sends to: its runs fail until you unarchive the thread.

Snoozing works offline: it shows **Pending** or **Waiting to sync** and syncs when you reconnect. If the thread changed on another device in the meantime, that change wins.

### Snooze options

Customize presets in **Settings → Threads → Snooze options** (durations like `3 hours` or times like `9:00 PM tomorrow`), or pick **Snooze → Custom…** for an exact date/time or duration. **Snooze → Indefinitely** keeps a thread snoozed until you wake it (it still wakes early on approvals, questions, errors, or new messages). Choose **Wake thread** to bring a thread back early.

## Link a pull request

The server automatically links open PRs that match a thread's branch, and agents link the PRs they create, so they can [watch checks and reviews](./source-control.md#linked-pull-requests-and-watching). To see the links and change them yourself on web and desktop, first turn on **Settings → General → Pull requests**. Then right-click any PR link in a thread and choose **Link to thread** or **Unlink from thread**.

## Find and reference work

- **Command palette** (`Cmd/Ctrl+K`): Searches threads across connected environments by title, branch, project, and message contents (use `"exact phrase"` for exact matches). On mobile, use the thread list search (or `Cmd+K` on iPad with a keyboard).
- **Copy a thread link**: Choose **Copy link** in the thread menu (**Copy thread** on mobile), or press `mod+shift+c`. The link pastes into any composer as a thread chip. With **Pull requests** turned on, `mod+shift+c` copies the linked PR's URL instead when there is one. Use **Copy other → Thread ID** for scripts and the `up` CLI.

## Usage limits, subagents, and thread details

- **Usage limits**: When a provider hits a rate/usage limit (**Limited**), press **Resume** in an empty composer after reset (or send a message). If the provider reports a reset time, choose **Resume at reset** or **Snooze until reset**, or turn on a default in **Settings → Threads** (**Resume after usage limits** / **Snooze until limits reset**). If the provider refuses a scheduled resume without giving a new reset time, Up.computer retries after 2, 5, and 15 minutes. Choose **Cancel auto-resume** or stop the thread to cancel the next retry.
- **Subagents**: To follow delegated work, first [turn on the subagent views](./subagents.md#follow-and-manage-subagents), which are off by default. Then follow it in the conversation or tap the agent count beside the collapsed work duration on mobile. On web and desktop, you can also use **Lineage** or the right panel's **Subagents** tab. With proactive panels enabled, the tab opens automatically when a new subagent starts. After you dismiss it, it stays closed until another subagent starts or you reopen it. Stopping a parent thread also stops its delegated subagents. Subagents started internally by the provider are read-only. Message the parent thread instead.
- **Running dev servers** (web/desktop): The thread details card lists local servers started by the thread's terminals or Claude agent with their ports. Click one to open it in the browser panel, or **Stop** to end it (macOS/Linux only).
- **Designs** (web/desktop): Paper, MagicPath, and Mainframe links from the conversation appear under **Designs** in thread details. Click a row to open it, in the Paper or Mainframe app when the link supports it; `Alt`-click opens it in the browser. Double-click or press `F2` to rename a row. To add a link, choose **Add design link…** from the section menu or the card's right-click menu. On desktop, a plain click on a Paper or Mainframe link in chat opens the app. Right-click a design link in chat to **Save design** or **Remove design**. Designs you save or remove stay on this device.
- **Thread details**: On web and desktop, the card stays closed until you open it with the thread details button in the chat header. Right-click the card or open **Settings → Appearance → Thread details** to show or hide rows. [Git actions](./source-control.md#show-git-actions) is hidden by default on web and desktop.

## Open a thread beside the one you are in

On web and desktop, side chats, subagents (with **Settings → General → Subagents** turned on), and [threads on linked machines](./remote-access.md#read-a-linked-machines-threads) open as a tab in the right panel by default so your main thread stays visible.

- Hold `Cmd`/`Ctrl` while clicking (or middle-click) to open in the main view instead.
- Change the default in **Settings → Chat → Open side chats in** (**Open subagents and side chats in** once you turn on Subagents).
- From a right-panel tab, choose **Open in main view** to promote it.
- On mobile, they open in the inspector where available, or full screen otherwise.

## Pop a thread out into its own window (beta)

In the desktop app, enable **Settings → Labs → Thread pop-out windows**. Then choose **Pop out into window** from the thread's title menu, its right-click menu in the sidebar, or the command palette. You can also bind a key to `thread.popout`. The thread opens in its own window, so you can keep it on another screen while you work in the main window.

- A pop-out shows one thread with its thread details, terminal, and right panel. Files, diffs, pull requests, and commands you open or run there stay in that window. It has no thread list.
- To bring a thread back, choose **Return to main window** from the pop-out's title menu, or **Bring back here** in the main window. Closing the pop-out also returns the thread, and leaves the main window where it is. A running turn and open terminals continue.
- When you follow a link to another thread from a pop-out, its own window comes forward if it has one. Otherwise, the thread opens in the main window. A quote takes you to the quoted text in the window that shows it.
- New threads, Settings, and the command palette open in the main window. The pop-out stays open.
- A browser tab that the desktop app hosts stays in the main window. Its tab in the pop-out offers **Return to main window to view browser**. Side chats and other threads opened as right-panel tabs show again when the thread returns.
- Pop-outs close with the main window.

## Side chats

Ask a quick side question about a thread without polluting its history. A side chat starts with the parent thread's context, folder, model, and permissions while the parent keeps working.

- **Start** (web/desktop): Send `/side <question>` or `/btw <question>`, or choose **Side chat** from the right panel's **+** menu.
- **Ask about a passage** (web/desktop): Select text in an assistant message and click **Ask in side chat**. A new side chat opens with the selection quoted in its composer. Nothing is sent until you send it, and the parent thread's draft stays as it is. The action shows once the thread's worktree is set up, and needs a server that supports side chats.
- Side chats stay in their original project. To continue in another project, choose **Fork from this response** under a reply, then move the new thread. On web and desktop, **Context from** links back to the thread that supplied the side chat's context.
- **Find later**: Listed under **Side chats** in thread details (web/desktop) or above the composer (mobile); hidden from the main sidebar.
- **Bring results back**: Click **Add to chat** in the side chat, or `@`-mention its title in the parent composer (not readable by external OpenCode servers).
- **Lifecycle**: Closing an unused side chat deletes it. Deleting or archiving the parent thread deletes or archives its side chats.

## Bots

A bot is one permanent chat with its own memory. Its chat is listed under **Bots** instead of
**Threads**. To create one, click **+** next to **Bots**, or right-click an idle chat and choose
**Turn into bot**. See [Bots](./bots.md).
