# Dash.

A personal productivity workspace that works offline and syncs across devices. Tasks, time tracking, notes, quotes, bookmarks, and events — all in one place, and capturable from anywhere you can share a link or text.

<p align="center">
  <img src="docs/screenshots/dash-desktop.webp" width="76%" alt="The home screen: a ring of the day’s hours around a greeting, with search and mood below, on a desktop">
  <img src="docs/screenshots/dash-phone.webp" width="22%" alt="The home screen: a ring of the day’s hours around a greeting, with search and mood below, on a phone">
</p>

## What It Does

### Dashboard

The home screen opens on today: a ring of its 24 hours, filled in the colors of what you logged, around a greeting for the time of day. Below it are a search field, a row of dots to rate your mood, and one suggestion for what to do next: a key task in the morning, a reminder to log time, the day's journal in the evening. Scroll down and each app has a section of its own: a quote, a bookmark to revisit, today's tasks with quick-add, the hours you logged, and the week's journal.

Search covers everything (⌘K, or Ctrl K, anywhere): every task, note, bookmark, quote, event, and journal entry, plus every page of the app and quick-create commands. It reads full text, including the words inside your notes, ranks the best matches first, and forgives a small typo. Tap an app's pill to look in that app alone, or type `tag:reading` to gather a tag. It all works offline.

<p align="center">
  <img src="docs/screenshots/dash-sections-desktop.webp" width="76%" alt="The dashboard scrolled down to the quote of the day, a bookmark to revisit and today’s tasks, on a desktop">
  <img src="docs/screenshots/dash-sections-phone.webp" width="22%" alt="The dashboard scrolled down to the quote of the day, a bookmark to revisit and today’s tasks, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/search-desktop.webp" width="76%" alt="Search results for “svalbard”, grouped by kind, on a desktop">
  <img src="docs/screenshots/search-phone.webp" width="22%" alt="Search results for “svalbard”, grouped by kind, on a phone">
</p>

### Tasks

Manage your to-do list with subtasks, tags, due dates, and priorities. Your open tasks are grouped by when they are due: overdue, today, upcoming, and no date. Filter by state, tag, or priority, and sort by due date, priority, date added, or title, in either direction. Check a task off, or swipe it right on a phone; Undo takes it back. Finished subtasks fold away. Deleted tasks go to trash where they can be restored.

<p align="center">
  <img src="docs/screenshots/tasks-desktop.webp" width="76%" alt="Open tasks grouped into overdue, today, upcoming and no date, on a desktop">
  <img src="docs/screenshots/tasks-phone.webp" width="22%" alt="Open tasks grouped into overdue, today, upcoming and no date, on a phone">
</p>

### Tags

One set of tags works across tasks, notes, bookmarks, events, and highlighted days. The Tags page shows every tag and how much it holds. Open one, or press a tag anywhere you see it, for everything that carries it, grouped by kind. Add a second tag to narrow the list to things that have both. Rename, recolor, or delete a tag there; Undo puts a deleted tag back on everything it was on.

<p align="center">
  <img src="docs/screenshots/tags-desktop.webp" width="76%" alt="Every tag with a bar showing what it holds, on a desktop">
  <img src="docs/screenshots/tags-phone.webp" width="22%" alt="Every tag with a bar showing what it holds, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/tag-desktop.webp" width="76%" alt="The Aurora tag, with its notes, tasks, bookmarks, events and days, on a desktop">
  <img src="docs/screenshots/tag-phone.webp" width="22%" alt="The Aurora tag, with its notes, tasks, bookmarks, events and days, on a phone">
</p>

### Tracker

Pick an activity and drag across the hours to log how you spend your time, a week at a glance. Hours in a row join into one block. Rate your mood each day. Undo and redo take back or repeat one stroke or mood at a time. Fill a whole year's empty hours with your usual sleep in one go; hours you already tracked stay as they are. View yearly heatmaps to spot patterns over months. Weekly widgets break down your activity, sleep, and productivity at a glance. Each day of the week gets its own journal entry — a serif writing space to reflect day by day.

