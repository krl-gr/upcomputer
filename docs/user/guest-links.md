# Guest links

Share a single thread with a teammate in their browser—no account required. Guests see messages and agent activity stream live, and any message they send waits for your approval before running.

## Prerequisites and sharing

- Enable **Settings → Labs → Guest links** on the host machine (turning it off pauses all active guest links on that machine).
- Link the host to [UpComputer Connect](./remote-access.md) and keep it online while the guest uses the link.

1. Open the thread's menu (or command palette / mobile long-press) and choose **Share with guest**.
2. Send the copied link to one person (works in one browser and expires after 24 hours).
3. Guest messages appear at the end of the thread (**Request** in the sidebar). Choose **Send** to run as a normal turn (in the thread's current permission mode—review text and files first) or **Dismiss**.

Choose **Stop sharing** anytime to revoke immediately. Archiving the thread, generating a new link, or unlinking UpComputer Connect also ends the link.

## What guests can see and attach

- **Visible**: Thread messages, files, agent replies, images, reasoning, plans, questions, and command output. Anything the agent printed is visible—only share threads you're comfortable exposing.
- **Restricted**: No diffs, file browser, model switching, forking, reverting, or answering approvals/questions.
- **Attachments**: Up to 4 files (10 MB total) per message (PNG, JPEG, GIF, WebP images + other files), up to 20 MB total across pending unapproved messages. Dismissing or ending the link deletes pending files.

## Share an artifact

A guest link can also open one [artifact](./artifacts.md) instead of a thread. The guest uses it in their browser: they tick, choose and type, starting from what the page holds now. It has its own switch, **Settings → Labs → Guest links for artifacts**, and needs UpComputer Connect too.

1. Open the artifact's `•••` menu and choose **Share with guest**, then send the link to one person. As for a thread, it works in one browser for 24 hours.
2. What the guest does is kept apart from your page. When there is something to see, the artifact says so: choose **View** to look at the page as the guest has it.
3. Choose **Keep** to take it over. It becomes a new version, and the version before it still has your own page. Choose **Discard** to drop it.

The guest sees the latest version of that artifact and nothing else: no older versions, no chat, no other artifacts. They cannot start an agent, send a message or change a task. When a bot reads the artifact, it gets what the guest did separately, marked as written by an outside guest.

**Stop sharing** ends the link at once. So do archiving the artifact, a new link, turning the switch off, and unlinking UpComputer Connect. What the guest did stays until you keep or discard it.
