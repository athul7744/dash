# Dash.

A personal productivity workspace that works offline and syncs across devices. Tasks, time tracking, notes, quotes, bookmarks, and events — all in one place, and capturable from anywhere you can share a link or text.

## What It Does

### Dashboard

The home screen opens on today: a ring of its 24 hours, filled in the colors of what you logged, around a greeting for the time of day. Below it are a search field, a row of faces to rate your mood, and one suggestion for what to do next: a key task in the morning, a reminder to log time, the day's journal in the evening. Scroll down and each app has a section of its own: a quote, a bookmark to revisit, today's tasks with quick-add, the hours you logged, and the week's journal.

Search covers everything (⌘K, or Ctrl K, anywhere): every task, note, bookmark, quote, and event, plus every page of the app and quick-create commands. It reads full text, including the words inside your notes, ranks the best matches first, and forgives a small typo. Tap an app's pill to look in that app alone, or type `tag:reading` to gather a tag. It all works offline.

### Tasks

Manage your to-do list with subtasks, tags, due dates, and priorities. Your open tasks are grouped by when they are due: overdue, today, upcoming, and no date. Filter by state, tag, or priority, and sort by due date, priority, newest, or title. Check a task off, or swipe it right on a phone; Undo takes it back. Finished subtasks fold away. Deleted tasks go to trash where they can be restored.

### Tags

One set of tags works across tasks, notes, bookmarks, events, and highlighted days. The Tags page shows every tag and how much it holds. Open one, or press a tag anywhere you see it, for everything that carries it, grouped by kind. Add a second tag to narrow the list to things that have both. Rename, recolor, or delete a tag there; Undo puts a deleted tag back on everything it was on.

### Tracker

Pick an activity and drag across the hours to log how you spend your time, a week at a glance. Hours in a row join into one block. Rate your mood each day. View yearly heatmaps to spot patterns over months. Weekly widgets break down your activity, sleep, and productivity at a glance. Each day of the week gets its own journal entry — a serif writing space to reflect day by day.

### Notes

A structured editor for thinking and writing. See your notes as rows, a gallery or a timeline. Create pages, nest blocks into outlines, and write with markdown shortcuts, slash commands, tables, code blocks with syntax highlighting, and LaTeX math. Attach custom properties to pages (dates, tags, checkboxes, URLs), and build filtered, sorted query-block views over them — a lightweight database. Put images in a page by pasting a screenshot, dragging a file in, or typing `/image` — and paste an image's web address and Dash keeps its own copy. Give a page a banner image across the top — upload one, paste a link, or reuse a picture already on the page — and drag it to choose which part shows; it becomes the page's cover in the gallery too. Paste a web address into `/embed` and it becomes a card — the page's title, description and picture, kept with your note so it still reads offline; an ordinary pasted link stays an ordinary link. Attach documents too; they sit at the foot of the page. Everything you add is stored with the note, available offline and across your devices. Hover a page link for a peek preview. A trail above the page shows the pages you came through, and an outline jumps to any heading. Under the text you find what links to the page, its part of the graph, its files, and anything logged on it.

Already keeping notes somewhere else? Point Dash at a Logseq vault and bring it across — the outline structure, checkboxes, images, banners and `[[links]]` all survive — including images that lived at a web address, so they keep working offline once they're yours. A page's banner arrives cropped the way you left it. Every file is listed with what it found inside, so you tick the ones you want, and you decide where their properties and tags land: onto fields you already have, into new ones, or left aside. Nothing is imported twice. And because you only really know an import worked once you've read a few of the pages, the undo waits for you: open the notes, look around, and if something came across wrong, Settings offers to undo the last import — the whole batch goes to the Trash, where any of it can still be restored.

Linking isn't limited to notes. Type `[[` in any item — a task (or subtask), bookmark, quote, or event — to link it to any other, and type a date to link the day itself. Each link shows up as a backlink on the other side, and every linked item becomes a node in the graph, so the graph maps your whole workspace, not just your notes.

### The day