<p align="center">
  <img src="docs/screenshots/tracker-week-desktop.webp" width="76%" alt="A week of logged hours, colored by activity, after a late night with the camera, on a desktop">
  <img src="docs/screenshots/tracker-week-phone.webp" width="22%" alt="A week of logged hours, colored by activity, after a late night with the camera, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/tracker-activity-desktop.webp" width="76%" alt="A year of hours, one row a day, on a desktop">
  <img src="docs/screenshots/tracker-activity-phone.webp" width="22%" alt="A year of hours, one row a day, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/tracker-mood-desktop.webp" width="76%" alt="A year of moods, month by month, on a desktop">
  <img src="docs/screenshots/tracker-mood-phone.webp" width="22%" alt="A year of moods, month by month, on a phone">
</p>

### Notes

A structured editor for thinking and writing. See your notes as rows, a gallery or a timeline. Create pages, nest blocks into outlines, and write with markdown shortcuts, slash commands, live tasks, colored text, callouts, tables, code blocks with syntax highlighting, and LaTeX math. Attach custom properties to pages (dates, tags, checkboxes, URLs), and build filtered, sorted query-block views over them — a lightweight database. Put images in a page by pasting a screenshot, dragging a file in, or typing `/image` — and paste an image's web address and Dash keeps its own copy. Give a page a banner image across the top — upload one, paste a link, or reuse a picture already on the page — and drag it to choose which part shows; it becomes the page's cover in the gallery too. Paste a web address into `/embed` and it becomes a card — the page's title, description and picture, kept with your note so it still reads offline; an ordinary pasted link stays an ordinary link. Attach documents too; they sit at the foot of the page. Everything you add is stored with the note, available offline and across your devices. Copy a page as text, Markdown or an image from its menu. Hover a page link for a peek preview. A trail above the page shows the pages you came through, and an outline jumps to any heading. In a long page, fold the parts you are done with, or search its words with Ctrl+F; make a page read-only so you don't change it by accident. Give a page its own font and text size. Under the text you find what links to the page, what names it without a link, its part of the graph, its files, and anything logged on it.

Sort notes into folders, up to five levels deep, beside the tags that already run across everything. A folder can be deleted without losing the notes in it.

Lock a note with a password when it is only for you. Its text, pictures and files are encrypted on your device before they sync, so neither the server nor anyone holding your unlocked phone can read them. The title, icon, tags and dates still show. A locked note closes again when you leave it, after five minutes without a touch, and on a phone as soon as you leave Dash. Nobody can recover a forgotten password; you can set a new one, but the notes it locked are deleted.

Already keeping notes somewhere else? Point Dash at a Logseq vault, as a folder or a zip, and bring it across — the outline structure, checkboxes, images, banners and `[[links]]` all survive, journal pages go into their days, and images that lived at a web address can be saved so they keep working offline. A page's banner arrives cropped the way you left it. Dash reads everything first and sums up what it found, so you can change which files come in and where their properties and tags land before anything is written. Nothing is imported twice. And because you only really know an import worked once you've read a few of the pages, the undo waits for you: Settings offers to undo the last import, which moves its notes to the Trash and takes its lines back out of your journal.

Linking isn't limited to notes. Type `[[` in any item — a task (or subtask), bookmark, quote, or event — to link it to any other, and type a date to link the day itself. Each link shows up as a backlink on the other side, and every linked item becomes a node in the graph, so the graph maps your whole workspace, not just your notes.

<p align="center">
  <img src="docs/screenshots/notes-desktop.webp" width="76%" alt="Notes in the gallery view, on a desktop">
  <img src="docs/screenshots/notes-phone.webp" width="22%" alt="Notes in the gallery view, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/folder-desktop.webp" width="76%" alt="The Trips folder, with a folder inside it and its notes, one of them locked, on a desktop">
  <img src="docs/screenshots/folder-phone.webp" width="22%" alt="The Trips folder, with a folder inside it and its notes, one of them locked, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/note-desktop.webp" width="76%" alt="A trip note with a banner, tags, colored text and a callout, on a desktop">
  <img src="docs/screenshots/note-phone.webp" width="22%" alt="A trip note with a banner, tags, colored text and a callout, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/locked-note-desktop.webp" width="76%" alt="A locked note, showing its title and tag and asking for the password, on a desktop">
  <img src="docs/screenshots/locked-note-phone.webp" width="22%" alt="A locked note, showing its title and tag and asking for the password, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/graph-desktop.webp" width="76%" alt="The graph of links between items, on a desktop">
  <img src="docs/screenshots/graph-phone.webp" width="22%" alt="The graph of links between items, on a phone">
