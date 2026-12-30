# Bots

A bot is a personal assistant: one permanent chat with its own memory. You talk to it like any
chat, it remembers what matters, and it can do bigger jobs in the background while you keep
talking.

Bots work best with a clear role. Name them after the job, such as "Inbox manager", "Release
helper" or "Research assistant", and say in the instructions what the job covers.

## Create a bot

- From scratch: click **+** next to **Bots** in the sidebar. Set it up on the **New bot** page and
  click **Create bot**. Its chat opens.
- From ready bots: while you have no bots, the **Bots** section offers ready ones, such as Developer
  or Personal assistant. Tick the ones you want and add them together. They use your default model.
  The first one's chat opens and it asks what it needs to know; each of the others does so when you
  first open its chat. You can change everything about them later.
- From an existing chat: right-click the chat in the sidebar, or click its title in the chat
  header, and choose **Turn into bot**. The chat keeps its history, model and permissions. A chat
  that is still running, archived, or a worker's run can't become a bot.
- On your phone: tap **+** next to **Bots** in the **Chats** tab.
- By asking: tell a bot or any chat to create a bot, such as "make me a release helper bot".
  The agent creates it with the same settings, and can also change bots when you ask.

## One permanent chat

Each bot has exactly one conversation. Click the bot's row under **Bots** to open it. The chat is
listed there instead of under **Threads**, and search still finds it. Restarting the app or
changing the bot's model keeps the same conversation and its history. There is no "new chat" for a
bot: keep talking in the same one.

The agent's working memory of the conversation stays bounded, but the full history is kept. The
bot can search its older messages when it needs them.

To ask a bot from any other chat, including another bot's chat, pick it from the `@` menu
anywhere in the message, or start the message with `@` and its name, such as
`@Release helper prepare version 2.1` or `@Nova, now check the build`. An `@Name` later in the
text is ordinary text, so "see the comment from @Nova" stays in the open chat. Before you send, the
composer shows which bot the message goes to. A message goes to one bot: address two and it is not
sent. The bot reads the latest messages of that chat and replies right there, while its
own chat keeps the conversation too. Your message and the reply do not start a turn in the chat
you wrote in; its agent sees the reply the next time you write to it. A busy bot answers once its
current turn ends. When the bot needs an approval or an answer first, the chat shows a link to
the bot's chat, where you give it.

A bot's chat uses a compact one-line composer. To get the full composer with its model controls,
turn on **Settings → Chat → Full composer in bot chats**.

## Order your bots

Drag a bot to a new place under **Bots**. On your phone, hold the bot, then move it; with a screen
reader on, use the row's **Move up** and **Move down** actions. You can also ask a bot or any chat
to put a bot first.

The computer keeps the order, so every app connected to it shows the same one. A new bot goes to
the end.

With several computers, each keeps the order of its own bots. How bots of different computers mix
in the desktop or web sidebar is saved in that app only, and your phone lists the bots computer by
computer. A computer with an older version of Up.computer keeps no order: update it to share the
order and to move its bots on your phone.

## Change a bot

Hover the bot's row and click its settings button to open its page. There you change:

- **Name** and **Appearance**: shape, color and accessories.
- **Instructions**: what the bot does and how.
- **Model**: the agent and model it uses.
- **Permissions**: for the bot's chat and its background tasks.
- **Project**: where the bot works. Its chat moves with it, and its memory stays the same.

Changes save automatically and apply from the bot's next turn. Its access to files follows the
permissions you choose here. You can change the model while the bot works. If the new
model is from another agent, its chat finishes that work, queued messages included, and then
switches. If you pick another model in the chat meanwhile, the chat keeps that one. Changing to
another account of the same agent can fail while a background command or agent runs, because the
change would end it: wait for it to finish or press Stop, then choose **Retry**.

You can change the project only while the bot is idle. A bot works in one project; to tell it
about others, write it in its instructions. If its chat's folder goes missing and you choose
**Continue without project**, the bot moves to **No project** with its chat.

## Memory

Memory is a list of facts that belongs to the bot. It stays the same when you change the bot's
model or project.

- **The bot saves facts by itself** during its turns, when it learns something useful that will
  last. Each saved fact shows as a **Saved** card in the chat.
