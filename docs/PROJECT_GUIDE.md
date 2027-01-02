# Project Guide

The technical reference for developers and coding agents working on Dash.

- [README.md](../README.md): what the product does
- [SETUP.md](../SETUP.md): environment, backend and deployment
- [tests/README.md](../tests/README.md): how the tests are laid out
- [docs/design/README.md](design/README.md): the design boards

## Tech Stack

Next.js 16 · PowerSync · Supabase · Tailwind CSS v4 · Shadcn/UI · Tiptap 3.22.5 · KaTeX · Vitest · Serwist

## What Dash Is

An offline-first Next.js app with six apps under one shell:

- `Tasks`: to-dos with subtasks, tags, due dates, priorities, and trash
- `Tracker`: hours logged on a 7-day by 24-hour grid, a mood scale the user sets (the `moods` table), year views, and weekly widgets
- `Notes`: an outline editor built on pages, blocks, graph edges, and attachments
- `Quotes`: saved quotes, one of them picked each day, favorites more often
- `Bookmarks`: saved links with fetched titles, tags, read/unread, and one unread link picked each day
- `Events`: recurring things with a dated history and an optional schedule, which creates a real task before each due date. A log can attach to any item (see [Events App Structure](#events-app-structure))

Quotes, Bookmarks and Events live in the notes tables as hidden system pages, so they add no synced tables of their own.

Four things run across the apps:

- **[Universal Capture](#universal-capture):** the share target (`/share`) and a quick-capture window sort shared text and links into an app.
- **[Search](#search):** ⌘/Ctrl+K searches tasks, notes, bookmarks, quotes, events and journal days, including the text inside notes. Its index is local and never syncs.
- **[Links](#cross-app-links--references):** any item can link to any other with `[[ ]]`, which gives backlinks and the graph.
- **[Tags](#tags):** one set, shared by every app.

## High-Level Architecture

```mermaid
graph LR
    User([User]) <--> UI[Next.js App Router UI]
    UI <--> LocalDB[(Local SQLite via PowerSync)]
    LocalDB <--> Sync[PowerSync Sync Engine]
    Sync <--> Cloud[(Supabase Postgres)]
```

The local database is the source of truth while the app runs:

1. Local SQLite opens first, and the UI renders from it.
2. Cloud sync connects in the background. Nothing on screen waits for it.
3. Many writes are debounced or optimistic, so the UI stays quick even when sync is behind.

## Root App Structure

### App Router shell

- `src/app/layout.tsx`: the root HTML and the full-height layout.
  - Providers: `ThemeProvider`, `PowerSyncProvider`, `ToastProvider`, `CaptureProvider`, `CommandPaletteProvider`.
  - Mounted once, for every screen: `FlushOnHide`, `AppUpdateWatcher`, `KeyboardInset`, `SystemBarColor`, `FocusRings`, `PreventZoom`, and Vercel analytics.
  - `<body>` carries `suppressHydrationWarning`, because a small script changes its attributes before hydration.
  - Fonts load here through `next/font` (see [Typography](#typography-and-display-font)).
- `src/components/powersync-provider.tsx`: runs `initLocal()`, renders the app once it succeeds, then calls `connectCloud()` in the background.

### Shared shell components

- `src/components/AppHeader.tsx`: the one header, with the phone's app bar and floating main button.
  - Desktop: one 64px bar with the app links, sync status, search, the screen's `actions`, its main button, Settings and More. Phone: a title row on top, the app bar below.
  - Sets `document.body.dataset.app`, so a dialog drawn outside the page still wears the app's accent.
  - Mounts the one `SettingsDialog`, and `ImportLogseqDialog` while it is open. To open Settings from elsewhere, call `dispatchOpenSettings()` (`src/components/shell/open-settings.ts`).
  - Shows `SearchIndexProgressBar` while the search index builds.

| `AppHeader` prop | What it is |
| --- | --- |
| `app`, `back` | The route's `AppConfig`. `back` is for every screen with no place in the app bar: the phone's title row then starts with an arrow. It goes to the screen before (`useBack`), or to this address when nothing of Dash came before; a function runs instead, as in an open graph cluster. On a desktop a page below an app's front one starts with `BackLink` |
| `mainAction` | The screen's one main button |
| `actions` | Other buttons, desktop only |
| `mobileMenuItems` | The same actions, first in the phone's More menu |
| `phoneTitle` | `"none"` when the screen draws its own title row |
| `phoneTools` | A toolbar in place of the phone's app links |
| `children` | A row under the title, such as filters |

- `src/components/shell/*`: the parts every screen is built from.
  - `AppBar.tsx`: `AppLinks` (desktop), `PhoneAppBar`, and `MoreMenu`, which holds the screen's items, then Year, Graph, Tags, Trash, the guide and Settings. An open note passes `isLong`, which puts the places under "Go to".
  - `MainButton.tsx`: `MainButton` takes a `MainAction` (`label`, `onClick`, optional `icon` and `disabled`). A `side` puts a second thing to add in the same pill, as an icon on the right behind a thin line. Notes has New folder there. `PhoneFloat` holds a screen's own control at the same height.
  - `KeyboardInset.tsx`: publishes the height the on-screen keyboard covers as `--keyboard-inset`, and ignores a pinch zoom. It keeps the field being typed in above the keyboard and a note's tools.
  - While a keyboard is up, `<html>` has `data-keyboard`, which hides everything marked `data-keyboard-away`. That is not `data-tabbing`, which `FocusRings` sets while the Tab key is in use.
  - `SystemBarColor.tsx`: gives a phone's status bar the background of the element it is put in. A screen with another color at its top edge needs its own.
  - `HeroPanel.tsx`, `Drift.tsx`, `EntityTile.tsx`, `SectionLabel.tsx`, `EmptyState.tsx`.

As the desktop header narrows, it gives up words before buttons. Give a header action a `title` and an `aria-label`, and hide its label with `max-xl:hidden`.

| When | What goes |
| --- | --- |
| No room for the whole search field | It becomes an icon (a container query on its slot) |
| Below `xl` | The labels of `actions` |
| Below `lg` | The main button's label, the sync word, and Settings and the Tags link (both are in More) |
| Below `md` | The current app's name |

- `src/components/SyncIndicator.tsx`: PowerSync's state as a dot and a word. A retry after a failure still reads Offline. `compact` fits a header, `dotOnly` an open note's phone bar. Its popover also shows the search index's state.
- `src/components/SettingsDialog.tsx`: one dialog with a short menu and a page for each part of it: Appearance (theme, font, motion), Notifications, Data, About (updates, logs) and Account. Each page is a component in `src/components/settings/`.
  - The menu also links to the Trash and the guide. Back and Escape return from a page to the menu. A new setting goes on a page, never in the menu.
  - Changes the server refused come first in the menu, when there are any (see [PowerSync](#powersync)).
  - Logs (`src/components/settings/LogsSection.tsx`) keeps the newest 200 `logger` entries in memory while its switch is on. `keep-logs` in `localStorage` holds the choice; `NEXT_PUBLIC_ENABLE_LOG_VIEW` sets the default.
  - Reset asks first, wipes the local database and search index, and syncs again. Local-only rows, such as refused changes, are lost.
- `src/components/toast/ToastProvider.tsx`: `toast({ message, kind, actionLabel, onAction, duration })`.
  - Kinds are `done`, `gone`, `failed` and `update`. Without one, a toast with an Undo reads as `gone`, any other as `done`.
  - Three show at most. One with an action or a failure stays 6 seconds, the rest 3.
  - While one shows it sets `--toast-lift`, which raises the main button clear of it.

### Building a screen that fits

Start from these parts before writing new chrome. [The design reference](design/README.md) has a board for most screens and the color and type sheet.

**Layout**

- **Frame:** `AppHeader`, then content padded with `--app-gutter-x` at the sides and `--mobile-bottom-fab-clearance` at the foot, so the last row clears the floating button.
- **One main action** goes in `mainAction`. The rest go in `actions`, each with a matching item in `mobileMenuItems`.
- **Sections:** `SectionLabel` heads a section, `CollectionHeading` a plain list (`late` turns it red), `DashSection` one of the dashboard's. Headings are sentence case in plain ink, with no letter spacing and no rule. `HeroPanel` opens Quotes and Bookmarks only.
- **Lists of mixed kinds:** `EntityList` with `EntityRow`s (`src/components/links/EntityRow.tsx`), each with an `EntityTile`. Don't pick icons per screen.
- **Nothing to show:** `EmptyState`, one sentence on hatching with an optional action.
- **Floating things** take their height from `--app-bar-top`, `--main-button-bottom`, `--toast-lift` and `--keyboard-inset`.

**Dialogs**

- `ui/dialog` is a sheet from the bottom under 640px, with a handle (`ui/sheet-handle`) that closes it on a tap or a drag down. Pass `sheet={false}` for a popup that places itself.
- `ui/alert-dialog` is for a question that needs an answer. `AlertDialogAction destructive` fills its button red. Prefer an Undo toast when the act can be taken back.
- Buttons go in `DialogFooter`: stacked with the main one on top on a phone, in a row on a desktop, Cancel outlined.
- For a long dialog, give `DialogContent` grid rows and make the middle one `min-h-0 overflow-y-auto`, so the title and buttons stay in place (see `SettingsDialog`).
- A dialog over another dims it. A popover scrolls when it runs out of room.

**Editing in place**

- **A field or two** (a link, reminders) opens inside its card with `CardPanel` (`src/components/shell/`), never in a popup. The button that opens it stays lit and closes it too, as do its ✕, Escape and Android's back button. A card has one open at a time.
- **Something to pick from** (tags, a date, an icon, a color, a folder) uses `ui/picker`: a sheet on a phone, a popover beside its button on a desktop.
- **Menus** stay `DropdownMenu`, and `Popover` itself is left for things only read.

**Adding things**

- Add opens a dialog, and nothing is written until it is saved: `NewItemDialog` (`src/components/capture/`) for quotes and bookmarks, `NewEventDialog` for events. Tasks opens one draft at the top of the list. Notes asks for a title and can start without one.
- Add forms share one shape. `FormHead` (`src/components/shell/`) is the top: the field you write in, on the item's color with its icon behind. Icon rows and one wide button follow, from `src/components/ui/form-rows.ts`; `FormTagsRow` is the tags row. They close with ✕, so they have no Cancel.

**Look**

- **One accent per app.** `data-app="<id>"` sets `--app-accent`, `--app-tint` and `--on-app` for all inside it. Use `bg-app`, `text-app`, `bg-app-tint` and `text-on-app`, not a color name. An item from another app takes its own `data-app`; a day's journal entry uses `data-app="journal"`.
- **Contrast:** an accent keeps 4.5:1 on its tint and under a button's label.
- **Colors that mean something stay put.** Filters keep their own colors, red is for late and delete, green for done, and hatching (`.hatch`) for no data, except in Dash's ring.
- **Surfaces:** cards are `bg-card` with `border-border` and an 18px radius, sheets and dialogs 28px. Fields use `bg-field`.
- **Nothing depends on hover.** On a touch screen a row's controls always show. On a desktop a few secondary ones (delete a subtask, favorite a note, edit a log entry, a block's grip) wait for hover or focus.
- **Size:** anything pressed is at least 44px on a phone, by its box or an `after:` hit area. No text is under 12px.
- **Moving color** (`Drift`) belongs to the dashboard, search and the two hero panels. It stands still under reduced motion, or with Moving background off (`src/lib/shared/drift.ts`, `src/hooks/use-drift.ts`).

### Route-level loading behavior

- **`loading.tsx`** exists in `src/app/` and in `tasks`, `quotes`, `bookmarks`, `events`, `events/[id]` and `day/[date]`. Each draws the real header over a skeleton from `src/components/skeletons/*`. `tracker` and `notes` return `null`, because their layouts hold the screen.
- **The layouts of `notes`, `tracker` and `tags`** hold their screens with no `<Suspense>` around them. With one, a visit before the code has arrived shows its empty fallback, a blank screen.
- **`src/components/AppBootSkeleton.tsx`** covers a cold start, while the local database opens. It picks a skeleton by pathname. On a device never welcomed the home screen shows `BrandLoader`, since the welcome may come next: both are in the page, and the layout's script picks one before the first paint (`data-maybe-new`). A route without one, such as sign-in, gets `BrandLoader`.
- **`src/components/ui/skeleton.tsx`** has `Skeleton`, a shimmer bone, and `SkeletonWave`, for a long list. `.skeleton-late` hides bones for the first 400 ms. Content then slides up a little (`.skeleton-settle-in`), without a fade.

The header never waits for data. Draw loading states below the real one.

## Directory Map

### Routes

- `src/app/page.tsx`: the dashboard, the home screen (see [Dashboard](#dashboard-structure))
- `src/app/login/page.tsx`: sign-in; `src/app/auth/callback/route.ts` finishes it
- `src/app/share/page.tsx`: PWA share target (see [Universal Capture](#universal-capture))
- `src/app/tasks/page.tsx`: tasks
- `src/app/tracker/page.tsx` + `src/app/tracker/[view]/page.tsx`: `/tracker/week`, `/tracker/activity` and `/tracker/mood`; `/tracker` redirects to the week (see [Tracker App Structure](#tracker-app-structure))
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/page.tsx`: `/notes` and `/notes/<id>` (see [Notes App Structure](#notes-app-structure))
- `src/app/quotes/page.tsx`, `src/app/bookmarks/page.tsx`: the two collections
- `src/app/bookmarks/sort/page.tsx` + `src/app/read/[id]/page.tsx`: sorting bookmarks one at a time, and reading one's saved text (see [Bookmarks](#bookmarks-app-structure))
- `src/app/events/page.tsx` + `src/app/events/[id]/page.tsx`: the grid and one event (see [Events App Structure](#events-app-structure))
- `src/app/graph/page.tsx`: the graph of every app
- `src/app/day/[date]/page.tsx`: one calendar day (see [The Day surface](#the-day-surface)). `src/app/day/page.tsx` is today, and stands in offline for any day never opened
- `src/app/year/page.tsx`: highlights by year (see [Highlights](#highlights))
- `src/app/tags/layout.tsx` + `src/app/tags/page.tsx` + `src/app/tags/[id]/page.tsx`: every tag, and what carries one (see [Tags](#tags))
- `src/app/trash/page.tsx`: the shared trash
- `src/app/guide/page.tsx`: how Dash works (see [First Run And The Guide](#first-run-and-the-guide))
- `src/app/api/bookmark-metadata/route.ts`: reads a web page's title, description and image, for signed-in users only
- `src/app/api/bookmark-page/route.ts`: passes a whole page's bytes through, as a file, for its text
- `src/app/api/remote-image/route.ts`: passes a remote image's bytes through, under the same guards. All three read through `fetchPublic` (`src/lib/web-fetch/fetch-public.ts`), which checks each redirect too

### Shared components

- `src/components/AppHeader.tsx`, `SyncIndicator.tsx`, `src/components/shell/*`: see [Shared shell components](#shared-shell-components)
- `src/components/CollectionHeading.tsx`, `LogViewerDialog.tsx`, `ManageNamedColorItemsDialog.tsx`
- `src/components/tags/*`: the tag pages (see [Tags](#tags)) and the shared tag controls
  - `TagPill` is a tag's one look, and a link to its page with `linked`. `SelectedTagPills` and `TagPillStrip` lay several out. A pill inside another button stays plain.
  - `TagSelector` finds a tag and switches it on or off, with how many things each is on: in a `ui/picker`. Pass `allowCreate={false}` where it filters a list, and `triggerContent`/`triggerProps` when the trigger is an icon button.
  - `TagFilterButton` is its filter form, three tags at most. `summary="count"` shows a number (tasks); `"tag"` names the first tag and `+N` for the rest (bookmarks, events). `tagColor` paints it in the tag's color.
  - `src/components/ui/tool-button.ts` holds the button shell it shares with the sort menu.
- `src/components/ui/color-swatches.tsx`: the strip of color dots in `ManageNamedColorItemsDialog`, `TagEditor` and `FolderEditor`
- `src/components/tracker/YearSelect.tsx`: the year picker of the two year views and `FillYearDialog`
- `src/components/ui/calendar.tsx`: the one date picker
  - A single-date calendar ends with a row of quick picks from `DATE_PRESETS`. Pass `presets={false}` to drop it, or your own `{ label, date }` list.
  - Pass `clearable` where "no date" is a real value.
  - A caller's own `footer` stays, under the quick picks.
- `src/components/motion/*`: `Reveal`, `FadeIn`, `AnimatedList` + `MotionListItem`, `ScreenTransition` + `SharedPart`, `LeavingItems` + `FoldingRows` (see [Motion System](#motion-system))
- `src/components/journal/*`: `DailyJournalEntry` (one day's editor) and `WeekJournalDiary` (the tracker's week); see [Journal](#journal)

### Dashboard components

- `src/components/dashboard/DashFrame.tsx`: both headers, the hero and the column of sections, shared with the loading skeleton
- `src/components/dashboard/DashBones.tsx`: stand-ins for the mood, quote, bookmark and tasks, used by the boot skeleton and the live sections. They pulse by opacity and the ring's `.ring-sweep` turns by transform, so both keep moving while the database opens
- `src/components/dashboard/DashSection.tsx`: a panel in one app's tint on a phone, a plain card from `sm`; `DASH_LINK` is the look of its links
- `src/components/dashboard/DayRing.tsx`: today's 24 hours as a ring, shaped by `src/lib/dashboard/day-ring.ts`
- `src/components/dashboard/DashboardHero.tsx`: the ring around the greeting, the search field, the mood row and one nudge
- `src/components/dashboard/DashboardGreeting.tsx`: the date, a link to today's Day page, over the greeting
- `src/components/dashboard/HeroAction.tsx`: the nudge. It opens a task, scrolls to a section or goes to a screen
- `src/components/dashboard/MoodPicker.tsx`: a dot per mood, writing to `daily_ratings`; shared with the Day page
- `src/components/dashboard/TodayTasks.tsx` / `TodayTracking.tsx`: up to five overdue or due tasks with quick add, and the day's hours by activity
- `src/components/dashboard/DashboardQuote.tsx` / `DashboardBookmarks.tsx`: the daily quote and bookmark. `variant` draws the dashboard section or the hero on `/quotes` and `/bookmarks`. With nothing saved, both draw nothing
- `src/components/dashboard/DashboardJournal.tsx`: this week as a Mon–Sun strip over the chosen day's editor (see [Journal](#journal))
- `src/components/command/CommandPaletteProvider.tsx` + `SearchSurface.tsx`: search, opened anywhere by ⌘/Ctrl+K. It fills a phone and is a popup from `sm`
  - The provider holds the query, commands and results; the surface draws them.
  - It searches the five kinds of item and the journal (`searchEntities`, see [Search](#search)), and lists every place, Capture and the New commands.
  - `src/lib/search/filter-tokens.ts` reads at most one `kind:` and one `tag:` out of the query, and they combine. A kind shows as its lit pill and a tag as a chip. Backspace at the start drops the nearest one.
  - A lit pill with no text lists that app, newest first. A `tag:` lists everything with that tag (`useEntitiesByTag`).
  - It also opens items when a reference chip is pressed (see [Cross-App Links & References](#cross-app-links--references)).
- `src/components/command/EntityPopup.tsx`: opens a task, bookmark, quote or event as that app's own card, looked up by id. A note goes to `/notes/<id>` instead. It closes when the route changes or the item is deleted; an external link leaves it open
- `src/components/capture/QuickCapture.tsx`: one-step capture (see [Universal Capture](#universal-capture))

### Task-specific components

- `src/components/tasks/TaskCard.tsx`, `TaskMetadataEditor.tsx`, `TaskFilterBar.tsx`, `TasksPageSkeleton.tsx`
- `src/components/shell/LoadMoreSentinel.tsx`: the end of a list with more to load, shared by Tasks, Events, Quotes and Bookmarks
- `src/components/tasks/ManageTagsLink.tsx`: the desktop header's link to `/tags`, also on Notes and Year

### Tracker-specific components

All in `src/components/tracker/`; see [Tracker App Structure](#tracker-app-structure).

- `TrackerWorkspace.tsx`: the shell
- Week: `TimeGrid.tsx`, `ActivityToolbar.tsx`, `ActivityPillStrip.tsx`, `FilterPill.tsx`, `WeekNavigator.tsx`, `UndoButton.tsx`, and `src/components/tracker/widgets/*`
- Year: `YearActivityGrid.tsx`, `YearRatingGrid.tsx`, `YearViewControls.tsx`, `YearHighlightPins.tsx`, `YearSelect.tsx`, `year-insights.tsx`
- Dialogs: `FillYearDialog.tsx`, `ManageActivitiesDialog.tsx`, `ManageMoodsDialog.tsx`
- Skeletons: `TimeGridSkeleton.tsx`, `WeekViewSkeleton.tsx`, `YearGridSkeletons.tsx`

### Notes-specific components

- `src/components/notes/page/*`: the list, the open note and the bars around it
- `src/components/notes/editor/*`: the editor's React side: `SingleBlockEditor`, the node views and the shared menus
- `src/components/notes/folders/*`, `locked/*`, `graph/*`: folders, locked notes, the graph
- `src/components/notes/ReadOnlyBlockRenderer.tsx`: draws a page's blocks for previews, through the same schema
- The rest is described under [Notes App Structure](#notes-app-structure)

### Library folders

**Shell and shared**

- `src/lib/shared/apps.ts` / `destinations.ts`: the apps, and the places that are not apps (Dash, day, year, graph, tags, trash)
- `src/lib/shared/offline-shells.ts`: which stored page stands in for an address never opened on this device
- `src/lib/shared/auth.ts`: the current user, cached for the session
- `src/lib/shared/share.ts`: reads a shared payload, titles it, and checks where sign-in may send you next
- `src/lib/shared/capture.ts`: guesses what pasted text is and fits it to each kind (`classifyShare`, `captureFields`, `fitCaptureFields`). It imports no database, so it stays testable
- `src/lib/shared/capture-actions.ts`: `buildCaptureInput`, `saveCapture` and `captureResultHref`, which write a capture into the chosen app
- `src/lib/shared/daily-pick.ts`: the fixed daily choice behind the quote and bookmark of the day
- `src/lib/shared/debounced-update.ts`: delayed local writes (see [Write path](#write-path))
- `src/lib/shared/draft.ts`: unsaved text of a new task or Quick capture. It is in IndexedDB because `localStorage` reaches the disk seconds late, so an ended app loses it
- `src/lib/shared/logger.ts`, `utils.ts`, `ranked-order.ts` (LexoRank ordering), `greeting.ts`, `display-font.ts`
- `src/lib/shared/motion.ts`: durations, easings and variants, mirrored by the CSS `--motion-*` tokens. `still()` says whether the system asks for less movement
- `src/lib/shared/item-colors.ts`: the 32 colors shared by tags, folders, activities and moods. Each is written as a `hex`, since Tailwind 4's colors of the same names are harsher. Stored names must stay the same
- `src/lib/shared/trash.ts`: see [the trash layer](#trash-layer)

**Styling rules**

- Labels and other small facts use the full `text-muted-foreground`, not a fainter form of it.
- The page is `#fafafa` in light mode and `#050506` in dark (`--background`). Search and form fields use `bg-field`; inline card editors, titles and the note text have no fill.
- Every `textarea` breaks long words, so a long link wraps and its form keeps its width.

**Apps**

- `src/lib/dashboard/hero-action.ts` / `day-ring.ts`: the choice of nudge (`chooseHeroAction`), and the ring's shape and spoken label
- `src/lib/tasks/tasks.ts`: priority, due-date and URL helpers, with no database import
- `src/lib/tasks/task-groups.ts`, `create-task.ts`, `undo-state.ts`, `colors.ts`, `tags.ts`: the grouped list, the one way to make a task, completing with a way back, and tag colors and creation
- `src/lib/tags/*`: `entity-tags.ts` (what carries a tag), `manage-tags.ts` (rename, recolor, delete, restore), `tagged-items.ts` (the tag pages' SQL)
- `src/lib/quotes/quotes.ts` / `daily.ts`: quotes on the `kind: "quote"` system page, and `pickDailyQuote`, which favors favorites
- `src/lib/bookmarks/*`: bookmarks on the `kind: "bookmark"` system page, and `pickDailyBookmark`, which favors unread ones. `refreshBookmarkMetadata` fills in the title and stores the preview image
- `src/lib/events/*`: events and their log, repeats (`schedule.ts`), wording (`recall.ts`), action words (`actions.ts`), and the tasks made from a schedule (`materialize.ts`)
- `src/lib/highlights/highlights.ts`: highlights (see [Highlights](#highlights))
- `src/lib/tracker/activities.ts` / `moods.ts` / `ratings.ts`: activities, the mood scale (`moodRange` and `moodTier` say which days are good or bad), and `setDailyRating`, the one writer of a day's mood
- `src/lib/tracker/day-keys.ts`, `hour-runs.ts`, `pill-rows.ts`, `year-insights.ts`: date keys, painting helpers, pill layout and the yearly figures

**Reading a web page's details**

- `/api/bookmark-metadata` gives `{ title, description, image, host }`. It reads up to `</head>` or 1 MB. `parseMetadataHtml` notes whether each value is the page's own (`og:`) or the site's.
- When the title or image is missing or only the site's, it asks **oEmbed** (`src/lib/bookmarks/oembed.ts`). YouTube needs this, since its page arrives nearly empty.
- An `og:` value always wins. A site-level title gives way to oEmbed's. A site-level description is dropped only when the page gives neither `og:title` nor `og:image`.
- **An oEmbed address found in a page must be on that page's own host**, because the page chooses it. Other hosts come only from the built-in table. Every request also passes `src/lib/bookmarks/ssrf.ts`.

**Links and search**

- `src/lib/links/tokens.ts` / `links.ts` / `resolve.ts`: the `[[label|kind:id]]` token, reading and writing `edges`, and turning an id into a kind and label
- `src/components/links/*`: `EntityRefNode` (the chip), `RefField` (a one-line field that holds chips), `EntityRow` / `EntityList`, and `LinkedFrom`
- `src/lib/search/*`: the search index and its query (see [Search](#search)). `src/components/SearchIndexProgressBar.tsx` shows the first build

**Notes**

- `src/lib/notes/notes.ts`: pages, their properties, attachments and edges, and `ensureSystemPage`
- `src/lib/notes/system-pages.ts`: fixed ids for pages that belong to a feature. They carry `properties.kind` and stay out of `/notes`
- `src/lib/notes/notes-content.ts` / `notes-tree.ts`: the note document as JSON and plain text, and the order of its blocks
- `src/lib/notes/properties.ts` / `property-helpers.ts`: property definitions and values (see [Custom Page Properties](#custom-page-properties))
- `src/lib/notes/query-block-content.ts`: a query's settings to and from the `queryBlock` node's attrs, where they are stored
- `src/lib/notes/note-text.ts`: a note's own font and size, kept as `font` and `textSize` in its properties, chosen in `NoteTextDialog.tsx` and drawn through `data-font` and `data-text-size`
- `src/lib/notes/folder-tree.ts` / `folders.ts`: the folder tree (pure) and its writes. Filing a note leaves its `updated_at` alone, so the list keeps its order
- `src/lib/notes/page-nav-stack.ts`, `tag-directory.ts`, `mentions.ts`, `banner.ts`, `note-export.ts`, `note-image.ts`, `src/lib/notes/import/*`: see [Notes App Structure](#notes-app-structure)

**The editor's core**, `src/lib/notes/editor/*`

- `block-schema.ts`, `block-document.ts`, `block-diff.ts`, `block-persister.ts`: the `block` node, rows to one document and back, and the smallest set of writes
- `block-commands.ts`, `block-id-plugin.ts`, `block-normalize.ts`: split, merge and indent; stable ids; one content node per block
- `slash-single.ts`: finds and applies a slash command. A date goes in where it was typed, a heading or checkbox changes its line and keeps the words, a table or divider opens below
- `markdown-paste.ts`: pasted markdown to blocks. `pasteUrlAsLink` links a pasted address. `insertBlockNodes` puts blocks beside the caret's line, not under it. A paste into code stays as it is
- `image-insert.ts`, `image-adopt.ts`, `link-embed-insert.ts`, `file-keeper.ts`: pictures and link cards
- `ink.ts`, `callout.ts`, `folding.ts`, `find.ts`, `read-only.ts`, `entity-embed.ts`: one per feature below
- `extensions-shared.ts` is what notes and the journal both use; `extensions.ts` and `extensions-journal.ts` add the rest
- `note-tools.ts`: the commands of the phone toolbar and `TextToolbarLayer`

**Encryption**

- `src/lib/encryption/*` knows nothing about notes: `crypto.ts` (AES-GCM), `keys.ts` (a random key per purpose, wrapped with the password by Argon2id), `items.ts` (rows of `encrypted_items`) and `session.ts` (the open keys, in memory only).
- Keys close after 5 idle minutes, and on a phone as soon as Dash is out of sight (`FlushOnHide`).
- **Open any new file picker through `whilePicking`** (`session.ts`). The picker hides Dash, so without it a phone locks the note while the user chooses a file.
- `src/lib/notes/locked/*`: `content.ts` (what is private), `open-note.ts` (`LockedNote`), `lock.ts`, `files.ts`, `clear-copies.ts` (old text on this and other devices) and `reset.ts` (a forgotten password)

<a id="file-attachments"></a>**File attachments**, `src/lib/storage/*`

- Bytes live in a private Supabase Storage bucket, never in PowerSync. Only the `attachments` row syncs.
- `attachFile(file, { pageId } | { blockId })` keeps the bytes on the device (`local-blob-store.ts`) and adds a `pending` row. `attachment-sync.ts` uploads pending rows, downloads files on first view, and sweeps.
- **The sweep** (`sweepFiles`) lists a user's files, a thousand to a request, and removes stored files whose row is gone, after a delete made offline. It asks the server's rows, never this device's, and leaves any file less than a day old: another device may still be sending its row. A file the server lost, but still has the row of, goes up again from a device that holds it.
- **Write the owner's row before the `attachments` row.** The server refuses a file whose page or block it doesn't have. When the owner isn't written yet, call `storeFileBytes`, write the owner, then `insertAttachmentRow`. If that fails, `discardStoredBytes` is the whole cleanup.
- `remote-image.ts` is the one way to fetch a remote picture. `fetchRemoteImage` gives the bytes. `fetchPreviewImage`, for link cards and bookmarks, also shrinks it to 640px (`downscale.ts`); SVG and GIF are left alone, and a failure keeps the original.
- A banner is kept at most 1920px wide (`boundedImage`), since the notes list draws it on a small card. Pictures inside a note keep their size.
- `blob-preview.ts` keeps recent files in memory with **one stable URL per attachment**. The editor rebuilds its images whenever rows change, and a new URL would make each one flicker. Take one with `acquirePreviewUrl` and give it back with `releasePreviewUrl`.
- `deleteEntityAttachments(id)` belongs in every permanent delete.
- Which hook to use:
  - `useImageSource`: a picture, from its attachment id. The usual choice
  - `useAttachment` / `useAttachmentUrl`: one row by id, and a row's URL
  - `useEntityImages(ids)`: the first picture of each item in a list, in one query
  - `useEntityImage`: the same for one item
- `NoteFoot.tsx` lists every file of a page. A picture in the text shows as "In the note" and goes only when its block does.

<a id="trash-layer"></a>**Trash**: `src/lib/shared/trash.ts`, `src/hooks/use-trash.ts`, `use-trash-action.ts`

- Deleting marks a row (`deleted_at` on blocks and pages, `state = 'trashed'` on tasks) and keeps its links, tags and files, so a restore loses nothing. `softDeleteEntity` and `restoreEntity` do this and take an event log along.
- **Every new list or search query needs `deleted_at IS NULL`.** `useSystemPageBlocks` already has it for bookmarks, quotes and events.
- Cards call `useTrashAction`, which deletes and shows the Undo toast.
- `purgeEntity` deletes for good, through each app's own delete. `purgeEntities` and `restoreEntities` work through a list one at a time. Pass them a snapshot, since the live list shrinks as they go.
- `/trash` groups items by when they were deleted. Every permanent delete asks first, and deletes only what the question was about.
- A note's blocks are not covered: the editor owns them.

**Hooks**, `src/hooks/`

- `use-notes.ts`, `use-quotes.ts`, `use-bookmarks.ts`, `use-events.ts`, `use-highlights.ts`: live reads of each app. `use-events.ts` also has `useEventMaterializer`
- `use-cached-query.ts`, `use-settled.ts`: see the data rules under [Notes App Structure](#notes-app-structure)
- `use-links.ts`, `use-entity-search.ts`, `use-search-index.ts`: backlinks, the `[[` search and the index's progress
- `use-folders.ts`, `use-locked-note.ts`, `use-note-graph.ts`, `use-page-nav-stack.ts`, `use-property-definitions.ts`: notes
- `use-tagged-items.ts`, `use-moods.ts`, `use-today-hours.ts`, `use-hero-action.ts`, `use-greeting.ts`: tag pages, moods and the dashboard
- `use-complete-task.ts`, `use-completed-toast.ts`: completes a task outside the Tasks page, with its subtasks and linked events, and the toast with its Undo
- `use-derived-state.ts`: local state that follows a prop, without a state change in an effect
- `use-optimistic-value.ts`: shows an edit before the database has it. It clears when the stored value changes, so **don't use it for a field being typed in**; keep a draft while the field has focus (`TypedValue` in `NotePageProperties.tsx`)
- `use-settled-timestamp.ts`: an edited time that holds still while writes wait
- `use-edge-swipe.ts`: a swipe from a phone's edge; on a note the left opens the pages and the right the outline. `data-no-edge-swipe` opts an area out
- `use-swipe-action.ts`: swipe a card right to act on it. `data-no-swipe` opts out
- `use-display-font.ts`: the chosen display font

### PowerSync integration

- `src/lib/powersync/AppSchema.ts`: the local tables and their **local indexes**
  - An index exists only on this device, so adding one needs no change in Supabase or the sync rules.
  - Add one for a selective filter on a screen opened often. A filter that matches most rows gains nothing, and every index slows inserts.
  - An `OR` across two columns makes SQLite skip both indexes. Use a `UNION ALL` instead, as `useEntityImages` does.
- `src/lib/powersync/db.ts`: `initLocal`, `connectCloud`, `reconnectCloud` and `resetLocalDatabase`
- `src/lib/powersync/SupabaseConnector.ts`: `uploadData` takes up to 1,000 changes, reduces them to one per row, and sends them table by table in chunks
  - **List a table with a foreign key in `PUT_TABLE_ORDER` and `DELETE_TABLE_ORDER`** (`upload-helpers.ts`). One that isn't listed goes last, and the server refuses a row that arrives before its parent.
  - **Within a table the order is that of the local writes**, so write a row after the row it points at.
  - A data, integrity or access error (`isFatalResponseCode`) sets that one row aside and sends the rest. A refused group is sent again row by row to find it. Any other error is thrown, and the batch is tried again.
  - A row whose parent is gone here too is dropped. A note or folder whose folder is gone is sent without that link (`LOOSE_LINKS`).
  - `encryption_keys` and `encrypted_items` are never set aside (`MUST_ARRIVE`). Uploading stops, since the deletes behind them remove the plain text they replace.
  - Signed out, nothing is sent and the queue waits.
- `src/lib/powersync/rejected-uploads.ts`: keeps refused changes in the local-only `rejected_uploads` table, since the next download overwrites the row. Settings lists them, to try again or discard
- `src/lib/powersync/server-tables.ts`: `requireServerTable(table)`. Call it before writing the first row that needs a table added later. A missing table isn't a refusal, so the row would block everything behind it
- `src/lib/powersync/erase.ts`: `overwriteDeleted` and `eraseDeleted` clear deleted text out of the database file

### Tests

Suites live in `tests/`, in a folder per app or layer. [tests/README.md](../tests/README.md) says what each covers and how to run them.

### Notes App Structure

Routing (path-based, shell in the layout):

- `/notes` is All notes and `/notes/<id>` a note. `/notes?folder=all` is All folders, a view of its own beside All notes: `?folder=<id>` and `?folder=unfiled` open inside it. Leaving a note goes back to the view and folder you came from.
- `NotesWorkspace` holds the whole screen and reads the path with `usePathname()`. `src/app/notes/layout.tsx` mounts it, above the loading boundary, so going between notes never rebuilds the pages panel. The page file and `loading.tsx` return `null`.
- The graph covers every app, so it is at `/graph`, outside this shell.
- `selectPageOnClick` handles a plain press on a page card and leaves Ctrl, ⌘ and middle clicks to the browser.

Data rules, for any screen:

- **Wait for data once.** `isLoading` and `isFetching` go up again on a write or a new visit, so gating a screen on them brings the skeleton back over rows it already has. Use `useSettled` (`src/hooks/use-settled.ts`), which means "has loaded at least once".
- **A screen you come back to is already there.** `useCachedQuery` remembers each query's last rows and shows them while the query runs again.
  - Use it for whatever decides what a screen first shows, except rows that seed an editor, which must be current.
  - Keep its parameters the same between visits. A clock time in them makes every visit a new query.
  - Don't keep the `WatchedQuery` alive instead: every screen ever visited would go on querying.
  - `useCurrentUserId` is remembered too (`cachedUserIdOrNull`), so a screen can query on its first render.
  - `clearRememberedQueries()` runs on a local reset, on sign-out and when a note is locked.
- **Open a note through `dispatchOpenEntity("note", id)` or `useNotesNavigation`.** They call `preloadNote()`, which reads the note before the screen changes (300ms at most). A plain link shows an empty page first.
- **One query for a list, not one per row.** Read tags with `useEntityTags(ids)` and pictures with `useEntityImages(ids)` in the list, and hand each card its own.
- **A page's preview costs a block read.** `useAllNotePages` leaves it out; `useAllNotePagesWithPreview(enabled)` has it, for lists that open on demand.

The list:

- `NotesListBar` (search or create, and tags with counts) sits over `NotesOverview` (favorites and recent notes). `ViewSwitch` picks rows, gallery or timeline.
- **A tag narrows whatever shows**, All notes or All folders at any depth, and stays chosen from one to the other. SQLite does it (`use-notes.ts`): `useNoteTags(place)` counts the tags of a folder and all in it, `useRecentNotePages` and `useFavoriteNotePages` take the tag so their limit counts only notes that have it, and `useTaggedNotePages` gives All folders its notes. Don't filter a loaded list by tag.
- "New note" opens `NotesPageSearchPopup` with `purpose="new"`: creating comes before the matches, and "Start without a title" makes an untitled note.
- A note made with a folder open goes in that folder.

Folders, `src/components/notes/folders/*`:

- A note is in one folder or none (`pages.folder_id`), and folders nest (`folders.parent_id`), 5 levels at most (`MAX_FOLDER_LEVELS`).
- `NotesViews` switches between All notes and All folders. `FolderBar`, over All notes, has a chip for each top folder with a count of every note further in; it opens the folder in All folders, as the pages panel does.
- `FolderManager` is All folders, with `FolderPath` over an open folder. That and an open note's path are both a `PathLine`: one line, names in full, scrolled sideways.
  - Tree shows every folder below the open one, with an arrow for each one's notes. Cards shows one level at a time.
  - Select, or a long press on a phone, picks folders and notes. What is inside a picked folder goes along with it. With a tag chosen, All picks only the notes that have it. The bar at the foot has Edit (one folder), Move and Delete.
  - `moveItems` moves all of them or none. `deleteItems` (`delete-items.ts`) keeps what a folder holds or sends its notes to Trash too; the screen asks which. Both have Undo.
- `FolderPicker` is the one way to choose a folder. `folder-drag.ts` lets a mouse drop notes and folders on folders.
- `FolderEditor` adds, renames, recolors, moves and deletes. Deleting keeps the notes, moves inner folders up one level, and has Undo.
- Two devices can move folders into each other. `buildFolderTree` cuts the loop at the same folder everywhere and shows a folder with a missing parent at the top.

An open note:

- `NotePageShell` holds the note's drafts and actions and reports them as a `NotePageShellHandle`; `NotesWorkspace` draws the bars from it.
- `NotesEditorContent` stacks the banner, `NoteHead`, the properties, the editor and `NoteFoot`. It waits for all the note's data, then shows everything at once.
- `NoteBars.tsx` has `NoteDesktopBar`, `NotePhoneBar`, and `NoteTools`, the phone's toolbar above the keyboard. Its one format button (`TextColorButton` with `format`) holds bold, italic, headings and the rest over the colors, and stays open between presses of those. A read-only note has only Allow editing there.
- The note menu: Find in note, Fold all, Font and size, Make read-only, Log an event, Move to folder, the lock items, Copy as, Share, Shortcuts, Delete note. On a phone the rest of the app is under Go to.
- `NotesPagesPanel.tsx`: search, favorites, recently opened, folders and tags. A column on a desktop, `NotesPagesDrawer` on a phone.
- `NoteOutline.tsx`: the headings, in the margin where there is room, otherwise in a sheet.
- `NoteSectionBar.tsx`: the heading being read, pinned over the text.
- `NoteFoot.tsx`: Linked from beside `LocalGraphPanel`, Mentioned, Files, Logged here, then the dates and counts.
- `NotesPageBreadcrumb.tsx`: the path above a note. `useNotesNavigation.ts` builds it, and going to a page already on it shortens it.
- `PagePeekPopover.tsx`: a preview of a linked page, on hover or a tap.

Locked notes, `src/components/notes/locked/*` and `use-locked-note.ts`:

- `pages.properties.encrypted` marks one. (`locked` means only read-only.) Its text, private properties and list of files are one encrypted row in `encrypted_items`.
- The title, icon, tags, folder, favorite, font, size and dates stay readable. A new page property is private unless `content.ts` lists it as visible.
- `LockedNoteGate` stands in until the keys are open. "Forgot password?" deletes every note no open key can read, then the keys.
- **Anything new that writes to an open note must go through `NoteStoreContext`** (`src/lib/notes/note-store.ts`), the editor's `save`, or its file keeper. They send a locked note's writes to `LockedNote`; a direct write stores plain text.
- Each save adds a row and deletes those it was read from. Two devices saving at once leave two rows, and the next read joins their texts.
- Plain blocks, properties or files that an older Dash wrote on a locked page move in when it opens.
- Locking also clears the note from the upload queue, the refused uploads, the search index and the database file's free space. `clear-copies.ts` does the last two on other devices, and removes the note's old files an hour later.

The editor:

- The whole page is **one ProseMirror document**, a `block` node per row of `blocks`, so split, merge, indent, selection and undo are the editor's own.
- `SingleBlockEditor.tsx` + `useSingleBlockEditor.ts` mount it, own saving, and send Enter, Tab, Backspace and Delete through `handleKeyDown` so blocks come before plugins. Typing with a whole block selected starts a line under it.
- `block-persister.ts` saves 2s after the last key, 10s at most while typing goes on. It writes only what changed, tries a failed save again, and merges changes from other devices without touching the undo history. `deleteWhenEmpty` removes an emptied page, for the journal.
- `FlushOnHide` calls `flushAllBlockDocumentPersisters()` when the app is hidden or closed.
- `blockNodeViewDom.ts` draws each block in plain DOM, with its grip and fold mark. **Don't use a React node view per block**; it is slow at 100 blocks. `globals.css` spaces blocks by `data-kind` alone, so a new block that draws a box needs no margin.
- `NoteBlockEditorExtensions.ts`, `NoteBlockEditorMath.ts`, `NoteBlockEditorCode.ts`, `NoteBlockEditorColor.ts`, `NoteBlockEditorInk.ts` and `NoteBlockEditorSlash.ts` hold the nodes, marks, typing rules and slash commands.
- **Store a new node or mark so an older Dash can still read the block**, as text color, callouts and tasks do. One it doesn't know makes it show the whole note empty.
- `taskLine` is one checkbox line and its own block. `queryBlock` draws `QueryBlockView`.

The editor's menus are one shared overlay each, placed by `menu-position.tsx` and styled by `EDITOR_MENU_*`:

- `BlockMenuLayer`: the grip's menu. `BlockContextMenu.tsx` draws it from `block-context-menu-options.ts`. A move that can't be made stays greyed in place.
- `SlashMenuLayer`: opens on a typed `/` that starts a line or follows a space, in text, headings and checkboxes. In a table cell or a quote it offers dates only. Escape keeps it shut for that `/`.
- `RefMenuLayer`: the `[[` search over every kind, also used by `RefField`. It inserts an `entityRef` chip.
- `TableToolbarLayer`: adds or deletes a row or column, from a button in the row being edited.
- `TextToolbarLayer`: opens over words selected with a mouse or pen, in notes and journal entries. It has bold, italic, strikethrough, code, color, both kinds of link, clear formatting, and the line's kind. It stays open between presses. Not for touch, in code, or in a read-only note.
- `LinkMenuLayer`: a link doesn't open when pressed. This bar beside it opens, copies, edits or unlinks. It skips link cards, which have their own menu.

What the editor does:

- **A line beside a block that isn't text** (code, a table, a picture, a colored block), since Enter stays inside one:
  - The block menu's Add above and Add below work on any block.
  - A "+" shows in the gap under such a block on hover or a tap, and over the first one.
  - `LastLine.tsx` puts "Add a line" under a note that ends in one.
  - Ctrl+Enter adds a line below; with Shift, above. The down arrow at the end of a note that ends in one adds a line too, and the up arrow at the start (`arrowOut`).
  - Enter on an empty colored line turns it plain, as it does an empty checkbox.
- **Style:** the block menu's Style gives a block a color or a callout, never both (`setBlockStyle`). The colors are `INK_COLORS`, each with one `--ink` and `--mark` in `globals.css`. A to-do or code takes a color only.
- **Text color and highlight:** `TextColorButton` colors the chosen words, or what is typed next. A row keeps its text plain and lists the colored parts in an `ink` attribute. An unknown mark would make an older Dash show the note empty; it ignores an attribute.
- **Callouts:** note, tip, important and warning. Each is a quote with a `callout` attribute, so an older Dash shows a quote. In Markdown they are GitHub's alerts.
- **Folding:** a heading folds the blocks up to the next one as high; any block folds what is nested in it. It is kept in `localStorage` and never syncs. A fold opens when the caret, find or the outline goes into it.
- **Find in note:** the note menu or Ctrl+F. Case and accents don't matter, and a chip or card matches by its words.
- **Read-only:** `locked` in the page's properties, so it syncs. `read-only.ts` refuses any write past it. Give a control inside a block that edits it the class `note-edit-only`, which hides it. A task shown in the note can still be ticked.
- **Tasks:** `/task` makes or takes a task and shows its own `TaskCard` (`EntityEmbedNode.tsx`). The row holds a link to the task and `embed: "task"`, so an older Dash shows the link. Deleting the block leaves the task.
- **Bookmarks:** `/embed` makes or takes a bookmark and shows its own `BookmarkCard`, stored the same way (`entity-embed.ts`), with the address too. Pressing it opens its saved text; Back returns to the same place in the note.
  - `bookmarkForNote` uses the bookmark that has the address, if there is one. A new one counts as read, so notes don't fill the list of what is still to read.
  - Without its bookmark, the card is a link to the page.
  - **A locked note keeps a link card instead** (below), since bookmarks aren't encrypted.
- **Queries:** `QueryBlockView.tsx`, `QueryBlockFilters.tsx`, `QueryBlockCells.tsx`, `QueryBlockMenu.tsx`. A filter with no value is skipped, and numbers compare as numbers.
- **Mentions:** `NoteMentions.tsx` lists lines elsewhere that name this note without a link: whole words, outside links and code, titles of three letters or more. One press links it, unless that note is read-only. `useUnlinkedMentions` asks the search index which notes have the words, adds those it hasn't read yet (`CHANGED_NOTES_SQL`), and checks the title in JS. It reads every block while the index isn't ready, or for a title with no plain word, such as one in Japanese.
- **Markdown:** headings, quotes, code, dividers, checkboxes, images, math and `!color` can be typed. Tables, callouts, queries, cards and tasks come from the slash menu. "Shortcuts" in the note menu lists them (`MarkdownCheatsheetDialog.tsx`).
- **Dates:** `{May 2, 2025}`, `/today`, `/tomorrow` and `/date` put in a chip. Date chips, reference chips and inline math are `selectable: false`, since the next letter typed would replace a selected one.
- **Cards and the keyboard:** a press on a query or any card never focuses the note, so only a field in it brings up a phone's keyboard.
- **Icons:** pages, properties and highlights take a Fluent Emoji by name, or any emoji character.
  - Each is its own file in `public/icons/emoji` (`bun run generate:icons`), kept by the service worker once used.
  - The picker shows dozens at once, so it takes its pictures from one file per category in `public/icons/emoji/sets`, loaded as you scroll near them. Skin tones are in none of them: those, and any icon whose set fails to load, use their own file.
  - `SpriteIcon` gives its `<img>` an `onLoad`. Without one, React holds a change of screen for up to 0.8s until new images load.
  - `findIcons` (`IconPickerPanel.tsx`) searches names, then related words. Skin tones show only when asked for ("waving hand dark").

Images, `image-insert.ts` / `image-adopt.ts` / `NoteImageView.tsx`:

- An `image` node holds an `attachmentId`, or a plain address in `src` until it is stored. **Never write a blob URL into it**: that works only in this session on this device.
- `insertImageFiles` is the one path for paste, drop and `/image`. It makes the block id first, keeps the bytes under it, inserts the block, saves, and only then writes the file's row (see [File attachments](#file-attachments)). One picture is one block.
- `ImageAdopt` later finds pictures that still point at a web address and stores a copy. It covers typed, pasted and copied images alike, does nothing offline, and keeps the address when a fetch fails.
- **Both remove a stored file that nothing ends up using.** Nothing else would.
- `file-keeper.ts` decides where the files go, so a locked note encrypts them.

Link cards, `src/lib/notes/link-embed.ts` / `link-embed-insert.ts` / `LinkEmbedNode.tsx`:

- These are the cards of locked notes, and those made before `/embed` made bookmarks. "Make it a bookmark" in the menu turns one of the latter into a bookmark, with its title and picture. Pasting an address makes a plain link.
- The node's attrs are the card, **read once and never again**, so it looks the same offline and a year later. Any lookup may fail; the address alone is enough.
- Details come from `/api/bookmark-metadata` and the picture from `fetchPreviewImage`, stored in the same order as an inline image.
- Pressing a card opens the page. Its menu has Copy link, Edit, Make it a bookmark and Delete.
- In Edit, a new title is only a label. A new address reads everything again and keeps only a title you typed (`mergeLinkEmbedEdit`, `refetchLinkEmbed`). Saving leaves the block with just the picture it shows (`keepOnlyBlockAttachment`).
- A card is its address in plain text and `[title](url)` in Markdown. Its title and description are searchable.

Page banner, `src/lib/notes/banner.ts` / `NotePageBanner.tsx`:

- The picture is a page-owned attachment. The page's properties hold its id (`banner`) and its vertical crop in percent (`bannerAlign`, absent when centred).
- `NotePageBanner` draws it with its controls. `AddBannerChip` is offered in the heading when there is none.
- **Replacing** a banner deletes the old picture by id, unless the same one is chosen again (`bannerImageToDiscard`). **Removing** it only clears the property; the file stays in Files.
- The gallery shows it as a strip (`CardBanner` in `overview-views.tsx`), which is there only for a page with a banner and holds its space while it loads.

The graph, `src/components/notes/graph/*`:

- `src/lib/notes/graph.ts`: pure helpers (`buildGraph`, `neighborhood`, `findNodes`)
- `src/hooks/use-note-graph.ts`: one node per linked note, task, bookmark, quote, event or day. Unlinked items gather in one cluster per kind. Notes take their first tag's color, the rest their app's
- `useGraphLayout`: places items with `d3-force` in short slices, draws nothing until it is done, and keeps the places while the app is open, so the graph never moves by itself
- `NotesGraphCanvas`: the SVG. Pan and pinch write to the page directly; React follows only to choose icons and names (`pickLabels`). A mouse drags a node, a finger always pans
- A tap lights an item and its links and shows `GraphCard`. Open, or a second tap, goes to it
- `NotesGraphView` holds find, the filters and the chosen item until the app closes. `GraphControls` is its row of controls, with `GraphKey`, the key that also filters; a phone keeps them in a sheet
- `LocalGraphPanel` is the small graph at a note's foot and in each card's `LinkedFrom`. It draws nothing for an item with no links

Markdown and Logseq import, `src/lib/notes/import/*` / `ImportLogseqDialog.tsx`:

- It opens from **Settings → Data**, takes a folder, a zip (`unzip.ts`) or single files, and can't be closed while writing. Steps: pick, reading, summary, writing, done.
- **The scan is a real dry run** (`scan-import.ts`). Every file is parsed first, so the counts and statuses are facts. Logseq's own folder is skipped, except its day format.
- **The defaults lose nothing.** A property on three or more notes becomes a property, a rarer one is written in the text. `tags::` always become tags, a `#hashtag` from two notes on. New tag names are hyphenated, because `tag:` search stops at a space.
- **Ids and titles are settled before the first write**, so links are right at once. An id comes from the file's path, so a cut-off import can be finished. Links to notes that never came turn back into `[[text]]`.
- **Files are written 20 at a time**, since every list reads again after each write. A failed group is written again file by file. `properties.kind` must stay absent on notes.
- **Journal files go into their day**, under what is there. The page keeps `importedBlocks`, so an undo takes out only those lines and leaves any changed since.
- **Pictures** come from the chosen files, or from the web when "Save web pictures" is on. One that can't be fetched keeps its address for `ImageAdopt`; one missing from the files becomes "Missing picture: name".
- **Banners** become page banners with their crop. A missing one counts as a missing picture in the summary, and the note arrives without it.
- `undoImportBatch` moves the notes to the Trash and takes the lines out of the journal, in one write. It works from `importedBatch` on each page.
- Dropping a `.md` file on an open note puts its text there.

Copying a note:

- `exportNote` (`note-export.ts`) writes text or Markdown from the live editor. `pictureOfNote` (`note-image.ts`) draws an image with `html-to-image`.
- **Give any new control on the note page the class `not-in-picture`**, or it shows in the image. A very long note is refused.

Conventions:

- Keep `NotesWorkspace.tsx` as the one that wires the screen together, and put new parts and hooks beside it in `src/components/notes/page/`.
- Keep editor helpers with the editor.
- An attachment belongs to a page or a block, never both.

### Custom Page Properties

- **Definitions** are in `property_definitions`, shared by all notes: a name, a type and settings such as an icon or a select's options.
- **Values** are in `pages.properties.custom` as `{ [definitionId]: value }`.
- **Types:** text, number, date, select, checkbox, url.
- **On a note:** `NotePageProperties.tsx`, a folded section with its count. A value is typed where it is read (`TypedValue`). Its fields exist only while it is open. Taking one off shows an Undo toast.
- **Managing them:** `ManagePropertiesDialog.tsx` makes, renames and deletes them, and edits icons and options. Each says how many notes have it (`PROPERTY_USES_QUERY`). It opens from the notes list, or from a note with the `note` prop, where each row also has Add and a new property goes on the note at once.
- **Code:** `src/lib/notes/properties.ts` writes definitions and reads values; `src/hooks/use-property-definitions.ts` reads them live.

## Dashboard Structure

The home route (`src/app/page.tsx`) is the dashboard and the app's `start_url`. The app always opens here; no route is restored.

- **Layout:** `DashFrame` is one scroll at every width: the hero, then the sections.
  - The hero is at least as tall as the screen, so no section shows until you scroll. The arrow at its foot scrolls to them.
  - On a phone the sections are panels in their apps' tints that slide up over the hero. From `sm` they are plain cards in a 760px column.
- **Order:** quote, bookmark to revisit, today's tasks, today's hours, journal. Each is a `DashSection`, whose content enters through `motion/Reveal`.
- **Ring:** `DayRing` draws today's 24 hours, noon at the top and midnight at the bottom. Each run of hours has its activity's color; empty hours are plain grey. It is for reading only: hours are painted on the Day page and in Tracker.
- **Today's hours:** `useTodayHours` (`useTimeGrid` + `summarizeDay`) feeds the ring and `TodayTracking`.
- **Mood:** `MoodPicker` always shows; with no moods yet it is a link to set them up. Late at night it asks about yesterday until yesterday is rated.
- **Nudge:** `useHeroAction` gathers signals and the pure `chooseHeroAction` (`src/lib/dashboard/hero-action.ts`) picks one action.
  - Signals: pending, overdue and due-today tasks, whether this hour or the one before was logged, whether mood was rated, and whether today's journal page exists.
  - `HeroAction` shows it: a task opens its popup, plan scrolls to `#today-tasks`, track goes to `/tracker/week`, journal scrolls to `#journal`.
  - When the pick is the mood, the mood row is the nudge and no second one shows. Until every signal is in, `MoodBones` holds the space.
- **Today's tasks:** `TodayTasks` lists up to five overdue or due tasks, then counts the rest. It completes one with `useCompleteTask` (see [Tasks](#tasks-app-structure)).
- **Search and capture:** the search field opens search (`useCommandPalette()`, or ⌘/Ctrl+K anywhere). Capture opens `QuickCapture` (or ⌘/Ctrl+I). On a phone the top row holds Capture, Settings and the More menu.

## First Run And The Guide

Someone new gets three things, each leading to the next.

- **The welcome** (`src/components/welcome/Welcome.tsx`) takes the whole home screen: a page for each app in its color, one for days, one for tags and the graph, and one for capture, then the starter activities and moods, then light or dark. A page is a picture that moves in, a title and one line saying how things get in. It asks for no permission.
  - `useFirstRun` (`src/hooks/use-first-run.ts`) decides what `/` shows. Only a database with nothing in it is welcomed, so an update and a second device are not. It asks only after the first sync: before that, an empty database says nothing. `BrandLoader` shows till then, or for 8 seconds at most, then the dashboard.
  - `first-run` in `localStorage` holds the stage: nothing, `starting`, then `done`.
  - The starter set is added at the end: activities and moods (`addStarters`), then examples (`addExamples`). Turning it down also stops `StarterOffer` from asking.
  - Escape, the left arrow key and a swipe go to the page before.
- **Get started** (`src/components/dashboard/GetStarted.tsx`) is the first section on Dash while the stage is `starting`, and the hero's nudge points to it. It has one thing to try in each app, a tag and a link. A step ticks when its rows exist, wherever they were made; nothing stores a tick, and examples don't count. It stays until it is hidden.
- **The examples** (`src/lib/shared/starter-set.ts`) are a few tasks, bookmarks and quotes, an event and a note, under one tag. The note (`starter-note.ts`) has one of most things a note can hold; `starter-note.dom.test.ts` checks it against the editor's schema. They hold no hours or moods, and the event has no schedule, which would make tasks of its own.
  - Everything Dash makes itself has an id with a fixed ending (`src/lib/shared/starter-id.ts`), so it can be found on any device with no list kept. Use `starterId()` for anything added to the set.
  - `removeStarterSet` deletes it all for good, from Settings → Data or the Get started list. It keeps an activity with hours, and the moods once a day is rated. What was added to an example goes with it: subtasks, lines, files, a bookmark's saved page.
- **The guide** (`/guide`, words in `src/lib/shared/guide.ts`) has a part for each app: what it is for, how to put things in, and what it works with. More opens it at the app you are in (`/guide#tasks`), and search lists it. When a feature changes, change its words here too.

The pictures (`src/components/welcome/Pictures.tsx`) are shared by the welcome and the guide. Each starts moving when `arrived` turns true, and holds still under reduced motion. Use invented data in them.

## Tasks App Structure

The route is `src/app/tasks/page.tsx`. It runs the list and tag queries on local SQLite, holds the state, priority and tag filters and the paging, and keeps draft tasks in memory until they are saved.

**Order.** `?sort=` and `?reverse=1` choose it: due date, priority, date added or title (`buildTaskOrderBy` in `src/lib/tasks/tasks.ts`).

- Each order ends in `id ASC`, so `LIMIT` paging can't skip or repeat a row.
- Tasks with no date stay last either way. One with no priority sorts as medium, which it shows as.
- An unknown value means `due`. Changing the order or a filter resets the paging.
- There is no order by completion: pending tasks have no `completed_at`, so the list would look shuffled.

**Groups** follow the order (`src/lib/tasks/task-groups.ts`):

- Due date: Overdue, Today, Upcoming, No date, only while just `pending` is on. Priority. Date added: Today, Last 7 days, Last 30 days, Older. Titles run in one list.
- The query ranks rows inside each group with a window function, so each group pages on its own (`GROUP_PAGE_SIZE`, `LoadMoreSentinel`) and still has its full count. The local day is the boundary.
- Groups stack on a phone and stand side by side from `sm`.

**Flat lists** use CSS columns (`columns-1 md:columns-2 xl:columns-3`).

- A sorted list reads down each column, as Tab and screen readers do.
- Bookmarks, quotes and events read left to right instead, in a grid of one-pixel rows (`PACKED_COLUMNS` and `PACKED_ROWS` in `motion/LeavingItems.tsx`). Each card spans its own measured height, so they still close up under each other. A card's number alone picks its column, so loading more never moves one across.
- `content-visibility: auto` starts at the seventh card; on cards already in view it delays the first paint.
- Drafts come first, so a new task is never below the fold.

**Empty lists.** With no tasks at all, `EmptyState` offers New task; with none that match, Clear filters.

- The count behind that includes trashed rows, so an account with everything in the trash is not "empty".
- Clear filters shows *all* states, not `pending`, which could be empty too.

**Tag filters differ by app:** Tasks and Events need every selected tag, Bookmarks any of them.

Components:

- `src/components/tasks/TaskFilterBar.tsx`: the filter row. State, priority and tag pills scroll, active ones first; the tag filter (`TagFilterButton`, with a count) and the sort menu stay pinned at the right. It holds no state: the page passes every value and setter.
  - `.pill-scroller` fades the pills at an edge only while there is more to scroll to, the one cue that the row scrolls. `useScrollAffordance` sets `more-start` and `more-end` for it.
- `src/components/shell/SortMenu.tsx`, shared with Bookmarks: a button with the order's name (a short one on a phone) and arrows for its direction, over a menu of the orders it is given (`SortOption`), here `TASK_SORT_OPTIONS`. The last row, Reverse, turns the order around. An order without an icon fails to compile.
- `src/components/tasks/TaskCard.tsx`: edits a task in place: title, priority, due date, tags, state and subtasks. Saves merge through `debouncedUpdate()`; deletes and subtasks show at once. Under the title is one row that never wraps: date, badge, tags, then actions. Tags with no room are hidden, and the tag button counts them. A narrow desktop column shows the date or the badge, not both (`@container/card`). Adding a link or a subtask is in the menu; a link, once added, shows as its site icon in the row. The link and the reminders open between the card's head and its subtasks (`LinkPanel`, `RemindPanel`).
  - Subtask progress is a bar in segments with "N of M". Finished subtasks fold behind a toggle; a trashed card shows them all.
  - A draft is saved through `createTask()` (`src/lib/tasks/create-task.ts`), the path capture, `/share` and events also use. If that fails, the draft and its text stay on screen with the error.
  - An unfinished draft's text is kept on the device and comes back if Dash was closed mid-way (`src/lib/shared/draft.ts`).
- **A due date can hold a time** (`dueTime`, `withDueTime` in `src/lib/tasks/due-time.ts`), set in `DueTimeRow` under the calendar. It is in the same `due_date` column, marked by one second past the minute, so it needs no column of its own, and a plain day or the moment a task was made never reads as one. Only the Android app reminds at it; here it is shown.
- **Reminders ahead of the due date** (`RemindButton`, a bell beside the priority, with the next day next to it) are a `RemindPlan`: the days before of the first one, the days between (0 for once), and a clock time. They end the day before it is due. Only the Android app rings them; here they are set and shown. Only a task has them; an event holds a plan for the tasks it makes.
  - `remind-plan.ts` has the rules, pure. `task-reminders.ts` saves a plan as a `reminder` block on a hidden system page (`kind: "reminder"`, key `"log"`), with the task as `subjectId`, so `tasks` needs no column. Its id is made from the task's. It goes with the task, in `deleteSubjectOccurrences`.
  - A new task passes its plan to `createTask()` as `remind`.
- `src/components/tasks/TaskMetadataEditor.tsx`: the due-date picker and due badge, used by the task card and the capture form. Both hide its tag picker (`showTags={false}`) and place tags themselves.

**Completing a task** goes through `trackTaskCompletion` (`src/lib/tasks/undo-state.ts`), from the circle or a swipe to the right on a phone (`useSwipeAction`). Outside the Tasks page use `useCompleteTask` (`src/hooks/use-complete-task.ts`), which also completes the subtasks and shows the toast.

- The caller records the task and subtasks first (`recordTaskState`); Undo writes those rows back.
- A task whose title links an event logs that event (`logLinkedEvents`). Undo removes the log.
- Undo also takes back what the scheduler did (`trackCompletionLog` in `src/lib/events/materialize.ts`): the event log, and the next task if one was made. If you have changed that next task, both stay.
- Completing a subtask, or reopening a task, shows no toast.
- Completing or reopening writes the state and `completed_at` together (`setTaskState` in `src/lib/tasks/tasks.ts`), so the task shows on its day. Undo (`restoreTaskStates`) and the trash layer write their own.

**Loading:** `src/app/tasks/loading.tsx` covers navigation. `TasksFilterRowSkeleton` and `TasksContentSkeleton` (`TasksPageSkeleton.tsx`) cover the first query, under the real header.

## Tracker App Structure

**Routing.** The views are `/tracker/week`, `/tracker/activity` and `/tracker/mood`; `/tracker` redirects to the week. The `[view]` page and `loading.tsx` return `null`: `src/app/tracker/layout.tsx` mounts `src/components/tracker/TrackerWorkspace.tsx`, so changing views never unmounts it or shows a route skeleton.

- It reads the view from `usePathname()` and pushes the sibling path. A `pendingView` guard makes the tab switch at once.
- **Each view is built on its first visit, then kept mounted and hidden.** Unmounting a year view would drop its queries and show a skeleton on every return.
- A hidden view must be told it is hidden. On a phone the year views draw their floating flag and Insights buttons in `<body>`, so they take an `active` prop.
- A view slides in from the side its tab is on.

**Starting out.** Activities and moods start empty. The [welcome](#first-run-and-the-guide) offers a set first. `StarterOffer` offers a set on the week view until there are some or it is declined, and Settings can add it at any time. Both call `addStarters` (`src/lib/tracker/starters.ts`), which skips names and values in use. Nothing is offered before the first sync.

**`src/hooks/use-time-grid.ts`** owns the grid for *any* set of days, so the week and the Day page share one implementation: activity types, `time_logs`, `daily_ratings`, the optimistic overlay and both writers. `setCell` says "this hour becomes that activity, or nothing". The brush stays with each screen.

**Undo and redo** (`src/hooks/use-grid-history.ts`): both screens paint through `useGridHistory(grid)`, which keeps the last 100 steps while the screen is open.

- A step is one stroke (`onStroke` marks its start), one mood, or one filled year.
- Undoing a step from another week goes there. The Day page starts afresh for each day.
- `UndoButton` draws both buttons: beside the week's pill on a phone, only when they have something to do, and in the tab row on a desktop. `useUndoKeys` adds Ctrl/Cmd+Z, Shift+Z and Y outside text fields.

**Fill a year** (`FillYearDialog`, `src/lib/tracker/fill-year.ts`) tracks the same hours of one activity, sleep unless changed, from 1 January to 31 December, days to come included. It fills only empty hours, in one transaction, and makes a sleep activity if there is none. It opens from the header, or the More menu on a phone.

**A day has two keys, and only `src/lib/tracker/day-keys.ts` may make them.**

- `time_logs.start_timestamp` is UTC-naive: local clock time stored as if it were UTC. Its day is the *UTC* date (`utcDateKey`, `utcDayBounds`).
- `daily_ratings.rating_date`, the journal key and every other app's times use the *local* day (`localDateKey`, `localDayBounds`).
- Keep `getUTCHours()` and the like out of other files, so this storage can be changed in one place.
- To turn a key into a Date use `localDayFromKey`. `new Date("yyyy-MM-dd")` reads it as UTC.

**`src/lib/tracker/day-summary.ts`** adds up one day's cells by activity, busiest first, for the year views' popovers, the Day page and the dashboard.

Components:

- `src/components/tracker/ActivityToolbar.tsx`: the brushes, an eraser then a pill per activity. `phoneRows` sets one or two rows on a phone; `splitPillRows` balances the two by width.
- `src/components/tracker/TimeGrid.tsx`: the hours of one day or several, every hour numbered.
  - `day-halves`: one day, its morning beside its afternoon, an hour to a row.
  - `week-columns`: the week on a phone, one day wide and paintable, the rest slim until tapped. The days' names stay in view under the brushes.
  - `day-strips`: the week from `sm`, a strip per day with its hours across.
  - Neighbouring hours of one activity draw as one labelled block (`joinHours`, `src/lib/tracker/hour-runs.ts`). On a strip, a block of one or two hours shows its whole name above it on hover, key focus or tap (`BlockTag`).
  - The day tile holds the mood picker when `ratings` is passed. The day's name opens `/day/<key>`.
- `src/hooks/use-hour-painting.ts`: turns a drag, tap or key press into an `onPaint` for each hour. The first hour decides whether the stroke fills or clears, and hours a fast drag jumped are filled in. With no brush, touch scrolls the page. Arrow keys, Home and End move between hours.
- `src/components/tracker/WeekGridFrame.tsx`: holds the week's brushes over its hours. On a phone they stick to the top; `--week-sticky-top` places the days' names under them.
  - A sideways swipe on the grid, the cards or the journal changes the week (`useSwipe`). With a brush picked up, a day's paintable hours carry `data-no-swipe`, so a drag there paints.
- `src/components/tracker/WeekNavigator.tsx`: a step either side of the week, whose number and year are pickers. `pill` is the phone's version, above the app bar.
- `src/components/tracker/YearActivityGrid.tsx`: the year of hours, a canvas of 24 hours by 365 days. On a phone it runs edge to edge and scrolls with the page; wider, it scrolls inside a frame.
  - From `lg`, `ActivityYearInsights` stands beside it: total hours, a ranked list of activities, and sleep per night. Pressing one shows its trend, weekday pattern and streaks. Below `lg` it opens in a dialog from Insights.
  - Its numbers come from the pure functions in `src/lib/tracker/year-insights.ts`.
- `src/components/tracker/YearRatingGrid.tsx`: the year of moods, twelve month cards. A mood's pill dims every other day. Insights opens `MoodYearInsights`: the average, days per mood and a weekly rhythm.
- `src/components/tracker/YearViewControls.tsx`: the highlights flag and Insights, side by side from `sm`, floating above the app bar on a phone.
- `src/components/tracker/ManageActivitiesDialog.tsx` and `ManageMoodsDialog.tsx`: the Activities and Moods dialogs, on the [shared dialog](#shared-named-color-crud-pattern).
- `src/components/tracker/widgets/*`: the week's cards. From `lg` they stand left of the journal, which sticks; narrower, all is one column.
  - What counts as productive, passive or sleep comes from each activity's `category` (`productive | neutral | rest | sleep`), never from its name.
  - The cards stay mounted from week to week. A pick is kept as a day or a name and looked up on each render; one with nothing to show counts as none.

**Loading:** the workspace shows `WeekViewSkeleton` while `grid.isLoading`. `TimeGridSkeleton.tsx` and `YearGridSkeletons.tsx` hold the other shapes, shared with `AppBootSkeleton` on a cold start.

### The Day surface

`src/app/day/[date]/page.tsx` serves `/day/<yyyy-MM-dd>`, and bare `/day` is today. It belongs to no app, so its `AppConfig` is in `src/lib/shared/destinations.ts`; its accent is green. `src/components/day/DaySurface.tsx` shows what happened that day across every app, in this order:

- **Date header:** the weekday opens a calendar. Beside it: Today, the highlight flag, and the arrows.
- **Highlights:** a banner each (see [Highlights](#highlights)).
- **Journal:** `DailyJournalEntry`. The page passes `hasEntry` from `useJournalEntryDays`, which looks for *blocks*, not the page: linking to a day creates its page, and that day is still unwritten.
- **On this day:** the same date in earlier years, newest first, with its highlights, mood and the start of its journal (`useOnThisDay`). Empty years are left out.
- **The day:** `MoodPicker`, the hours tracked, and one bar of the day's shares with the rest hatched.
- **Hours:** the week's `ActivityToolbar` and `TimeGrid`, given one day.
- **Tasks** due or completed, **Logged** (events), **Saved** (notes, bookmarks, quotes), and **Linked from** (`useBacklinks` on the day's journal page id).

Its lists are `EntityRow`s (`src/components/links/EntityRow.tsx`) in an `EntityList`. A row opens through `dispatchOpenEntity`, as an inline chip does; kinds that only navigate also pass `href`, so the row is a real link. Use these wherever kinds mix, and don't pick icons there.

**Reads** are in `src/hooks/use-day.ts`. All but the tracker's rows are real instants, so they use `localDayBounds`; the tracker's go through `useTimeGrid`. **Don't merge the sections into one timeline:** UTC-naive hours and real instants would sort wrongly by the viewer's offset.

**When something was finished or kept.** `updated_at` moves on any edit, so tasks have `completed_at`, and quotes and bookmarks have `addedAt`. Rows without `addedAt` fall back to `updated_at`, which is when they were kept if never edited (`useDayCaptures`).

**A day can be linked.** `[[Sep 15, 2026|day:<id>]]` is a reference like any other, so a day has backlinks and a place in the graph.

- Its id is that of the date's journal page, which `systemPageId` works out from the date. `systemPageKey` reads the date back, since the id is one-way.
- Inserting the reference creates that page, since an edge needs a real row. `DailyJournalEntry` keeps an empty day that something links to.
- A `{MMM d, yyyy}` chip links its day too. `reconcileEntityRefs` finds chips with `parseDateTokensInText` and writes the edge without creating the page, as it can run inside a transaction.
- Use `REF_KIND_ICON` and `REF_KIND_APP` where a day can appear, not ``getApp(`${kind}s`)``: a day has no app, and that lookup falls back to the first one without a warning.

**Typing a date** in ⌘K or the `[[` picker offers its day, whether or not anything is written there. Both use `parseDayQuery` (`date-tokens.ts`), which fills in this year and needs a month name or digits around a separator. Bare `new Date` would read "meeting notes 2026" as January.

**Dates on screen lead here:** a `{date}` chip (`DateTokenNode`), a day in either year view, the week journal's dates and an event log's date. A task's due chip does not; it opens the calendar to change the date.

**Movement:** previous and next slide the day's content; Today and the calendar don't. Moving between screens fades through `ScreenTransition` (`src/app/template.tsx`). Reduced motion turns both off.

**Titles:** a journal page's title has a `Journal · ` prefix. Build it with `journalPageTitle` (`src/hooks/use-journal.ts`) and take it off with `dayLabelFromPageTitle` (`src/lib/notes/system-pages.ts`), nowhere else.

**Loading:** the date and its buttons show at once; `DayBodySkeleton` (`src/components/skeletons/DayLoadingSkeleton.tsx`) stands under them until the whole day is read.

## Journal

One journal per day, shared by the dashboard, the Day page and the tracker's week.

- **Storage:** each day is a notes system page (`kind: "journal"`, keyed by `journalDayKey`), edited with `SingleBlockEditor`. It is hidden from `/notes`; in the graph a day shows only once something links to it or from it.
- **Lazy and self-cleaning:** `ensurePage` creates the page on the first keystroke and `deleteWhenEmpty` deletes it if the day is cleared.
- **Two editor profiles** share one list (`extensions-shared.ts`): `NOTE_EDITOR_EXTENSIONS` (`src/lib/notes/editor/extensions.ts`) adds syntax highlighting, folding, find and the read-only guard; `JOURNAL_EDITOR_EXTENSIONS` (`extensions-journal.ts`) shows code plain.
  - That keeps the highlighter (~86KB gzip) out of the tracker, so pass the list to `SingleBlockEditor` as a prop rather than importing it there.
  - **The journal profile keeps the whole schema.** A node type missing from it would make stored content unreadable.
- **`DailyJournalEntry`** is one day's editor. The caller passes `hasEntry` and `isLinked` from one query for all its days (`useJournalEntryDays`, `useLinkedTargets`), so no entry runs its own. An empty day shows a quiet prompt until opened.
- **Surfaces** (`src/components/journal/`, `src/components/dashboard/`): `DashboardJournal`, a Monday to Sunday strip over the chosen day, and `WeekJournalDiary`, a card with a row per day so far.
- **Built when needed:** `WeekJournalDiary` waits until it is within 900px of the screen, then builds one editor at a time while the browser is idle. Until then it shows placeholders of the real size.
- **In search:** only days with text are indexed, and without their date, or "mon" would find every Monday.

## Highlights

A highlight is one dated line for a day worth remembering. It is not an Events event, which recurs and has a history, nor a second journal.

- **Storage:** one notes system page (key `"year"`), one block per highlight, `content = { at, title, note, emoji }`.
  - Page, blocks and tag rows are all stored under `HIGHLIGHT_STORED_KIND`.
  - `at` is a local day (`yyyy-MM-dd`), so 18 April stays 18 April everywhere. `emoji` is a Fluent Emoji name or a raw emoji.
- **Tags are its only color:** rows in `entity_tags`, two at most (`MAX_HIGHLIGHT_TAGS`). The write path enforces that too.
- **Reads:** `useHighlights` runs one cached query for all of them plus one for their tag rows. `useHighlightsByYear`, `useHighlightDays` and `useDayHighlights` work in memory from that, which is fine up to about a thousand.
- **Marking:** the flag in the Day page's header opens `HighlightDialog` (title, day, icon, tags, note). It is filled once the day has one, with a count past one. The dialog also opens from a row or Mark today on `/year`, and from a pin in the year views.
- **Removing** is only on the Day page: the X on a banner, with an Undo that brings back its tags too.
- **In the week and the journals:** a marked day shows its tags' colors by its name in `TimeGrid`, and by its date in `WeekJournalDiary` and `DashboardJournal`. All three use `useHighlightsForDays(dayKeys)`, one query for the strip.
- **`/year`** lists every year down one page, newest first, each under month headings with a count.
  - The year's figure is a picker, arrows step between years, and a list of years stands at the side from `lg`. All of them, and `?year=`, scroll to a year.
  - A row opens that highlight's dialog; its tags link to their own pages.
- **Files:** `src/lib/highlights/highlights.ts`, `src/hooks/use-highlights.ts`, `src/components/day/HighlightDialog.tsx`, `src/app/year/page.tsx`. `yearApp` in `destinations.ts` gives the route its name and icon.

**Pins in the tracker's year views** (`YearHighlightPins`). A date shows nothing until the flag (`YearPinsToggle`, with the year's count) is pressed; then each marked day gets a bubble, which opens that highlight. `summarizeDayHighlights` gives both views the same words, icon and colors.

- Bubbles render first, and their *measured* sizes decide where they go, before the browser paints. An estimate would let two overlap.
- **Moods** (`layoutByDate`): pins stack in date order inside their month's card, in two columns when there are four or more and the card is wide enough.
  - A line joins each bubble to its date.
  - A stack taller than the days adds a spacer at the card's foot, only while pins show.
- **Activities** (`placePins`, `src/lib/highlights/pin-layout.ts`): a bubble sits level with its day's row, a few pixels from the left edge, with a small point instead of a line. It moves along the row to avoid another, and overlaps sooner than leave its date.
- Positions follow a `ResizeObserver`, not `requestAnimationFrame`, which never runs in a background tab.

## Shared Named-Color CRUD Pattern

The Activities and Moods dialogs wrap `src/components/ManageNamedColorItemsDialog.tsx`; if one breaks, start there. It owns:

- the create field and color picker
- rows that show a create or a new color at once, then match what was saved
- renaming, when given `onRename`
- a category menu per row, when given `categoryOptions` and `onUpdateCategory` (activities)
- the question before a delete

Tags have their own editor (see [Tags](#tags)).

## Tags

One `tags` table serves tasks, notes, bookmarks, events and highlights, so a new name or color shows everywhere at once. Tags are edited in one place, `/tags`.

- **Routes:** `src/app/tags/layout.tsx` mounts `TagsSurface` for `/tags` and `/tags/<id>`; both pages return `null`. The surface reads the tag from the address (`tagIdFromPath`), so moving between tags is instant and works offline. `/tags/_` stands in offline for a tag never opened before.
- **The index** (`TagsSurface`): every tag, fullest first, with a count and a bar split by kind. A desktop also lists the tags by name at the left (`TagsFrame`).
- **A tag's page** (`TagPage`): what carries it, grouped by kind, eight rows a group until "Show all". Kind pills show one kind; "Narrow to" keeps what also has a second tag. Both are in the address (`?kind=`, `?with=`), so Back undoes them.
- **Editing** (`TagEditor`): an existing tag saves as you go, a color at once and a name when the field is left. Two tags may share a name; the sheet says so. Delete asks nothing, because `restoreDeletedTag` brings back the tag and every link under the same ids.
- **Pills:** a `TagPill` is plain unless `linked`. `SelectedTagPills` links each to its tag's page; with `max` it doesn't, unless told to. Nothing inside `PlainTagPills` links.

**Membership** is `entity_tags(entity_id, entity_kind, tag_id)`, and nothing else: no item has a tag field of its own.

- **Write** only through `setEntityTags` (`src/lib/tags/entity-tags.ts`). It writes the difference under fixed ids, one change at a time per item, and moves the item's `updated_at` so search reads it again. `deleteEntityTags` cleans up when an item goes.
- **Read** tags with `useAllTags()` and an item's tags with `useEntityTags(ids)`; don't write the `SELECT` again. `useTaggedItems` backs the tag pages and `useEntitiesByTag` search's `tag:`.
- **Count** through the query builders in `src/lib/tags/tagged-items.ts`. A trashed item keeps its rows, so a bare count would be too high.
- **Change a tag** with `src/lib/tags/manage-tags.ts`: `renameTag`, `recolorTag`, `deleteTag`, `restoreDeletedTag`.
- **`createTag`** (`src/lib/tasks/tags.ts`) resolves once the row is written. A membership row that reaches the server before its tag is refused.

## Universal Capture

Three ways in:

- **PWA share target** (`src/app/share/page.tsx`): the manifest declares a GET `share_target` at `/share`, so a link or text shared to the installed app on Android opens `CaptureTriage mode="page"`. iOS Safari has no Web Share Target.
- **App shortcuts:** the manifest's `shortcuts`, on a long press of the app's icon. New task and New note open their list with `?new=1`, and Capture opens Dash with it (`useNewItemParam`). Track time opens the week.
- **Quick capture** (`src/components/capture/QuickCapture.tsx`): the dashboard's Capture button or ⌘/Ctrl+I (`CaptureProvider`; ignored while you type in a field).
  - One field over type pills (`CaptureTypes`: Task, Note, Quote, Link), in the color of the app the text will go to. The type is guessed until you pick one.
  - It opens with text left unsaved when Dash was last closed (`src/lib/shared/draft.ts`), or else what you copied, never over what you have typed.
  - Save, or ⌘/Ctrl+Enter, stores it. "Add details" opens `CaptureTriage` with the same text and type.

`src/components/capture/CaptureTriage.tsx` is the full form:

- `classifyShare` (`src/lib/shared/capture.ts`) picks the first target: a URL is a bookmark, short text a quote, prose a note.
- One set of fields (title, text, url, author, due date, tags) serves every target, so nothing is lost when you switch. A URL fetches its title and description from `/api/bookmark-metadata`.
- `buildCaptureInput` (`src/lib/shared/capture-actions.ts`) maps them to the target. The one url is a bookmark's address, a task's link, a quote's source, or a note's last line. It is pure so tests can catch a field going missing.

**Saving:** `QuickCapture` and `CaptureTriage` both save through `saveCapture` (same file), then show `CaptureSaved`: Open, Capture another, Done. `NewItemDialog` is the same form with `fixed` (one type, no pills) and `onSaved` (a toast instead). All writes are local, so it works offline. `src/proxy.ts` keeps `/share?...` through a sign-in with `sanitizeNextPath`.

**Sharing out:** `ShareItem` (`src/components/shell/`) is in the menus of quotes, bookmarks and notes. `shareText` (`src/lib/shared/share-out.ts`) opens the browser's list of apps; where there is none, the item isn't shown.

## Cross-App Links & References

Any item can link to any other with an inline `[[ ]]` chip. Links are rows in the `edges` table, which also holds notes' wikilinks.

- **Tokens** (`src/lib/links/tokens.ts`): `[[label|kind:id]]` links to an item by id and is what new links use. A bare `[[label]]` finds a page by title. `stripRefs(text)` gives the plain words wherever text shows without an editor; `parseRefSegments` splits text into words and chips.
- **Edges:** `source_block_id → target_id`, each a block, task or page id. `type` is `page_ref` (wikilink) or `ref` (by id); queries match both.
  - `source_block_id` has no foreign key, since a source may be a task. So deletes clean up edges in code: `deleteEntityEdges`, the block persister, `deleteNotePage`.
- **One writer:** `reconcileEntityRefs(sourceId, texts)` in `src/lib/links/links.ts` reads the tokens in a source's text and makes its edges match, one change at a time per source. Give each source one call site only.
  - **Subtasks count as their task:** the root task's id gets the links of its own title and every subtask's.
- **Writing links** (`src/components/links/`): `EntityRefNode` is the chip, an atom in Tiptap. `RefField` makes a plain field a one-line editor that holds chips, string in and string out, so the card keeps its own saving.
  - It is used for a task's title, its subtasks, a bookmark's note, a quote's text, an event's title and an event's "Tracks" field.
  - The `[[` picker is `RefMenuLayer`, over `useEntitySearch`.
- **Backlinks** (`src/hooks/use-links.ts`, `src/lib/links/resolve.ts`): `useBacklinks(id)` gives each inbound link as `{ kind, id, label }`, a note once however many blocks link.
  - `LinkedFrom`, on the task, bookmark and quote cards and an event's page, opens a list with the local graph.
  - A note's foot (`NoteFoot`) lists linking notes with the words around each link (`useLinkedNoteReferences`), then other apps' items.
- **Opening one:** a chip sends an event that `CommandPaletteProvider` handles. Notes and days navigate; the rest open in `EntityPopup`. That popup draws real cards, whose deletes need the Undo toast, so `ToastProvider` must wrap `CommandPaletteProvider` in `layout.tsx`.
- **Graph:** see the notes graph in [Notes App Structure](#notes-app-structure). **Tags** use a table of the same shape; see [Tags](#tags).

## Search

Full-text search runs on **SQLite FTS5** in the browser's own database. The code is in `src/lib/search/`, with the React side in `src/hooks/use-search-index.ts`.

**The index is a local cache that can be thrown away.** It never syncs and is not in `AppSchema`. A reset or the browser may wipe it, so every path must work with it empty or missing. Four tables:

- `search_index`: one row per item, `kind, entity_id` and the searched `title, body, aux`. It holds notes, top-level tasks, bookmarks, quotes, events, and days with a journal (kind `day`, with no title; `searchEntities` adds the date). Ranking weighs title over body over aux.
- `occurrence_index`: one row per logged occurrence, for the events Timeline only.
- `search_seen`: the `updated_at` each item had when it was indexed.
- `search_meta`: `schema_version`, `tag_names`, `backfill_done`, `backfill_cursor`.

**One reconciler keeps it up to date.** `search-index.ts` watches `pages`, `blocks`, `tasks` and `tags`, so local and synced changes both count. Each pass reads the items whose `updated_at` differs from the one in `search_seen`, then drops rows whose item is gone. Don't add calls on write or delete.

- **Differs, not newer:** an edit made offline on another device can sync late, with an older time than what is already here.
- **The one exception** is `forgetNoteText`, called when a note is locked. It indexes the note again without its text and runs FTS5's `optimize`, or the old words would stay in the database file.
- A note's text is worked out in JS (`derive-text.ts`), with each link reduced to its label. Changing that needs a higher `SCHEMA_VERSION`, so every device rebuilds.
- Any edit to a note must move its page's `updated_at` (`createNoteBlocks`, or the persister's `onPersisted`), or the change is missed.
- Rows store tag *names*. Renaming a tag touches no item, so `tag_names` keeps the names last read, and a changed one reads its items again.

**Building it** (`src/lib/powersync/db.ts`):

1. `initLocal` calls `ensureSearchIndex()`, which makes the tables, or clears them when `schema_version` is old.
2. `primeSearchIndexLocal()` starts the reconciler and builds at once from what is already on the device.
3. `buildSearchIndexAfterSync()` catches the rest after a first sync.

The build runs in batches and picks up where it stopped. `SearchIndexProgressBar` and the sync popover show how far it is.

**Asking it:** `searchEntities(query, { kinds?, limit?, perKind?, excludeId? })` in `query.ts`, with the pure parts in `match-query.ts`.

- `parseSearchQuery` reads a `kind:` filter, `"exact phrases"` and free words; words match by their start.
- One character uses `LIKE`. When nothing matches, `fuzzyMatchTitle` tries titles with a small typo.
- Hits carry marks around the matched words: split them with `toHighlightSegments` or drop them with `stripHighlight`.
- `searchOccurrences` (`occurrences.ts`) does the same for the Timeline, plus every entry of a thing whose name matches.

**Who uses it:** ⌘K (`CommandPaletteProvider`), the `[[` picker (`useEntitySearch`), the Bookmarks page (`useBookmarkSearch`) and the Timeline. Until `useSearchIndexReady()` is true each falls back to a simple match: SQL `LIKE` on Bookmarks, JS elsewhere. So search always works.

## Quotes App Structure

The route is `src/app/quotes/page.tsx`. Quotes are `quote` blocks on one hidden system page (`kind: "quote"`, key `"library"`), with `content = { text, author, link, favorite, addedAt }`.

- `src/lib/quotes/quotes.ts` creates, changes and deletes them; `updateQuote` takes only what changed. `src/hooks/use-quotes.ts` is the live query.
- `QuoteCard` is the card, newest first. It picks its background from the id, and its text size from the length (`look.ts`).
- `DashboardQuote` is the quote of the day, which favors favorites. It is the dashboard's section and, as `variant="hero"`, the `HeroPanel` on `/quotes`. `src/components/quotes/hero.ts` holds its height and `Drift` colors, shared with the skeleton.
- The source `link` is a `LinkButton` among the card's actions, shown once there is a link or one is being added, and a `LinkPanel` at the card's foot. The quote of the day links from its author line. The address can be searched.

## Bookmarks App Structure

The route is `src/app/bookmarks/page.tsx`. Bookmarks are `bookmark` blocks on one hidden system page (`kind: "bookmark"`, key `"library"`), with `url`, `title`, `note`, `favorite`, `unread`, `addedAt` and `sortedAt`.

- `src/lib/bookmarks/bookmarks.ts` creates, changes and deletes them; `src/hooks/use-bookmarks.ts` is the live query.
- `refreshBookmarkMetadata` (`src/lib/bookmarks/fetch-metadata.ts`) fetches the title through `/api/bookmark-metadata` and keeps the page's picture as an attachment, one per bookmark.
- `DashboardBookmarks` is the daily "Revisit", which favors unread ones: the dashboard's section and, as `variant="hero"`, the `HeroPanel` on `/bookmarks` (`src/components/bookmarks/hero.ts`).
- One field on the page both searches and adds a pasted link. A `TagFilterButton` stands beside it once a bookmark has a tag, and hides while a link is ready to add.

**A page's text** is kept with its bookmark, so it can be read offline and after the site is gone (`src/lib/bookmarks/article.ts`).

- It is one `article` block on a system page of its own (kind `article`, key `library`), with the bookmark as `parent_block_id`. Its id is made from the bookmark's (`articleId`), so two devices saving one page write one row.
- `saveArticle` fetches the page (`fetchPageHtml`, through `/api/bookmark-page`), takes the article out and saves it. Adding a bookmark or fetching its details again does this, and so does opening one with no text yet, or "Save offline" in its menu. "Save N offline", in the ⋮ menu on a phone and the header on a desktop, does it for all (`saveArticles`).
- `extract-article.ts` finds the article with Readability, then keeps only plain parts: headings, text, lists, quotes, code, and the addresses of pictures. `ArticleBody` draws those, so none of the page's HTML ever reaches Dash. Load it with `import()`; it is large.
- A page with no article is kept with 0 words, so it isn't asked for again. One that didn't answer keeps nothing. Text saved earlier is never replaced by nothing.
- Saving also touches the bookmark's `updated_at`: the search index then reads the text again, under the bookmark.
- Pictures are not kept. They load from the site when there is a connection.

**Reading** (`/read/[id]`, `ReaderSurface`): the text, "Mark as read" at its end, and "Save as quote" while words are selected. Such a quote keeps the bookmark's id (`bookmarkId`), which `linkQuote` turns into an edge along with the links in its words, so the bookmark and the graph show it. `BookmarkLink` sends a tap here when a bookmark has text, and to the site when it has none.

**Coming back** to the list, from an article say, finds it as it was: the search, the tags and what was at the top (`src/hooks/use-kept-on-back.ts`). A note keeps its place the same way. Every screen scrolls inside the same `<main>`, so without this it would open at the article's position. Opened any other way it starts afresh.

**Sorting** (`/bookmarks/sort`, `SortSurface`): one bookmark at a time, from the unread ones or one tag. It opens from the same place. Swipe right to keep and left to drop, or use the buttons or arrow keys. A tap on the card opens the bookmark. A bookmark kept or marked read gets `sortedAt` and doesn't come up again. Undo goes back through everything done since the screen opened.

**The order** is in a menu beside the list's heading (`SortMenu`), remembered per device (`useBookmarkSort`): date added, name, read or unread, or starred, each either way round. `buildBookmarkOrderBy` (`src/lib/bookmarks/sort.ts`) writes the SQL. The menu hides during a search, which puts the best match first.

The switch on the list's heading picks a view, remembered per device (`useBookmarkView` in `src/components/bookmarks/view.ts`, which also holds each view's layout):

- **Cards** (`BookmarkCard`): picture, editable title and note, tags, the site, and read/unread, tags, star and a menu.
- **List** and **Tiles** (`BookmarkLine` and `BookmarkTile` in `BookmarkCompact.tsx`): the title is a link, with read/unread and a menu beside it. Edit opens a `BookmarkCard` in a dialog.

`BookmarkParts.tsx` holds what all three share: the picture, the read button, the menu and fetching again.

## Events App Structure

The routes are `src/app/events/page.tsx` (cards and Timeline) and `src/app/events/[id]/page.tsx` (one event, or another item you have logged on). Events is a dated history of things that happen, which can also make tasks.

Two block types share one hidden system page (`kind: "event"`, key `"log"`):

- **Event** (`event`): a thing you track.
  - What it is: `title`, `link`, `priority`, `defaultPlace`, `unit` (what an entry's `amount` is in, such as ₹ or km; empty for none), `active`, `createdAt`.
  - Its schedule: `schedule` (`null` means log only), `daysBefore`, `remind` (the reminders its tasks start with), and `taskTitle` and `taskLink`, which replace the event's own on the tasks it makes.
  - What it tracks, when that is another item: `subjectKind`, `subjectId`.
  - The scheduler's notes: `lastMaterializedKey`, `lastTaskId`, `lastLoggedKey`, `skippedThrough`.
- **Occurrence** (`occurrence`): one dated entry with `at` (an ISO time, or none for an undated entry), `action`, `place`, `note`, `amount` (a number or none), `source` (`manual`, `task`, `schedule`), `subjectId` and `subjectKind`.

**An entry belongs to a subject, which can be any item.** An event's entries go to its *effective subject*, `subjectId ?? eventId`.

- The id is in `content.subjectId` (`OCCURRENCE_SUBJECT_SQL`), **not** `parent_block_id`. A subject may be a page or task, which that column's foreign key would refuse.
- Occurrences write no `edges` and are no `RefKind`, so they stay out of backlinks, the graph and ⌘K.

Files in `src/lib/events/`:

- `events.ts`: creating, changing and deleting both. `createEvent` takes an `id`, so the page can open before the write ends. `eventStanding` works out last done, usual gap, the next date and the due pill, for every place that shows one.
  - **A task it made that is still to do is the round that counts** (`useOpenEventTasks`), so a late one reads "3 days late", not as the round after it.
  - With a schedule, only dates decide what is late. With none, "Overdue" needs entries on three different days and the usual gap to have passed; two entries on one day are one. After five gaps with no entry it has stopped, and says nothing.
  - **Deleting an item must also call `deleteSubjectOccurrences(subjectId)`,** or its log is left behind. `bookmarks.ts`, `quotes.ts`, `trash.ts` and `TaskCard` (a deleted subtask) do; `deleteNotePage` does it in SQL.
- `schedule.ts`: when things repeat, pure. `EventSchedule` is `once`, `weekly`, `monthly`, `yearly` or `interval` (every 1 to 365 days, counted from the last entry). `nextOccurrenceOnOrAfter` clamps to the month's length; `dueOccurrence` applies the lead time, which is `taskLead`: `daysBefore`, or more if the first reminder comes earlier. Both it and `nextScheduledOccurrence` leave out rounds up to `skippedThrough`.
- `recall.ts`: what a card says, pure: `describeGap`, `dueStatus` (late, soon or later), `countByMonth`, `formatAmount` and `parseAmount`.
- `actions.ts`: keeps action words from multiplying, pure. A match in all but case or spacing (`caseKey`) is reused without asking. Stems and typos (`stemKey`, `editDistance`) are only suggested; what you typed is never rewritten.
- `materialize.ts`: `materializeDueEvents()`, the scheduler. It runs in the browser from the dashboard, `/events` and an event's page (`useEventMaterializer`), and is safe to run twice.
  - **Done → log:** a task it made that is now completed becomes an entry at that time, with no action word.
  - **Due → task:** a due date becomes a task with a fixed id made from the event and the date. It waits while the last task is still pending.
  - `generateTaskForEvent(eventId)` makes a task now, due today, even for a log-only event. Completing it logs an entry with source `task`. Its `manual:` key keeps it apart from the schedule.
  - `skipOccurrence(eventId)` passes over the next round with nothing logged, and gives the undo. An open task goes to the trash, but one made by hand stays. An interval counts on from the skipped day, or from today if that is past. Changing the schedule forgets the skip.

`src/hooks/use-events.ts` holds the live queries. `useThingAggregates` counts in SQL, so the cards never load every entry. `useSubjectLabels` finds the names of other apps' items.

**Cards and Timeline.** All, Upcoming and Overdue show cards, filtered by tag with `TagFilterButton`. Every card's tags are read up front, because the filter runs before the list is cut to what is on screen. Upcoming has what is scheduled, soonest first, under Late, Today, Next 7 days, Next 30 days, Later and Paused. The Timeline lists entries, newest first; its search (`searchOccurrences`) covers the whole history and shows up to 300, with the matches marked.

Components (`src/components/events/`):

- `EventCard`, and `SubjectCard` for another app's item you have logged on, under that app's icon
- `EventFacts`: `DuePill`, and `YearBars`, twelve bars filled in the months it happened
- `EventDetailSurface`: the page for either. Facts, what the amounts add up to (`useAmounts`), `EventHeatmap` (53 weeks), Make a task, Skip this time (`useSkipEvent`, also in a card's menu), the schedule, `EventUnitField` ("Measured in") and `EventSubjectField` ("Tracks") at the left from `lg`; the log at the right
- `EventLogNow`: the way to log. It always opens a form, so nothing is logged by accident. `variant` is `icon` (other apps' cards), `tint` (an event card) or `main` (the page's button). `EventComposeDialog` is the form for a menu item. It asks how much only when given a `unit`
- `ActionInput`: suggests words already used. It is a plain `div`, not a popover, so it can sit inside one
- `OccurrenceLog`: a thing's log by month. Undo puts a deleted entry back under the same id
- `NewEventDialog`: a name, how it repeats, the place, a link, a unit and tags. It opens the new event's page
- `ScheduleFields`: the repeat choices, in `NewEventDialog` and `EventScheduleDialog`. Both take the reminders of its tasks (`RemindFields`). The latter adds the lead time, the task it makes and a pause switch

**Logging from other apps:** "Log an event" is in a note's menu (`NoteBars.tsx`) and on bookmark and quote cards. Each passes its own `{ subjectKind, subjectId }`.

## Using Events

The shapes an event can take:

- **Only a log.** "Call Mom", logged each time with "Called". Dash shows how often and when last; it makes no tasks.
- **A chore that corrects itself.** "Service the car", every 180 days, 7 days ahead. A task appears a week before; completing it logs an entry and the 180 days start again from that date.
- **A date in the calendar.** "Pay rent", monthly on the 1st, 3 days ahead: a task three days before each 1st.
- **A log on something else.** "Log an event" on a note, bookmark or quote gives it a timeline of its own. The entry also shows in the Events Timeline under that item's name.
- **A schedule about something else.** Set what an event "Tracks", say the Car note. Its tasks still appear, and completing one logs on the note.
- **A task now.** "Make a task", in an event's menu or on its page, works with no schedule and logs an entry when completed.
- **A cost or a distance.** Set "Measured in" to ₹ or km, and each entry can hold a number. The event's page shows the last 12 months, the average and the sum.

## Data And Write Flow

### Read path

Components read with `useQuery()` from `@powersync/react`, always from local SQLite and never from Supabase. Most screens use `useCachedQuery` (`src/hooks/use-cached-query.ts`), which remembers a query's last rows between visits.

### Write path

There are four write patterns:

| Pattern | Where | Used for |
| --- | --- | --- |
| Direct write | `db.execute()`, `db.writeTransaction()` | What must be saved at once, such as creating or deleting |
| Debounced field update | `debouncedUpdate()` in `src/lib/shared/debounced-update.ts` | Repeated edits to one field, joined into one write |
| Debounced execute | The same file | One-off writes that should batch without repeats |
| Whole-note save | `src/lib/notes/editor/block-persister.ts`, `block-diff.ts` | The text of an open note |

- **JSON columns:** `debouncedJsonEdit()` changes one key. Edits wait together and go into the row as it stands when they save, so two quick edits, or one from another device, don't undo each other.
- **A page's properties:** screens change them only that way, through the helpers in `src/lib/notes/notes.ts`. Locking a note and the importer write them in their own transactions.
- **Open locked notes:** every write goes through `LockedNote` (`src/lib/notes/locked/open-note.ts`). Anything that writes to the tables directly stores plain text.
- **Whole-note saves** split the document into block rows and write only the rows that differ, in one transaction. A failed save keeps its edits for the next try. Changes from another device go into the open note outside the undo history.
- Waiting updates are keyed by `table:id`. `flushAllUpdates()` runs queued executes before updates.
- `tasks`, `pages` and `blocks` get `updated_at` with each update.

## Auth And User Context

- `getCurrentUserId()` in `src/lib/shared/auth.ts` gives the id most create flows put on a new row.
- `SettingsDialog` signs out through Supabase.

## App Registry And Visual Identity

- **`src/lib/shared/apps.ts`** holds each app's route, name and icon. The header, the app links and search all read it, so start there when adding an app.
- **Colors** come from `[data-app="<id>"]` in `src/app/globals.css`. A new app needs a block there, in light and dark.
- **Places that are not apps** (Dash, a day, the year, the graph, tags, the trash, the guide) have their `AppConfig` in `src/lib/shared/destinations.ts`, shared with their loading skeletons.
- **Tab title and icon:** every app and place has a `layout.tsx` (Dash uses the root one) that sets its title (`"<Name> | Dash."`) and a `public/icon-<name>.svg`.
- **The app icon:** `scripts/generate-app-icon.mjs` draws every copy. `src/components/shell/DashIcon.ts` must match it.
- **Storage with no new table:** an app can keep its rows in a hidden system page, as Quotes, Bookmarks, Events and highlights do. Extend `SystemPageKind` in `src/lib/notes/system-pages.ts` and add a small library and hook, as in `src/lib/quotes/`.

**Stacking order**, so nothing lands under what it should cover:

| Layer | `z-index` |
| --- | --- |
| Dialog, drawer | 50 |
| Alert dialog | 60, 61 |
| The editor's `[[` menu | 80 |
| Toasts, since an Undo behind a dialog is no use | 90 |
| The marks drawn round a pressed button (`flourish.ts`) | 95 |

## Installed-App Feel

Dash is installed as a PWA. `globals.css` removes what gives a web app away:

- **`overscroll-behavior: none`** on `html` and `body`, `contain` on scrollers. Without it, a downward swipe on Android reloads the app.
- **`-webkit-tap-highlight-color: transparent`** removes the grey flash on a tap.
- **`-webkit-touch-callout: none`** stops the browser's own menu on a long press. Text fields opt back in.
- **`user-select: none`** is on controls only. Notes, quotes and task titles stay selectable.

**Haptics** (`src/lib/shared/haptics.ts`): a short buzz when an action saves a change, never on navigation. iOS has no API for it, so whatever buzzes must also show what happened. Reduced motion silences it.

### Opening offline

- **App screens:** `next.config.ts` precaches the shells in `APP_SHELLS`, so every section opens offline on a device that never visited it. Shells hold no rows. Add one for a new app.
- **Public files:** passing `additionalPrecacheEntries` replaces the plugin's own scan of `public/`, so `publicAssets()` beside it must list them.
- **Emoji icons** are left out of the precache; the worker keeps those that have been shown.
- **Data pages** are not precached. They fall back to a stand-in (`src/lib/shared/offline-shells.ts`), and each stand-in must be in `APP_SHELLS`.

| Address | Falls back to |
| --- | --- |
| `/notes/<id>` | `/notes/_` |
| `/day/<date>` | `/day` |
| `/events/<id>` | `/events/_` |
| `/tags/<id>` | `/tags/_` |

Three rules keep the stand-ins working:

- Those pages render no data on the server.
- They read their id with `usePathname`, not `useParams`, which would give the stand-in's own id.
- A route's page is a plain wrapper, not `export { X as default } from …`. Next can't read `generateStaticParams` through a re-export, and says nothing about it.

### What the precache may keep

The worker fetches each precache URL once and keeps the answer until its revision changes, so a wrong answer stays.

- **Static files skip the sign-in check.** `src/proxy.ts` leaves them out by extension, so a new file in `public/` is covered. Otherwise the sign-in page could be stored as an icon. `tests/shared/precache-guard.test.ts` pins this. Nothing private lives in `public/`.
- **A redirect is refused.** `refuseRedirectedPrecache` (`src/lib/shared/precache-guard.ts`) fails the install, so the running worker stays and tries again later. It also refuses error responses, since adding such a plugin turns off Serwist's own check.
- **To replace a bad copy everywhere,** bump `PUBLIC_ASSET_GENERATION` in `next.config.ts`.
- **To clear one device,** delete the precache under DevTools → Application → Cache Storage and reload. **Never use "Clear site data"**: it also wipes the local database, with any change or file that has not reached the server.

### Saving when the app goes away

Edits wait a second or more before they are saved, so `src/components/FlushOnHide.tsx` saves them when Dash leaves the screen. It covers every screen; no page needs its own handler.

- **When:** `visibilitychange` to hidden, and `pagehide`. A phone can end an app with no `beforeunload`, so that event alone is not enough.
- **What:** field edits, open notes and open locked notes. `flushForPause()` also lets no write wait for the next 1.5 seconds, because a title is looked up before it is queued.
- **On a phone:** it first takes the focus from the field being typed in, since titles save then. Afterwards `leaveApp()` closes open locked notes, unless a file picker is what hid Dash.
- **A desktop tab being closed:** `beforeunload` starts the save, and the browser asks first if something is unsaved (`hasPendingWrites`, `hasUnsavedBlockEdits`, `hasUnsavedLockedNotes`).

### Picking up a deployment

`src/lib/shared/app-update.ts` is the only place that applies an update. `applyUpdate` saves fields, notes and locked notes, then reloads. There are three ways in:

- **While in use:** `AppUpdateWatcher` offers it in a toast.
- **On return after 10 minutes away** (`AWAY_BEFORE_SILENT_UPDATE_MS`): it applies silently, never while a field edit is waiting.
- **Settings:** "Check for updates".

`src/app/sw.ts` sets `skipWaiting: false`. A new worker must not take over a running page, which would then ask for code files the new deployment doesn't have.

**Not done:** `viewport-fit=cover`. The top and bottom insets are in place; the side gutters and a check on a real device are left.

## Motion System

Animation uses [Motion](https://motion.dev) (`motion/react`) with one shared set of values: short, small and calm.

- **Tokens:** `src/lib/shared/motion.ts` has `DURATION` (`fast` 0.12s, `base` 0.2s, `slow` 0.4s), `EASE`, `SPRING_SOFT`, `STAGGER_STEP` and shared variants. `globals.css` mirrors them as `--motion-*`, for the CSS utilities (`.animate-fade-slide-in`, `.animate-stagger`, `.transition-smooth`).
- **Primitives** (`src/components/motion/`): `Reveal` on scroll, `FadeIn` on mount, `AnimatedList` with `MotionListItem` for lists. Use these before writing new ones. Inside CSS `columns` pass `layout={false}`; pass `enter={false}` for a list that arrives with its screen.
- **Leaving:** `LeavingItems` fades out a removed card while the rest close up (bookmarks, quotes, events). `FoldingRows` folds a row shut (trash, an event's log, a note's properties).

**Between screens**

- `src/app/template.tsx` wraps each screen in `ScreenTransition`, React's `<ViewTransition>`. Next's own React has it and the installed one doesn't, so `tests/setup/dom.ts` stands in for it.
- Apps fade into each other. A screen inside an app comes in from the right. Days slide by `day-prev` and `day-next`.
- The header and app bar are each a `SharedPart`, which stays put while the rest changes. Each sits above the screens by `z-index`, or a screen with its own background would fade in over it.
- Going back has no fade, because React shows that page at once. What moves is `.skeleton-settle-in`, so a new screen's scroller should carry it.
- The tracker keeps its views mounted, so they slide in by CSS (`.slide-in-side`).
- Give a new image in a screen an `onLoad` or `loading="lazy"`. React otherwise holds the change of screen until it has loaded, for up to 0.8 seconds.

**What answers an action** (`src/lib/shared/flourish.ts`)

- `move(element, name)` plays a short movement and `mark(element, name)` draws something round it. Both use the browser's own animations, so nothing renders again.
- Call them from the handler, never from an effect, so saved data loads quietly. `CaptureSaved` is the exception.
- Each action has its own helper: `ticked`, `starred`, `felt`, `logged`. Taking it back gets `shrink` and no mark.
- They move `scale`, `rotate` and `translate`. Motion owns `transform`.
- A ticked row stays for a moment so the tick is seen (`JUST_DONE_MS`, `TICKED_MS`). `TICKED_MS` must stay under the write's 1 second wait.

**Speed**

- Animate `transform`, not a background: a moving background repaints every frame, even off screen.
- An observer that builds something early takes `nearScreen(px)`. `rootMargin` alone does nothing where the page scrolls inside an element.

**Reduced motion:** every primitive checks `useReducedMotion()` and renders a static element or drops its duration to 0. A global media query in `globals.css` stops the CSS animations.

**Leave these alone:** Base UI and cmdk overlays keep their own CSS enter and exit. An open note fades in with `.note-arrive`; an `AnimatePresence` round it would remount the editor.

**Testing:** `tests/setup/dom.ts` sets `MotionGlobalConfig.skipAnimations` and stands in for what jsdom lacks.

## Typography and Display Font

Four roles, set as Tailwind tokens in `src/app/globals.css`:

| Role | Font | Used for |
| --- | --- | --- |
| `font-sans` | Inter | Body text |
| `font-heading` | The user's choice: Bricolage Grotesque (default), Fraunces, Hanken Grotesk or Lora | Titles, section headings, tabs, filter pills, filled buttons |
| `font-serif` | Lora | The journal, greetings, empty states, quiet lines such as counts |
| `font-mono` | Geist Mono | Code and query blocks, math, logs |

Tracker numbers also use `tabular-nums`.

**Changing the display font**

- `src/lib/shared/display-font.ts` lists the fonts. `src/hooks/use-display-font.ts` saves the choice in `localStorage`, and a script in the layout applies it as `data-display-font` before first paint.
- `--font-heading` must be set on `body`, not `:root`, because the per-font variables live on `<body>`.

**One note's own font and size** (`src/lib/notes/note-text.ts`, `NoteTextDialog`): kept as `font` and `textSize` in its page properties. `.note-sheet` gets `data-font` and `data-text-size`, which sets `--note-scale`. Any text size inside a note must multiply by that scale, as `--note-first-line` does.

## PowerSync

`src/lib/powersync/db.ts` has `initLocal()`, `connectCloud()`, `reconnectCloud()` and `resetLocalDatabase()`. `initLocal` also opens the search index. The provider asks for persistent storage, so the browser doesn't clear the database. The connector is described under [PowerSync integration](#powersync-integration).

**Pages frozen for Back.** The browser can freeze a page someone leaves, and one frozen in the middle of a query keeps the database from the next page. So each page holds a lock named `dash-page-…`, and a new page asks for the others', which makes the browser drop the frozen ones. Back then loads Dash again. Going between screens inside the app is not affected.

**Uploads the server refuses**

- A refused change goes to the local-only table `rejected_uploads`, and the rest upload. Settings lists it, to try again or discard (`src/lib/powersync/rejected-uploads.ts`).
- `encryption_keys` and `encrypted_items` are never set aside. Uploading stops instead, because the deletes behind them remove the plain text they replace.

**Tables that never sync:** `rejected_uploads` and `device_state`, which holds what this device remembers for itself. Reset clears both.

**Adding a synced table**

1. Add it to `src/lib/powersync/AppSchema.ts`.
2. Put it in `PUT_TABLE_ORDER` and `DELETE_TABLE_ORDER` (`upload-helpers.ts`): parents first in one, last in the other.
3. In `SupabaseConnector.ts`, list its foreign keys in `PARENTS`, or in `LOOSE_LINKS` if a row may go without its link, and its JSON columns in `JSON_COLUMNS`.
4. Write a migration in `supabase/migrations/` that can run twice, and add the table to the SQL, the publication and the stream queries in [SETUP.md](../SETUP.md).
5. Call `requireServerTable()` before the first write, since a project may not have the table yet.

## Debugging Entry Points

| Problem | Start at |
| --- | --- |
| Navigation, shell | `AppHeader`, `src/components/shell/*`, the route's `loading.tsx` |
| Editing tasks | `TaskCard.tsx`, `TaskMetadataEditor.tsx`, `debounced-update.ts` |
| Activity and mood dialogs | `ManageNamedColorItemsDialog.tsx`, then its wrapper |
| Tags | `src/components/tags/*`, `src/lib/tags/*` |
| The hour grid | `TimeGrid.tsx`, `use-hour-painting.ts`, `use-time-grid.ts` |
| Start-up, sync | `powersync-provider.tsx`, `src/lib/powersync/db.ts`, `SupabaseConnector.ts` |
| A change that never arrives | `rejected-uploads.ts`, first in Settings |
| Links, backlinks, graph | `src/lib/links/*`, `src/components/links/*`, `RefMenuLayer.tsx`, `use-note-graph.ts` |
| Search, ⌘K | `src/lib/search/*`, `src/components/command/CommandPaletteProvider.tsx` |
| Folders | `src/lib/notes/folders.ts`, `folder-tree.ts`, `src/components/notes/folders/*` |
| Locked notes | `src/lib/encryption/*`, `src/lib/notes/locked/*`, `use-locked-note.ts` |

A mobile dialog opened from a More menu must be drawn outside the menu, or its fields lose key presses.

## Common Validation Commands

```bash
bun run test
bun run lint
bunx tsc --noEmit
bun run build
```

### Testing

Vitest runs in two layers: plain Node suites, and `*.dom.test.*` suites in jsdom. `bun run test` runs both, `bun run test:node` and `bun run test:dom` one each. See [tests/README.md](../tests/README.md) for the folders, the helpers, and why `bun test` doesn't work.

### Project Organization

The [Directory Map](#directory-map) lists routes, components and libraries. Outside `src/`:

- `tests/`: Vitest suites, by app
- `supabase/`: migrations and the push notification function
- `scripts/`: the icon generators
- `docs/design/`: the design boards as plain HTML; `docs/screenshots/`: the README's pictures. Neither is part of the build

## When To Update This Document

Update it when:

- a route is restructured
- the shared shell changes
- data flow or sync changes
- a component becomes the main owner of a workflow
- optimistic updates or loading states change