</p>

### The day

Every app records *when*, so any date opens as a page of its own — reach one by typing a date into ⌘K ("sep 15", "yesterday"), from the calendar behind its weekday, or from any date you can see in a note, a heatmap or an event log: the day's journal entry ready to write in, the mood you gave it, the hours you tracked with the grid there to fill in, the tasks due and the ones you finished, what you logged, and what you saved. It also shows what you wrote, how you felt, and what you marked on the same date in earlier years. Step a day either way with the arrows.

<p align="center">
  <img src="docs/screenshots/day-desktop.webp" width="76%" alt="One day, with its highlight, journal entry, the same day last year, and mood, on a desktop">
  <img src="docs/screenshots/day-phone.webp" width="22%" alt="One day, with its highlight, journal entry, the same day last year, and mood, on a phone">
</p>

### Highlights

Some days are worth finding again. Flag any day as a highlight — give it a title, plus a note, an icon, and up to two tags if you like — and it stays out of the daily log. The Year page lists a year's highlights month by month, in the colors of their tags; step to any other year that has some. On the tracker's yearly views, one tap pins each highlight to its date, so you can see what happened beside how you felt and where the hours went. Remove one by mistake and Undo brings it back.

<p align="center">
  <img src="docs/screenshots/year-desktop.webp" width="76%" alt="The year’s highlights, listed by month, on a desktop">
  <img src="docs/screenshots/year-phone.webp" width="22%" alt="The year’s highlights, listed by month, on a phone">
</p>

### Quotes

Collect lines worth remembering — each with an optional author and a link back to where you found it. Star your favorites. One comes back each day, on the dashboard and at the top of the Quotes page (favorites show up more often), and "Show another" cycles through the rest.

<p align="center">
  <img src="docs/screenshots/quotes-desktop.webp" width="76%" alt="The quote of the day above the whole collection, on a desktop">
  <img src="docs/screenshots/quotes-phone.webp" width="22%" alt="The quote of the day above the whole collection, on a phone">
</p>

### Bookmarks

Save links to read or watch later. Titles and a preview image are fetched automatically, the site's favicon is shown, and the platform (YouTube, Instagram, X, …) is recognized. Tag them (the same tags as Tasks), mark them read/unread, star them, and search or filter. See them as cards, a list of single lines, or picture tiles. One unread bookmark comes back each day, on the dashboard and at the top of the Bookmarks page, to nudge you to revisit it.

<p align="center">
  <img src="docs/screenshots/bookmarks-desktop.webp" width="76%" alt="A bookmark to revisit above the saved links, on a desktop">
  <img src="docs/screenshots/bookmarks-phone.webp" width="22%" alt="A bookmark to revisit above the saved links, on a phone">
</p>

### Events

Keep track of the recurring things in your life — and everything that happens to them. An event is anything you want a history for: a car that needs servicing, a plant to water, a friend you mean to call. Log what happened and when — with an optional word for the action ("Serviced", "Watered", "Called") that autocompletes from words you've used before — and Dash works out how often it usually happens, when it's due next, and whether it's overdue. Each event's card shows the months it happened in over the last year, and its page shows the last year day by day.

Add a schedule (one-off, weekly, monthly, yearly, or every N days) and an event doubles as a reminder: Dash creates a real task in your Tasks app a set number of days before each one is due, and logs the event as done when you complete that task. Leave the schedule off and it stays a pure log. It never stacks up — if the last task is still unfinished, the next won't be created until you clear it.

Events don't have to stand alone. Hit "Log an event" on a note, bookmark, or quote and that thing grows its own timeline — every log shows both on the thing itself and in the shared Events feed, tagged with what it belongs to. The Timeline view searches your whole history — by action, place, note, or the name of the thing — with matches highlighted.

<p align="center">
  <img src="docs/screenshots/events-desktop.webp" width="76%" alt="Events, each with how often it happens and when it is next due, on a desktop">
  <img src="docs/screenshots/events-phone.webp" width="22%" alt="Events, each with how often it happens and when it is next due, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/event-desktop.webp" width="76%" alt="A monthly night shoot, with its usual gap, a year of dates and its log, on a desktop">
  <img src="docs/screenshots/event-phone.webp" width="22%" alt="A monthly night shoot, with its usual gap, a year of dates and its log, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/new-event-desktop.webp" width="76%" alt="The form for a new event, on a desktop">
  <img src="docs/screenshots/new-event-phone.webp" width="22%" alt="The form for a new event, on a phone">