Every app records *when*, so any date opens as a page of its own — reach one by typing a date into ⌘K ("sep 15", "yesterday"), from the calendar behind its weekday, or from any date you can see in a note, a heatmap or an event log: the day's journal entry ready to write in, the mood you gave it, the hours you tracked with the grid there to fill in, the tasks due and the ones you finished, what you logged, and what you saved. Step a day either way with the arrows.

### Highlights

Some days are worth finding again. Flag any day as a highlight — give it a title, plus a note, an icon, and up to two tags if you like — and it stays out of the daily log. The Year page lists a year's highlights month by month, in the colors of their tags; step to any other year that has some. On the tracker's yearly views, one tap pins each highlight to its date, so you can see what happened beside how you felt and where the hours went. Remove one by mistake and Undo brings it back.

### Quotes

Collect lines worth remembering — each with an optional author and a link back to where you found it. Star your favorites. One comes back each day, on the dashboard and at the top of the Quotes page (favorites show up more often), and "Show another" cycles through the rest.

### Bookmarks

Save links to read or watch later. Titles and a preview image are fetched automatically, the site's favicon is shown, and the platform (YouTube, Instagram, X, …) is recognized. Tag them (the same tags as Tasks), mark them read/unread, star them, and search or filter. See them as cards, a list of single lines, or picture tiles. One unread bookmark comes back each day, on the dashboard and at the top of the Bookmarks page, to nudge you to revisit it.

### Events

Keep track of the recurring things in your life — and everything that happens to them. An event is anything you want a history for: a car that needs servicing, a plant to water, a friend you mean to call. Log what happened and when — with an optional word for the action ("Serviced", "Watered", "Called") that autocompletes from words you've used before — and Dash works out how often it usually happens, when it's due next, and whether it's overdue. Each event's card shows the months it happened in over the last year, and its page shows the last year day by day.

Add a schedule (one-off, weekly, monthly, yearly, or every N days) and an event doubles as a reminder: Dash creates a real task in your Tasks app a set number of days before each one is due, and logs the event as done when you complete that task. Leave the schedule off and it stays a pure log. It never stacks up — if the last task is still unfinished, the next won't be created until you clear it.

Events don't have to stand alone. Hit "Log an event" on a note, bookmark, or quote and that thing grows its own timeline — every log shows both on the thing itself and in the shared Events feed, tagged with what it belongs to. The Timeline view searches your whole history — by action, place, note, or the name of the thing — with matches highlighted.

### Capture

The fastest way in. On Android, install Dash as a PWA and it shows up in your phone's share sheet — share a link or text from any app and choose where it goes: Bookmarks, Tasks, Notes, or Quotes (a smart default is preselected — links default to Bookmarks). Anywhere else, press ⌘/Ctrl+I, or Capture on the dashboard: what you copied is already in the field and its type already guessed, so one press saves it. Add details if you want a date, tags, or a note. Everything saves locally, so capture works offline.

### Trash & undo

Nothing deletes by accident. Removing a task, note, bookmark, quote, or event moves it to a shared Trash and offers an instant Undo. Whatever you don't undo waits in one Trash view — open it from the More menu, Settings, or ⌘K — where you can restore it or delete it for good, one at a time, everything at once, or a batch you tick off yourself.

## How It Works

Everything happens locally first. The app reads and writes to a database in your browser, so interactions are instant even without internet. Changes sync to the cloud in the background when you're online, keeping all your devices up to date.

Install it as a PWA from your browser for a native app experience on desktop or mobile.

In Settings you can switch between light and dark themes and choose the app's display typeface (Fraunces, Hanken Grotesk, Lora, or Bricolage Grotesque), turn notifications on, and stop the moving background.

## Quick Start

```bash
bun install
bun run dev
```

See [SETUP.md](SETUP.md) for backend configuration (Supabase + PowerSync).

## Documentation

- [SETUP.md](SETUP.md) — Environment setup, database provisioning, and deployment
- [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md) — Architecture, codebase structure, and implementation reference for contributors
