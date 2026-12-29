# Tasks and the planner

A task is a piece of work with a title, a description, a status and tags. Workers do tasks for
you in the background. You can also keep your own tasks and plan your days in the planner.

There are two views:

- **Planner** is yours: your own tasks and routines, and your days. It opens in the panel on the
  right of a chat. To also have it in the sidebar, turn on **Settings > Appearance > Planner in the
  sidebar**.
- **Tasks** in the sidebar is a table of the tasks for workers, and their automations.

The panel on the right of a chat opens the same views next to your work: **Planner** (`K`),
**Tasks** (`W`), **My tasks** (`Y`), **Automations** (`U`) and **My routines** (`R`). Tasks keeps
its own filters, and opens each task you click in a panel tab of its own; **Open all** on a status
group opens every task of the group in tabs behind the list. Turn any of these five entries off in
**Settings > Appearance > Planner and Tasks in the panel menu**.

### On your phone

The [phone apps](./install.md#mobile-app) have a **Tasks** tab with the tasks for workers and their
automations, for one computer at a time. The planner opens from inside a chat: tap the panel button
at the top and choose **Planner**.

## Create a task

The easiest way is to ask in any chat: "Create a task to update the changelog", or "Make three
tasks for these bugs". The agent writes a self-contained description, picks the project and adds
the tags of the worker that should do it. See [Getting started](./getting-started.md#turn-a-chat-into-a-task).

To create one by hand:

- In **Tasks**, click **+** and fill in the title, project, status and tags.
- In the **Planner**, click **+** above the list, or right-click a task and choose **Create task
  above** or **Create task below**.

## Statuses

A status is plain text. Up.computer does not force a fixed set, and the status menu in a task's
details offers the statuses your tasks already use. By default, agents use these (an install set
up before these statuses keeps its earlier ones, such as **Backlog** and **Needs Review**, and its
instructions, until you apply the update: see [Instruction updates](#instruction-updates)):

| Status      | Meaning                                                              |
| ----------- | -------------------------------------------------------------------- |
| Idea        | Not approved yet. No worker starts on it.                            |
| Queued      | Approved, waiting its turn in a worker's queue.                      |
| To Do       | Ready. A worker that starts on To Do picks it up.                    |
| In Progress | A worker is on it.                                                   |
| In Review   | A reviewer worker is checking it.                                    |
| Needs You   | The worker stopped for your decision. Its question is in the output. |
| Blocked     | The worker can't continue. The chat that created the task is told.   |
| Failed      | The worker's run crashed. Up.computer sets this status itself.       |
| To Verify   | The workers are done. Check the output and the work.                 |
| Done        | Finished.                                                            |
| Cancelled   | Dropped.                                                             |

What a status means for workers depends on their triggers. A worker starts on a task when the task
has one of the worker's start statuses and all its required tags. See
[When a worker starts](./workers.md#when-a-worker-starts).

**Blocked** is special: a worker that sets it ends its run as blocked, and the chat that created
the task always wakes up to tell you, even when **Wake chat when tasks complete** is off. A worker
that ends with its task in **Needs You** wakes that chat the same way, without waiting for the chat's
other tasks.

**Failed** is set by Up.computer when a worker's run fails or is interrupted while it holds the
task (not on an install that keeps the earlier statuses). Message the run to continue it, and the task goes back to **In Progress**, or set another
status to retry.

## Tags and projects

Tags group tasks and decide which worker picks them up. A worker's required tags work like an
address: a task with the tag `docs` goes to the worker that requires `docs`. Use the tag filter in
**Tasks** to see one worker's queue. It shows the tasks that have at least one of the selected
tags. **No tags** stands for the tasks without any.

Each task can belong to a project. A worker set to one project only starts on that project's
tasks. Your own tasks without a project go to an **Inbox** project that Up.computer creates for
you the first time it needs it.

## Your tasks and workers' tasks

Every task is either for you or for workers. The **For** field in a task's details shows which:
**Me** or **Workers**.

- Tasks for **Me** show in the planner. Their status is either To Do or Done. A worker does not
  start on them, unless the task carries every tag a worker requires.
- Tasks for **Workers** show in **Tasks**, and workers start on them by their triggers.

To hand one of your tasks to workers, open it in the planner, open **More actions** and choose
**Hand to a worker…**. Pick a worker, or **No particular worker**. Picking a worker adds its tags
and sets the status it starts on, so it starts right away. To get a task back, choose **Take back
from workers**. Its status returns to To Do. Runs that already started keep running.

## Start a task later

A task can wait until a date and time before workers start on it. There is no field for this in
the task's details: ask the agent when you create the task, for example "start this tomorrow at
9:00". The details then show **Not before**, and no worker starts until then.

## Archive a task

**Archive** hides a task without deleting it. Archiving stops any running work on it, and workers
never start on archived tasks. Use the **Show** filter to see archived tasks, and **Unarchive** to
bring one back. Archiving is separate from the status, so a task keeps its status while archived.

## Order and queues

Drag a task's handle in **Tasks** to reorder it. New tasks appear at the top. Workers take
their next task from the bottom, so a lower task runs sooner.

## Plan your days

The **Planner** has two parts: your list of tasks and routines, and your days above it.

- Choose **View** for **Queue** (a list per day) or **Calendar** (a timeline), and **Days shown**
  for 1, 2, 3 or 7 days.
- To plan a task for a day, click the day's heading and use **Add to queue** on the task, or use
  **Schedule** to give it a date, a time and a duration. A task can be planned on several days, or several times a day.
- Each planned entry has its own state: right-click it for **Done**, **Skipped**, **Move to next
  day**, **Copy to next day** or **Set time & duration**. Marking an entry done does not finish
  the task.

**Routines** are your habits and chores, in their own tab next to Tasks. Plan them like tasks.
Up.computer does not repeat them by itself: use **Copy to next day** to plan the next one. For work
that should happen on a schedule without you, use [automations](./automations.md).

### Reminders

Planned entries with a time remind you before they start, as a notification. Turn reminders on or
off, choose how many minutes before, and set the schedule's time zone under **View options** in
the planner. Reminders are on by default, 10 minutes before.

## Change how agents handle tasks

**Settings → Instructions** holds the text that tells agents how to work with tasks:

- **Task creation**: how a chat writes tasks and chooses a worker.
- **Worker creation**: how a chat sets up new workers.
- **Automation creation**: how a chat sets up automations.
- **Task execution**: how workers behave on a task.
- **All chats**: text added to every chat and task run, with any provider.

Edit them to match how you work. Choose a project in the settings scope to add text for that
project only: its chats and tasks get the global text first, then the project's. A change applies
to new sessions, and to most open chats from their next message.

### Instruction updates

A new version of Up.computer can change these default instructions, the task statuses and their
order. It never changes them for you by itself. The bell shows the update instead, and it waits
in **Settings → Instructions** until you decide:

- **Discuss** opens a chat with your bot (or a new chat) with the update attached. The bot looks at
  your tasks, workers and instructions first, suggests what to change and what to keep, and
  changes nothing until you agree. Then it applies the update and marks it applied.
- **Keep mine** closes the update without changing anything. **Reopen** brings it back.

Set **Instruction updates** to **Apply automatically** to take updates as they ship. An update
that would change text you edited still waits for you, and Settings says so.