</p>

### Capture

The fastest way in. On Android, install Dash as a PWA and it shows up in your phone's share sheet — share a link or text from any app and choose where it goes: Bookmarks, Tasks, Notes, or Quotes (a smart default is preselected — links default to Bookmarks). Anywhere else, press ⌘/Ctrl+I, or Capture on the dashboard: what you copied is already in the field and its type already guessed, so one press saves it. Add details if you want a date, tags, or a note. Everything saves locally, so capture works offline.

Hold the installed app's icon for **New task**, **New note**, **Capture** and **Track time**. **Share** in the menu of a quote, bookmark or note sends it to another app.

<p align="center">
  <img src="docs/screenshots/capture-desktop.webp" width="76%" alt="The Capture window, with a pasted link recognized as a bookmark, on a desktop">
  <img src="docs/screenshots/capture-phone.webp" width="22%" alt="The Capture window, with a pasted link recognized as a bookmark, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/share-desktop.webp" width="76%" alt="The page a shared link opens, with a guess at where it belongs, on a desktop">
  <img src="docs/screenshots/share-phone.webp" width="22%" alt="The page a shared link opens, with a guess at where it belongs, on a phone">
</p>

### Trash & undo

Nothing deletes by accident. Removing a task, note, bookmark, quote, or event moves it to a shared Trash and offers an instant Undo. Whatever you don't undo waits in one Trash view — open it from the More menu, Settings, or ⌘K — where you can restore it or delete it for good, one at a time, everything at once, or a batch you tick off yourself.

<p align="center">
  <img src="docs/screenshots/trash-desktop.webp" width="76%" alt="The Trash, with a Restore button on every item, on a desktop">
  <img src="docs/screenshots/trash-phone.webp" width="22%" alt="The Trash, with a Restore button on every item, on a phone">
</p>

## How It Works

Everything happens locally first. The app reads and writes to a database in your browser, so interactions are instant even without internet. Changes sync to the cloud in the background when you're online, keeping all your devices up to date.

Install it as a PWA from your browser for a native app experience on desktop or mobile.

In Settings you can switch between light and dark themes and choose the app's display typeface (Fraunces, Hanken Grotesk, Lora, or Bricolage Grotesque), turn notifications on, and stop the moving background.

<p align="center">
  <img src="docs/screenshots/settings-desktop.webp" width="76%" alt="Settings, with the theme and typeface choices, on a desktop">
  <img src="docs/screenshots/settings-phone.webp" width="22%" alt="Settings, with the theme and typeface choices, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/light-dash-desktop.webp" width="76%" alt="The home screen in light mode, on a desktop">
  <img src="docs/screenshots/light-dash-phone.webp" width="22%" alt="The home screen in light mode, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/light-tasks-desktop.webp" width="76%" alt="Tasks in light mode, on a desktop">
  <img src="docs/screenshots/light-tasks-phone.webp" width="22%" alt="Tasks in light mode, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/light-tracker-week-desktop.webp" width="76%" alt="The tracker’s week in light mode, on a desktop">
  <img src="docs/screenshots/light-tracker-week-phone.webp" width="22%" alt="The tracker’s week in light mode, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/light-note-desktop.webp" width="76%" alt="A note in light mode, on a desktop">
  <img src="docs/screenshots/light-note-phone.webp" width="22%" alt="A note in light mode, on a phone">
</p>

<p align="center">
  <img src="docs/screenshots/sign-in-desktop.webp" width="76%" alt="The sign-in screen, on a desktop">
  <img src="docs/screenshots/sign-in-phone.webp" width="22%" alt="The sign-in screen, on a phone">
</p>

## Quick Start

```bash
bun install
bun run dev
```

See [SETUP.md](SETUP.md) for backend configuration (Supabase + PowerSync).

## Documentation

- [SETUP.md](SETUP.md) — Environment setup, database provisioning, and deployment
- [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md) — Architecture, codebase structure, and implementation reference for contributors