- **You can tell it what to remember**: start a message with **Remember:** followed by the fact.
  The colon is required. Only your own messages save this way, not messages agents post into the
  chat.

To see and edit memory, open the bot's page and scroll to **Memory**. Click a fact to edit it
(Enter saves, Escape cancels), or delete it. The bot can forget facts it saved itself, but it can't
change or forget a fact you saved or edited.

A bot keeps up to 200 facts. Each new conversation with the model gets as many as fit in about
12,000 characters, your facts first, then the newest. The page dims the facts that don't fit; the
bot can still look them up.

### Agents with their own memory

Some agents keep a memory of their own, such as one you connect as a Local ACP command. Then
Up.computer's memory would be a second one that drifts apart from it. In the bot's **Memory**
section, set **Who keeps memory** to **Managed by the agent**. From the bot's next message,
Up.computer stops saving and sending facts, a **Remember:** message reaches the agent as normal
text, and the agent gets no memory tools. Facts saved before stay on the page, where you can still
delete them, and the bot gets them again if you switch back to **Up.computer memory**.

## Background work

Ask the bot for something bigger and it works on it in the background, so its chat stays free:

- It can give the job to itself as a background task, which runs as a separate run.
- It can hand the job to one of your [workers](./workers.md). If none fits, it creates one without
  asking, with **Full access** unless you ask for another mode.

The work shows in **Tasks** like any other task. Progress and results come back to the bot's chat,
and the bot replies when the work finishes. See
[Wake chat when tasks complete](./getting-started.md#a-worker-picks-it-up) to change that.

Background tasks can read untrusted pages and files, so they can't save memory. What a task found
comes back in its result, and the bot decides in its own chat what to remember.

## Work on your other computers

When this computer is [linked to others](./remote-access.md#link-another-environment), each bot knows what runs on all of
them: active chats, which ones wait for you, agents' open tasks and how loaded each computer is.
Ask it things like "what is going on on my desktop?" or "does anything wait for me?".

A bot hears about the other computers when you write to it, not in between. A computer that is off
or asleep shows its last known state, and one whose link expired is named as such until you link it
again. A link with any access is enough, as each lets agents here read. Links go one way: for the
other computer's bots to see this one, link it from there too. A computer needs the same or a newer
version of Up.computer to report its work.

## Use a bot on every computer

Turn on **Share with linked computers** on the bot's page, under **Other computers**, or ask the bot
to do it. Each computer linked with **Full access** then keeps a copy, so you can go on with the
bot when the computer it was made on is off. Copies share the name, look, instructions, memory and
whether the bot is archived. The latest change wins.

Each copy has a chat of its own and knows the latest messages of the others. The bot shows once
under **Bots**, on the computer where you talked to it last among those you can reach. Every chat
is on the bot's page. Tasks, automations and unfinished work stay on their computer, so nothing
runs twice.

The project, model and permissions belong to each computer. A copy starts in the project with the
same repository, or in **No project**, and with the same provider when there is one. When the link
goes only from your computer to the other, a copy that comes back over it asks before every step
until you change its permissions.

Computers catch up when you open the app, write to the bot or change it. The bot's page says which
one is off, whose link expired, or which needs an update.

Share a bot only with computers you trust: whoever controls one can change the bot's instructions
and memory on all of them. Turning the switch off leaves the copies as separate bots; to join
them again, turn it on for each one. Removing a shared bot removes it, with its memory, from every computer.

## Bot status

A bot's row shows the same statuses as a thread row, and also counts its background work:
**Waiting** while its task runs, **Awaiting Input** when the task is blocked, and **Failed** when it
fails, until you open the bot's chat. It shows **Pending Approval** or **Awaiting Input** while any
task started from its chat waits for you. Hover the bot's name to see why.

## Archive a bot

Archive a bot from its right-click menu or the bottom of its page. It leaves **Bots** and `@` and
starts no new work, so its open tasks wait until you **Unarchive** it in **Settings → Archive**. You
can still write in its chat, and it answers.

## Remove a bot

Click **Remove bot** at the bottom of the bot's page. This deletes its memory. Its chat goes back
to **Threads** as an ordinary chat.
