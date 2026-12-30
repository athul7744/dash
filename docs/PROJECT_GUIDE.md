# Project Guide

This document is the technical reference for developers and coding agents working on Dash.

Use this together with:

- [README.md](../README.md) for product overview
- [SETUP.md](../SETUP.md) for environment setup, backend provisioning, and deployment

## Tech Stack

Next.js 16 · PowerSync · Supabase · Tailwind CSS v4 · Shadcn/UI · Tiptap 3.22.5 · KaTeX · Vitest · Serwist

## What Dash Is

Dash is an offline-first Next.js application with six apps under one shell:

- `Tasks` — todo management with subtasks, tags, due dates, priorities, and trash/restore
- `Tracker` — time-block logging on a 7-day x 24-hour grid, a user-configurable mood scale (the `moods` table), yearly heatmaps, and weekly widgets
- `Notes` — a local-first outline editor built on pages, blocks, graph edges, and explicitly owned attachments
- `Quotes` — a collection of quotes stored in the notes backend (a hidden `kind: "quote"` system page) with a favorites-weighted daily resurfacing on the dashboard
- `Bookmarks` — saved links stored in the notes backend (a hidden `kind: "bookmark"` system page) with platform detection, server-fetched titles, tags, read/unread, and an unread-weighted daily "revisit"
- `Events` — a log of recurring "things" stored in the notes backend (a hidden `kind: "event"` system page): each event carries a dated occurrence history and an optional schedule + lead time, and a client-side reconciler materializes a real Task before each scheduled occurrence. Occurrences can attach to *any* entity, giving it a timeline (see [Events App Structure](#events-app-structure))

Content enters through **universal capture**: the PWA share target (`/share`) and an in-app quick-capture modal both classify shared links/text and triage them into any app (see [Universal Capture](#universal-capture)). A global ⌘/Ctrl+K **command palette** runs ranked, full-text search across all five entities — including the text inside notes — and jumps between apps (see [Search](#search)). Any entity can **link to any other** via inline `[[ ]]` references that surface as backlinks and in the notes graph (see [Cross-App Links & References](#cross-app-links--references)). Quotes, Bookmarks, and Events reuse the notes `pages`/`blocks` store via the system-page mechanism, so they add no new synced tables (search maintains a local-only index, never synced).

Testing is organized separately under `tests/`, with app-group suites and shared helpers rather than colocated source tests.

The app is designed so the browser-local database is the primary runtime source of truth. UI reads and writes happen against local SQLite through PowerSync, and cloud sync happens in the background.

## High-Level Architecture

```mermaid
graph LR
    User([User]) <--> UI[Next.js App Router UI]
    UI <--> LocalDB[(Local SQLite via PowerSync)]
    LocalDB <--> Sync[PowerSync Sync Engine]
    Sync <--> Cloud[(Supabase Postgres)]
```

Key runtime behavior:

1. The app boots the local PowerSync-backed SQLite database first.
2. Once local DB init completes, the UI renders from cached local data.
3. Cloud sync is connected in the background and should not block initial UI paint.
4. Many writes are debounced or optimistic so the interface stays responsive even when sync is behind.

## Root App Structure

### App Router shell

- `src/app/layout.tsx`
  - Root HTML shell
  - Mounts `ThemeProvider`, `PowerSyncProvider`, `ToastProvider`, `CaptureProvider`, `CommandPaletteProvider`, and Vercel analytics
  - `<body>` carries `suppressHydrationWarning` because the pre-paint display-font script mutates its attributes before hydration
  - Defines the global full-height app layout
  - Loads the app's fonts via `next/font`: Inter (body), Lora (serif/journal), Geist Mono (code), plus the display candidates Fraunces / Hanken Grotesk / Bricolage Grotesque. Each exposes a CSS var; the active display face is applied by a small pre-paint inline script that sets `data-display-font` on `<body>` from `localStorage` (see [Typography](#typography-and-display-font))

- `src/components/powersync-provider.tsx`
  - Initializes local SQLite first with `initLocal()`
  - Only after local init succeeds does it render the app tree
  - Starts `connectCloud()` in the background so sync does not block the UI

### Shared shell components

- `src/components/AppHeader.tsx`
  - The one header. Props: `app`, `back`, `mainAction`, `actions` (desktop only), `mobileMenuItems` (the screen's own items, first in the phone's More menu), `phoneTitle` (`"none"` when the screen draws its own title row), `phoneTools` (a toolbar in place of the phone's app links), and `children` (a row under the title, such as filters)
  - Desktop: one 64px bar with links to Dash and the six apps (only the current one named), sync status, "Search everything", the screen's `actions` and main button, Settings, and the More menu. Phone: a title row on top, the app bar at the bottom, and the main button floating above it
  - Sets `document.body.dataset.app`, so a dialog drawn outside the page still wears the app's accent
  - Mounts the one `SettingsDialog`, and `ImportLogseqDialog` while it is open. Anything else that wants Settings calls `dispatchOpenSettings()` (`src/components/shell/open-settings.ts`)
  - Hosts `SearchIndexProgressBar`, a thin bar on the header's bottom edge that shows only while the search index is building (see [Search](#search))

- `src/components/shell/*` — the parts every screen is built from; see [Building a screen that fits](#building-a-screen-that-fits)
  - `AppBar.tsx`: `AppLinks` (desktop), `PhoneAppBar`, and `MoreMenu` (the screen's items, then Year, Graph, Tags, Trash and Settings; on a phone also Search; Logs when enabled). The desktop header has its own Settings button from `lg`, so the menu's is hidden there
  - `MainButton.tsx`: `MainButton` takes a `MainAction` (`label`, `onClick`, optional `icon` and `disabled`); `PhoneFloat` holds a screen's own control at the same height, clear of toasts
  - The desktop header holds from 640px up by giving up words before buttons: the search field turns into its icon when the room left (a container query on its slot) can't hold all of it, the actions' labels go below `xl`, the main button's label, Settings and the Tags link (More has both) below `lg`, the current app's name and the sync word below `md`. Give a header action a `title` and an `aria-label`, and hide its label with `max-xl:hidden`
  - `HeroPanel.tsx`, `Drift.tsx`, `EntityTile.tsx`, `SectionLabel.tsx`, `EmptyState.tsx`
  - `KeyboardInset.tsx`: mounted once in the layout; publishes the height the on-screen keyboard covers as `--keyboard-inset`, and ignores a pinch zoom. A browser that makes the page shorter instead leaves it 0. Either way, while a keyboard is up `<html>` has `data-keyboard` (not to be mixed up with `data-tabbing`, which `FocusRings` sets while the Tab key is in use), which hides everything marked `data-keyboard-away` (the app links, the main button and `PhoneFloat`; not a note's tools), and the field being typed in, or the caret in a long text, is kept above it and above a note's tools
  - `SystemBarColor.tsx`: gives a phone's status bar (`theme-color`) the background of the element it is put in. The layout has one for the page, following Dash's theme, and `HeroPanel` one for its own colour on a phone. A screen with another colour at its top edge needs its own

- `src/components/SyncIndicator.tsx`
  - Shows PowerSync's state as a dot and a word (Connected, Connecting, Syncing, Offline…) on every header. A retry after a failure still reads Offline. `compact` fits a header; `dotOnly` is for an open note's phone bar, which has no room for the word
  - Its status popover also surfaces the search index state (`idle`/`building N/M`/`ready`/`unavailable`)

- `src/components/SettingsDialog.tsx`
  - One `Dialog`, so a bottom sheet on a phone. Groups in order: Appearance (theme), Display font, Notifications (web push), Motion (Moving background), Data (refused changes when there are any, check for updates, add starter activities and moods, import from Logseq, undo last import when there is one, Trash, reset local data), Logs, Account
  - Logs (`src/components/settings/LogsSection.tsx`): a switch, off until chosen, that keeps the newest 200 `logger` entries in memory until Dash closes. While it is on, they open from here and from the More menu, with a Copy button. The choice is `keep-logs` in `localStorage`; `NEXT_PUBLIC_ENABLE_LOG_VIEW` sets the default (`src/lib/shared/logger.ts`)
  - Reset asks first, closes both dialogs, wipes the local DB and search index, and syncs again in the background
  - Display font uses `useDisplayFont` (see [Typography](#typography-and-display-font)); Moving background uses `useDrift`

- `src/components/toast/ToastProvider.tsx`
  - `toast({ message, kind, actionLabel, onAction, duration })`. Kinds: `done`, `gone`, `failed`, `update`; without one, a toast with an Undo reads as `gone` and any other as `done`. Three show at most. A toast with an action or a failure stays 6 seconds, the rest 3
  - While one shows it sets `--toast-lift`, which raises the main button clear of it

### Building a screen that fits

Every screen uses the same parts, so start from these before writing new chrome. [The design reference](design/README.md) holds a board for each screen, the color and type sheet, and how to use them for a new one.

- **Frame:** `AppHeader` with the route's `AppConfig`, then content padded with `--app-gutter-x` at the sides and `--mobile-bottom-fab-clearance` at the foot, so the last row clears the phone's floating button.
- **One main action** goes in `mainAction`. Everything else is a plain button in `actions`, with a matching item in `mobileMenuItems` for the phone.
- **Sections:** `SectionLabel` heads a section of a page; `CollectionHeading` heads a plain list, and its `late` turns it red. Both are sentence case in the heading font and plain ink: no capitals, no wide letter spacing, no rule beside them. `DashSection` is one of the dashboard's sections. `HeroPanel` opens Quotes and Bookmarks only.
- **Lists of mixed kinds:** `EntityList` holding `EntityRow`s (`src/components/links/EntityRow.tsx`), each with an `EntityTile`. Don't pick icons per screen.
- **Nothing to show:** `EmptyState`, one sentence on hatching with an optional action.
- **Dialogs:** `ui/dialog` is a sheet from the bottom under 640px, with a handle (`ui/sheet-handle`) that closes it on a tap or a drag down. Pass `sheet={false}` for a popup that places itself. `ui/alert-dialog` is a sheet with no handle, for a question that needs an answer; `AlertDialogAction destructive` fills its button red, and an action ignores a second press while its dialog closes. Prefer an Undo toast to a question when the act can be taken back. A dialog's buttons go in `DialogFooter`: stacked with the main one on top on a phone, in a row on a desktop, Cancel outlined. In a long dialog only the middle scrolls, so the title and buttons stay. A dialog over another dims it. A popover scrolls instead of growing past the room it has.
- **One accent per app.** `data-app="<id>"` sets `--app-accent`, `--app-tint` and `--on-app` for all that lies inside it (`src/app/globals.css`); use `bg-app`, `text-app`, `bg-app-tint` and `text-on-app` rather than a color name. An item from another app takes its own `data-app`. The journal has one too (`data-app="journal"`, yellow), worn wherever a day's entry is written. Accents are saturated and tints are pale (dark in dark mode), so icons and buttons stand out from the ground; each accent keeps 4.5:1 contrast on its tint and under a button's label.
- **Colors that mean something stay put.** Filters keep their own colors (a tag its tag color, Overdue red), red is for late and delete, green for done, and hatching (`.hatch`) for no data, except in Dash's ring, where empty hours are plain grey.
- **Surfaces:** cards are `bg-card` with `border-border` and an 18px radius, sheets and dialogs 28px. Fields use `bg-field`.
- **Nothing appears on hover.** A row's controls show at all times, so a gap never stands where a button might be.
- **Add opens a dialog.** Quotes and Bookmarks use `NewItemDialog` (`src/components/capture/`), Events `NewEventDialog`; nothing is written until it is saved. Tasks opens one draft, tinted, at the top of the list and returns to it if pressed again. Notes asks for a title and can start without one.
- **Add forms share one shape.** `FormHead` (`src/components/shell/`) is the top: a small title over the field you write in, on the item's color with its icon behind (a tag, activity or mood uses the color being picked). Under it come icon rows on hairlines and one wide button, from the classes in `src/components/ui/form-rows.ts`; `FormTagsRow` is the tags row. A dialog closes with its ✕, so it has no Cancel.
- **Size:** anything pressed is at least 44px on a phone, by its box or an `after:` hit area. No text is under 12px.
- **Floating things** take their height from the tokens: `--app-bar-top` (the phone bar's top edge), `--main-button-bottom`, `--toast-lift`, and `--keyboard-inset`.
- **Moving color** (`Drift`) belongs to the dashboard, search, and the two hero panels. It stands still under reduced motion, or with Moving background off in Settings (`src/lib/shared/drift.ts`, `src/hooks/use-drift.ts`; stored as `background-drift` and put on `<body data-drift>` before first paint).

### Route-level loading behavior

- `loading.tsx` in `src/app/` and in `tasks`, `quotes`, `bookmarks`, `events`, `events/[id]` and `day/[date]`
  - Route-level fallback for navigation into each app
  - Each renders the real header shell plus an app-specific skeleton from `src/components/skeletons/*` (shared with the cold-start boot skeleton). The root one renders `AppBootSkeleton`, which covers every route without its own; `tracker` and `notes` return `null` because their layouts hold the screen

- `src/components/AppBootSkeleton.tsx`
  - Cold-start fallback (shown by `powersync-provider` while the local DB opens) that picks the route-shaped skeleton by pathname (`/tracker/<view>` for the tracker; `/graph`, `/notes/<id>` and bare `/notes` for the graph, editor and notes overview; `/tags` and `/tags/<id>`; `/year` and `/trash`), so a refresh boots into the matching skeleton with no blank gap. It sits in a box as tall as the screen, like the shell it stands in for. A route with no skeleton of its own (sign-in, share) gets `BrandLoader` (`src/components/skeletons/BrandLoader.tsx`), the wordmark over three dots

- `src/components/ui/skeleton.tsx`
  - The one skeleton vocabulary: `Skeleton` (a shimmer bone — the default, for detail pages/editors) and `SkeletonWave` (wraps a long scroll list; direct children breathe in a staggered top-down wave). Animation lives in `globals.css` (`.skeleton*`) and falls back to a static box under `prefers-reduced-motion`; content slides up a little in place of the skeleton (`.skeleton-settle-in`), without a fade of its own, since the change of screen has one. `.skeleton-late` hides bones for the first 400 ms, for waits that are nearly always shorter

Important convention:

- The header is treated as stable app chrome, not data-dependent content.
- Loading UI should generally appear below the real header when possible.
- Every loading skeleton mirrors its real layout (desktop and mobile) so nothing shifts on handoff. A list with more than one layout (notes, bookmarks) draws its skeleton in the one last used.
- A screen waits for everything that decides its height, not only its main rows: Notes for the favorites as well as the recent notes, Tasks for subtasks, Year and an event for their tags, Day for every app it reads. A picture that arrives later has its space held (`CardBanner` in `src/components/notes/page/overview-views.tsx`).

## Directory Map

### Routes

- `src/app/page.tsx` — the welcome dashboard (home/start page; see [Dashboard](#dashboard-structure))
- `src/app/login/page.tsx` — login page
- `src/app/share/page.tsx` — PWA share target → universal capture triage (see [Universal Capture](#universal-capture))
- `src/app/tasks/page.tsx` — tasks dashboard
- `src/app/tracker/page.tsx` + `src/app/tracker/[view]/page.tsx` — path-based tracker (`/tracker/<view>`, `week`/`activity`/`mood`; `/tracker` redirects to `/tracker/week`; see [Tracker App Structure](#tracker-app-structure))
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/page.tsx` — the notes shell (path-based `/notes`, `/notes/<id>`; see [Notes App Structure](#notes-app-structure))
- `src/app/quotes/page.tsx` — quotes collection
- `src/app/bookmarks/page.tsx` — bookmarks collection
- `src/app/events/page.tsx` + `src/app/events/[id]/page.tsx` — the events grid and single-subject detail (see [Events App Structure](#events-app-structure))
- `src/app/graph/page.tsx` — the vault graph (see [Notes App Structure](#notes-app-structure))
- `src/app/day/[date]/page.tsx` — one calendar day (see [The Day surface](#the-day-surface))
- `src/app/year/page.tsx` — a year's highlights by month (see [Highlights](#highlights))
- `src/app/tags/layout.tsx` + `src/app/tags/page.tsx` + `src/app/tags/[id]/page.tsx` — every tag, and everything that carries one (see [Tags](#tags))
- `src/app/trash/page.tsx` — the cross-app trash
- `src/app/api/bookmark-metadata/route.ts` — auth-gated, SSRF-guarded server proxy that fetches a URL's `<title>`/OG metadata (used by bookmarks + capture to prefill titles)

### Shared components

- `src/components/AppHeader.tsx`
- `src/components/shell/*`
- `src/components/CollectionHeading.tsx`
- `src/components/SyncIndicator.tsx`
- `src/components/LogViewerDialog.tsx`
- `src/components/ManageNamedColorItemsDialog.tsx`
- `src/components/tags/*` — the tag pages (see [Tags](#tags)) and the shared tag controls. `TagPill` is a tag's one look, and a link to its page with `linked`; `SelectedTagPills` and `TagPillStrip` lay several out, and a pill inside another button stays plain. `TagSelector` finds a tag and switches it on or off, with how many things each is on: a popover on a desktop, a sheet on a phone. Pass `allowCreate={false}` where it filters a list rather than tagging an item (the inline "Create <query>" row is wrong there), `align` for a trigger pinned to the right edge, and `triggerContent`/`triggerProps` when the trigger is an icon button. `TagFilterButton` is the filter-mode preset of it — capped at three tags, `summary="count"` for a numbered badge (tasks) or `"tag"` to name the first selected tag with `+N` for the rest (bookmarks, events), the name truncated rather than allowed to widen the control. `tagColor` paints it in that tag's palette and drops the tool ring, so it wears one border exactly like a task's tag pill; `size="md"` is for a search field — a 32px pill whose corners curve concentrically inside a 42px capsule; `variant="inline"` renders it as a rounded chip that takes the height of a pill group instead of the square tool control. The `tool` shell comes from `src/components/ui/tool-button.ts` — base, size and ring kept separate there so a coloured button isn't outlined twice — shared with the sort menu so the two can't drift.
- `src/components/ui/color-swatches.tsx` — the named-colour dot strip, used by `ManageNamedColorItemsDialog` and `TagEditor`, so a palette or selected-ring change lands in both.
- `src/components/tracker/YearSelect.tsx` — the outlined year picker at the head of the tracker's two year views.
- `src/components/ui/calendar.tsx` — the single date picker every date field renders (tasks, notes properties, query cells and filters, events, the day surface, the `/` date command). For single-date calendars it appends a quick-pick row — Today, Tomorrow, Next week — from `DATE_PRESETS`, with the matching day highlighted. The row is sized `w-0 min-w-full` so it takes its width from the grid instead of setting it; without that, the label row widened the calendar and stretched every day cell with it. Consumers that treat "no date" as a real value pass `clearable` to get a `×` at the end of the row (task due dates and the three notes date fields do); the rest omit it, since they require a date. Pass `presets={false}` to suppress the row, or an array of `{ label, date }` to replace it — an event log wants "Yesterday" where a due date does not. A caller that passes its own `footer` keeps it: the preset row renders above it rather than replacing it.
- `src/components/motion/*` — the shared Motion primitives (see **Motion system** below): `Reveal` (scroll reveal), `FadeIn` (entrance wrapper), `AnimatedList` + `MotionListItem` (staggered enter/exit lists), `ScreenTransition` + `SharedPart` (one screen to the next), `LeavingItems` + `FoldingRows` (what goes when something is deleted). All honor reduced-motion.
- `src/components/journal/*` — the day journal, shared by the dashboard and the tracker: `DailyJournalEntry` (one day's inline editor over a lazily-created per-day page) and `WeekJournalDiary` (the tracker's week-of-days diary). See [Journal](#journal).

### Dashboard components

- `src/components/dashboard/DashFrame.tsx` — the page's frame: both headers, the hero, and the column of sections, so the loading skeleton has the same ones (see [Dashboard Structure](#dashboard-structure))
- `src/components/dashboard/DashBones.tsx` — stand-ins for the mood, the quote, the bookmark and the tasks, drawn by both the boot skeleton and the live sections until their data arrives. They pulse by opacity, and the ring's `.ring-sweep` turns by transform, so both keep moving while the database opens
- `src/components/dashboard/DashSection.tsx` — a panel in one app's tint on a phone, its rounded top over the one before it, and a plain card from `sm`; `DASH_LINK` is the look of its links
- `src/components/dashboard/DayRing.tsx` — today's 24 hours as a ring; the shape comes from `src/lib/dashboard/day-ring.ts`
- `src/components/dashboard/DashboardHero.tsx` — the ring around the greeting, the search field, the mood row, and one nudge
- `src/components/dashboard/DashboardGreeting.tsx` — the date (a link to today's Day page) over the greeting
- `src/components/dashboard/HeroAction.tsx` — the nudge (opens a task, scrolls to a section, or navigates)
- `src/components/dashboard/MoodPicker.tsx` — a dot per configured mood (from the `moods` table), writing to `daily_ratings`; shared with the Day page
- `src/components/dashboard/TodayTasks.tsx` / `TodayTracking.tsx` — up to five overdue or due tasks with quick add, and the day's hours by activity
- `src/components/dashboard/DashboardQuote.tsx` / `DashboardBookmarks.tsx` — the daily "quote of the day" / "revisit". `variant` renders the dashboard section or the hero atop `/quotes` and `/bookmarks`; the section shows stand-ins while it loads, and both render nothing when there is no content
- `src/components/dashboard/DashboardJournal.tsx` — this week's journal as a Mon–Sun strip (dots mark written days, days ahead are disabled) over the selected day's inline editor; one page per day (see [Journal](#journal))
- `src/components/command/CommandPaletteProvider.tsx` + `SearchSurface.tsx` — global search, mounted app-wide and opened by ⌘/Ctrl+K. It fills a phone and is a popup from `sm`. The provider owns the query, the commands and the results; the surface draws the field, the kind pills and the list. It runs ranked full-text search across all five entities (`searchEntities`, see [Search](#search)) with match highlighting and note-body snippets, and Go-to (every app, a date, Graph, Year, Tags, Trash), Capture, and New-item commands.
  - Filter tokens (`src/lib/search/filter-tokens.ts`, pure and unit-tested) parse the query into at most one `kind:` and one `tag:` filter plus free terms, and the two combine (`kind:task tag:work`). A kind shows as its lit pill, so pressing a pill and typing the token are the same thing; a tag shows as a removable chip in the field. Backspace at the start drops the nearest one. A lit pill with no text lists that app, newest first.
  - A `tag:` filter lists every entity carrying that tag (`useEntitiesByTag`), within the lit kind if there is one.
  - Also listens for reference-chip open events (see [Cross-App Links & References](#cross-app-links--references))
- `src/components/command/EntityPopup.tsx` — opens any task/bookmark/quote/event by reusing that app's own card (looked up live by id; notes deep-link to `/notes/<id>`): a titled sheet with a Close button on a phone, the card over a blurred page on a desktop. Used by search, the dashboard nudge, and reference chips. It closes itself on either thing a card can do out from under it: the route changing (an external link changes no path and leaves it open), and its entity ceasing to resolve, which is what deleting from the card's own menu does. Both lookups exclude trashed rows, like every list query
- `src/components/capture/QuickCapture.tsx` — one-step capture, opened by the dashboard's Capture button and ⌘/Ctrl+I (see [Universal Capture](#universal-capture))

### Task-specific components

- `src/components/tasks/TaskCard.tsx`
- `src/components/tasks/TaskMetadataEditor.tsx`
- `src/components/tasks/TaskFilterBar.tsx` / `TaskSortMenu.tsx`
- `src/components/shell/LoadMoreSentinel.tsx` — the end of a list with more to load, shared by Tasks, Events, Quotes and Bookmarks
- `src/components/tasks/ManageTagsLink.tsx` — the desktop header's link to `/tags`, also on Notes and Year
- `src/components/tasks/TasksPageSkeleton.tsx`

### Tracker-specific components

- `src/components/tracker/TrackerWorkspace.tsx`
- `src/components/tracker/TimeGrid.tsx` / `TimeGridSkeleton.tsx`
- `src/components/tracker/ActivityToolbar.tsx` / `ActivityPillStrip.tsx` / `FilterPill.tsx`
- `src/components/tracker/WeekNavigator.tsx` / `WeekViewSkeleton.tsx`
- `src/components/tracker/UndoButton.tsx`
- `src/components/tracker/FillYearDialog.tsx`
- `src/components/tracker/YearActivityGrid.tsx` / `YearRatingGrid.tsx` / `YearGridSkeletons.tsx`
- `src/components/tracker/YearViewControls.tsx` / `YearHighlightPins.tsx` / `YearSelect.tsx` / `year-insights.tsx`
- `src/components/tracker/ManageActivitiesDialog.tsx` / `ManageMoodsDialog.tsx`
- `src/components/tracker/widgets/*`

### Notes-specific components

- `src/components/notes/editor/*` — the single-document editor: `SingleBlockEditor` mount, the plain-DOM block NodeView (`blockNodeViewDom.ts`), the `taskLine`/`queryBlock` nodes, and the shared React overlays (`BlockMenuLayer`, `SlashMenuLayer`, `RefMenuLayer`, `TableToolbarLayer`)
- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts` / `NoteBlockEditorSlash.ts` — shared Tiptap nodes, marks, and extensions reused by the editor schema
- `src/components/notes/ReadOnlyBlockRenderer.tsx` — non-editable render of a page's blocks (peek/backlink previews) through the same schema
- `src/components/notes/BlockContextMenu.tsx`
- `src/components/notes/block-context-menu-options.ts`
- `src/components/notes/ManagePropertiesDialog.tsx`
- `src/components/notes/page/*` — the list, the open note, and the bars around it (see [Notes App Structure](#notes-app-structure))

### Library folders

- `src/lib/shared/apps.ts` — app registry behind the header, the app links, and search
- `src/lib/shared/destinations.ts` — the identity of each place that is not an app: Dash, day, year, graph, tags, trash
- `src/lib/shared/offline-shells.ts` — which precached page stands in for an address never opened on this device
- `src/lib/shared/auth.ts` — current-user lookup with session caching
- `src/lib/shared/share.ts` — parsing incoming share payloads and title generation
- `src/lib/shared/capture.ts` — pure capture classifier (`classifyShare`, `detectPlatform`, `looksLikeQuote`) plus `captureFields` / `fitCaptureFields` / `canSaveCapture`, which fit pasted text to each target; no DB imports so it stays testable
- `src/lib/shared/capture-actions.ts` — `buildCaptureInput` (the triage's shared fields → the fields the chosen target stores) + the `saveCapture` dispatcher that writes a capture into the chosen app (bookmark/quote/task/note) + `captureResultHref`
- `src/lib/shared/daily-pick.ts` — shared deterministic "of the day" primitives (`dayNumber`, `hashInt`, pool/index salts) reused by the quotes + bookmarks daily picks
- `src/lib/shared/debounced-update.ts` — debounced local writes and execute batching
- `src/lib/shared/draft.ts` — text typed into a new task or Quick capture and not saved yet, kept on the device until the form is saved or closed. In IndexedDB: `localStorage` reaches the disk seconds late, so an ended app loses it
- `src/lib/shared/logger.ts` — runtime logging abstraction
- `src/lib/shared/ranked-order.ts` — reusable LexoRank ordering helpers that can be shared across app groups
- `src/lib/shared/utils.ts` — shared UI/class/date/escapeHtml helpers
- `src/lib/shared/display-font.ts` — display-font options, storage key, and the `isDisplayFont` guard (see [Typography](#typography-and-display-font))
- `src/lib/shared/greeting.ts` — pure time-of-day greeting pools + `timeOfDayForHour` (used by the dashboard hero and the next-best-action picker)
- `src/lib/shared/motion.ts` — the shared Motion vocabulary (durations, easings, spring, variants); the single source of truth for animation feel, mirrored by the CSS `--motion-*` tokens (see [Motion system](#motion-system)). `still()` says whether the system asks for less movement, for code that moves things without Motion
- `src/lib/shared/item-colors.ts` — the 32 assignable color names shared by tags, tracker activities, and moods, with swatch, tag badge, grid cell, and chart/graph colors; stored names stay stable across all three. All of them are the one `hex`: `cell` is that fill under dark text, or white on the few deep colors. They are written as values because Tailwind 4's own colors of the same names are harsher
- Year-grid labels and other informational metadata use the full `text-muted-foreground` rather than reduced-opacity variants. `EntityPopup` puts the Task, Bookmark, Quote, and Event cards on a solid `bg-background` backing.
- `--background` in `src/app/globals.css` is `#fafafa` in light mode and `#050506` in dark. `--field-surface` (`bg-field`) sets search and form fields apart from the page and the cards; inline card editors, document titles, and the rich-text editor have no fill of their own.
- Every `textarea` breaks long words (`overflow-wrap: anywhere` in the base layer), so a long link in a `field-sizing-content` field wraps and its form keeps its width.
- `src/lib/dashboard/hero-action.ts` — pure rule+weighted-score picker (`chooseHeroAction`) for the hero's contextual nudge
- `src/lib/dashboard/day-ring.ts` — pure geometry of the dashboard's ring: `hourRuns`, `arcPath`, `nowPoint`, and `describeRing` for its spoken label
- `src/lib/tasks/task-groups.ts` — the grouped list's query and paging (see [Tasks App Structure](#tasks-app-structure))
- `src/lib/tasks/undo-state.ts` — completing a task with an exact way back
- `src/lib/tasks/colors.ts` — tag palette and class helpers backed by the shared item colors
- `src/lib/tasks/tasks.ts` — priority, due-date, and URL helpers (`normalizeUrl`/`getLinkHost`/`extractFirstUrl`); pure (no DB) so the capture classifier can import it
- `src/lib/tasks/create-task.ts` — `createTask(...)` (extracted from the inline INSERTs so share/capture share one path)
- `src/lib/tasks/tags.ts` — `createTag` and `ensureTagIdsByName`
- `src/lib/tags/*` — `entity-tags.ts` (membership), `manage-tags.ts` (rename, recolor, delete, restore), `tagged-items.ts` (the tag pages' SQL, addresses and row text); see [Tags](#tags)
- `src/lib/quotes/quotes.ts` / `quotes/daily.ts` — quote CRUD over the `kind:"quote"` system page (content `{ text, author, link, favorite }`; `updateQuote` takes a partial patch), and the favorites-weighted `pickDailyQuote`
- `src/lib/bookmarks/bookmarks.ts` / `bookmarks/daily.ts` / `bookmarks/metadata.ts` / `bookmarks/fetch-metadata.ts` / `bookmarks/ssrf.ts` — bookmark CRUD over the `kind:"bookmark"` system page, the unread-weighted `pickDailyBookmark`, the pure `parseMetadataHtml`, the SSRF host guard shared by both proxy routes, and `refreshBookmarkMetadata` (fills the title and stores the og:image as the bookmark's preview attachment, fetched through `fetchRemoteImage` to dodge CORS; `refreshBookmarkTitle` is the title+image wrapper). Two server routes back it: `src/app/api/bookmark-metadata/route.ts` (returns `{title,description,image,host}`; it streams until `</head>` or 1 MB — the cap only binds on pages whose head is mostly script). When scraping leaves the title or image empty it falls back to **oEmbed** (`src/lib/bookmarks/oembed.ts`), which is the only thing that works for a page rendered in the browser: YouTube serves a fetcher a shell with no og tags and an empty `<title>` whatever User-Agent it is asked with, so a video link had no title, description or image. An endpoint the page advertises (`<link type="application/json+oembed">`) is preferred, with a small table for providers like YouTube that advertise nothing. A discovered endpoint is chosen by the page — the one attacker-controlled URL this server fetches — so it must be **on the page's own host**, and still goes through the blocked-host guard: that guard alone would follow a redirect from a public host to a private one, and cross-host providers are the ones in the table, which we vetted. What counts as a gap is the point: `parseMetadataHtml` reports whether each value is the page's own answer (`og:`) or a site-level fallback (`<title>`, `name="description"`), because YouTube's shell says " - YouTube" and describes YouTube — non-empty and useless. So an `og:` value always wins, a site-level title loses to the provider's, and a site-level description is dropped only when the page said nothing about *itself* at all — no og:title and no og:image, the shell signature — since otherwise a `name="description"` is very likely the real thing (oEmbed carries none, and nothing beats boilerplate). A page that gave its own title and an image is never asked twice and `src/app/api/remote-image/route.ts` (streams the image bytes; shared with the notes editor's inline images)
- `src/lib/events/events.ts` / `events/schedule.ts` / `events/recall.ts` / `events/actions.ts` / `events/materialize.ts` — event + occurrence CRUD over the `kind:"event"` system page, the pure recurrence engine, the pure wording of gaps and due dates, the pure action-vocabulary helpers, and the on-mount reconciler that materializes due scheduled events into Tasks (see [Events App Structure](#events-app-structure))
- `src/lib/tracker/activities.ts` — tracker activity palette and cell/dot class helpers backed by the shared item colors
- `src/lib/tracker/ratings.ts` — `setDailyRating`, the one writer of a day's mood (insert, update or clear), used by `MoodPicker` and `useTimeGrid`. It asks the database for the saved row, so a day never gets two
- `src/lib/tracker/moods.ts` / `src/hooks/use-moods.ts` — the user-configurable, ordered mood scale (`moods` table): `DEFAULT_MOODS`, `moodByValue`/`moodHex`/`moodDotClass`, and `moodRange`/`moodTier` (good/bad-day classification computed from the scale's range). `daily_ratings.score` stores a mood's `value`.
- `src/lib/tracker/day-keys.ts` — UTC-naive/local date-key helpers, incl. `recentNaiveWindow` for the "logged in the last 2h" check
- `src/lib/tracker/hour-runs.ts` — pure painting helpers: joining hours into blocks, the hours a fast drag skipped, whether a stroke fills or clears, and the hour under a point
- `src/lib/tracker/pill-rows.ts` — splits a row of pills into two of even width
- `src/lib/tracker/year-insights.ts` — pure, DB-free year rollups for the tracker year views: `computeActivityYearInsights` (total hours, monthly totals, and a per-activity breakdown — hours/share, monthly trend, weekday pattern, cadence, peak month and recency — plus a sleep-per-night rollup; future-excluded via a UTC now-gate) and `computeMoodYearInsights` (average + coverage, monthly/weekday mood averages, a per-mood-level breakdown — days/share, monthly & weekday counts, streak, peak month, recency — and a weekly-rhythm summary; local-date gated). Rendered by `src/components/tracker/year-insights.tsx`
- `src/hooks/use-notes.ts` — local SQLite query hooks for note pages and blocks (excludes `properties.kind`-tagged system pages from Notes lists)
- `src/hooks/use-quotes.ts` / `src/hooks/use-bookmarks.ts` / `src/hooks/use-events.ts` — live query hooks reading the quote/bookmark/event blocks off their system page (a "settled" latch keeps the empty state from flashing during the page-id → query swap); `use-events.ts` also serves occurrences, per-subject aggregates, the action vocabulary, subject-label resolution, and `useEventMaterializer`
- `src/lib/links/tokens.ts` / `links.ts` / `resolve.ts` — the cross-app link layer: the `[[label|kind:id]]` token grammar (`parseRefTokens`/`stripRefs`/`formatRefToken`) with each kind's icon, label and `data-app` (`REF_KIND_ICON`/`REF_KIND_LABEL`/`REF_KIND_APP`), the generic reader/writer over `edges` (`reconcileEntityRefs`/`replaceEdges`/`deleteEntityEdges`, serialized per source id), and the opaque-id → `{kind,label}` resolver. See [Cross-App Links & References](#cross-app-links--references)
- `src/components/links/*` — `EntityRefNode` (shared inline chip Tiptap node), `RefField` (wraps a plain card field as a one-line rich editor hosting chips), `EntityRow` / `EntityList` (one entity as a list row, and the card that holds many), `LinkedFrom` (card "N linked" popover: local graph + linking-items list)
- `src/hooks/use-links.ts` / `use-entity-search.ts` — reactive backlinks (`useBacklinks`) and the shared all-entity `[[` search. `useEntitySearch` runs the ranked FTS query when the index is ready and falls back to the in-JS per-app match otherwise (see [Search](#search))
- `src/lib/search/*` + `src/hooks/use-search-index.ts` — the local full-text search layer: `derive-text.ts` (pure per-kind → `{title,body,aux}` derivation), `search-index.ts` (the FTS5 engine — probe, DDL, watermark reconcile, backfill, progress store), `query.ts` (`searchEntities` — the ranked query API for ⌘K + `[[`), `match-query.ts` (pure query parser + fuzzy + highlight helpers), `occurrences.ts` (`searchOccurrences` for the events timeline). `use-search-index.ts` binds the progress store to React. See [Search](#search)
- `src/components/SearchIndexProgressBar.tsx` — the one-time build indicator on the app header (renders nothing when idle)
- `src/lib/storage/*` + `src/hooks/use-attachment-url.ts` / `use-attachment.ts` / `use-entity-image.ts` — the file-attachment layer. Bytes live in a private Supabase Storage bucket (`attachments`), never in PowerSync — only the `attachments` metadata row syncs. `attachFile(file, {pageId}|{blockId})` caches the bytes locally (`local-blob-store.ts`, OPFS with an IndexedDB fallback) and inserts a `pending` row; a caller whose owner row isn't written yet splits that in two — `storeFileBytes`, then `insertAttachmentRow` once the owner exists — because a row uploaded ahead of its parent is refused by the foreign key and dropped, leaving the file on one device (`discardStoredBytes` drops bytes that never got a row, which is the whole cleanup since nothing else refers to them); `attachment-sync.ts` is a `db.onChange` reconciler (the sole bytes maintainer) that uploads pending rows (`UPLOAD_CONCURRENCY` at a time — independent requests that would otherwise queue one behind another on a vault import), resolves a view URL (local cache → download-and-cache), and sweeps Storage objects with no live row — the offline-safe cascade-delete backstop. `paths.ts` holds the pure path/validation/orphan helpers, and `remote-image.ts` is the one client path for pulling a remote image in through the `/api/remote-image` proxy: `fetchRemoteImage` for the bytes, and **`fetchPreviewImage`** — shared by a link card's thumbnail and a bookmark's preview — for a stored `og:image`, because all three steps have to agree. It bounds the image to 640px (`downscale.ts`) since an og:image is routinely 2400px for a card that draws it a tenth that wide, and the browser's one-pass reduction at that ratio uses its cheap filter, which makes a banner carrying text look ragged; stepping down by halves once, on the way in, is both sharper and a fraction of the bytes to sync. SVG and GIF are left alone (a vector already scales; a canvas keeps a GIF's first frame and silently drops the rest), and every failure path returns the original blob, so the worst case is the picture we already had. Re-encoding changes the format and `extFor` trusts a file name's extension over the mime type, so the original extension is dropped rather than left lying about the bytes. `blob-preview.ts` is a bounded in-memory cache (primed by `attachFile`, evicted oldest-first on an entry and byte budget) holding both the blob and **one stable object URL per attachment id**. It exists for two reasons, and a flicker-free paste needs both: reading bytes back out of the local store is async, so `NoteImageView` reads the URL *during render* rather than resolving in an effect (which paints a placeholder for a frame first); and the editor replaces its whole document whenever rows change — which rebuilds every `<img>` — so the src has to be a string the browser has already decoded. A URL minted per mount re-fetches and re-decodes on each of those rebuilds, which is visible. A shared URL needs shared ownership, so consumers `acquirePreviewUrl`/`releasePreviewUrl` and it is revoked only once nothing holds it *and* it has left the cache, deferred a tick so a remount that re-acquires cancels it (React's development double-mount does exactly that). `resolveUrl` still mints its own URL from the cached blob for callers that own their lifetime, and `useAttachmentUrl` swaps a re-resolved URL in *before* revoking the old one, so an upload finishing never blanks a live image. `deleteEntityAttachments(id, ctx?)` joins an entity's delete fan-out (see `deleteBookmark`, the block persister's DELETE, and `deleteNotePage`). Lookups: `useAttachmentUrl` (a row → a viewable URL), `useAttachment` (one row by id — how an inline image resolves, since it carries an attachment id rather than an owning entity id), `useImageSource` (the whole chain — preview → id → row — shared by every surface that renders a stored image from an id alone), `useEntityImages(ids)` (the first image for each of a list's entities, batched — one query for every card on screen, asking `block_id` and `page_id` as two branches of a `UNION ALL` so both stay indexed) and `useEntityImage` (the same for one entity). Surfaces: the notes editor's inline images and page banners (see [Notes App Structure](#notes-app-structure)), the Files list at a note's foot (`NoteFoot.tsx` — add, open, delete; it lists every file on the page, so a block-owned inline image shows as "In the page" and can only be removed by deleting the image itself), and bookmark preview images (the list calls `useEntityImages` and hands each card its row; `BookmarkCard` only resolves the URL)
- `src/lib/shared/trash.ts` + `src/hooks/use-trash.ts` / `use-trash-action.ts` + `src/components/toast/ToastProvider.tsx` — the shared soft-delete (trash) layer. Deleting a bookmark/quote/event/note-page/task stamps a reversible marker — `blocks.deleted_at` / `pages.deleted_at`, or `tasks.state='trashed'` — instead of destroying rows; relationships (edges/tags/attachments/occurrences) survive so a restore is lossless. `softDeleteEntity`/`restoreEntity` flip the marker (bumping `updated_at` so the search reconciler catches it) and cascade the occurrence log; `purgeEntity` delegates to the existing hard-delete functions for the real fan-out. Every list/search query gains `deleted_at IS NULL` (the central `useSystemPageBlocks` seam covers bookmarks/quotes/events). `useTrashAction` (via the app-wide `ToastProvider`, mounted in `layout.tsx`) is the delete→undo-toast entry point every card calls; `useTrashedItems` feeds the global `/trash` page, reachable from the More menu, Settings and ⌘K. It groups items by when they were deleted (Today, This week, This month, Earlier), each row in its own app's color with Restore and Delete. Its bulk controls (Select, Restore all, Delete all, and Restore/Delete over a selection) sit in a toolbar above the list at every width, since the header's `actions` slot renders on desktop only. Every permanent delete asks first, one item included, and deletes only the items the question was opened for. `purgeEntities`/`restoreEntities` run a list one at a time, since each purge is a fan-out across several tables; the caller passes a snapshot because the reactive list shrinks as they land, and the selection is read off the live list so an item removed on another device drops out instead of being acted on twice. Note *blocks* are excluded (the editor owns them); trash covers note *pages*.
- `src/hooks/use-derived-state.ts` — `useDerivedState(source, transform)`: local editable state that re-syncs from a prop via adjust-during-render (the endorsed alternative to a setState-in-effect), used by `TaskCard`
- `src/hooks/use-display-font.ts` — reads/writes the selected display font via `useSyncExternalStore` + `localStorage`, applying it to `<body data-display-font>`
- `src/hooks/use-settled-timestamp.ts` — page-keyed timestamp display that keeps the last settled value while debounced writes are pending, adopts the DB timestamp once writes finish, and refreshes relative labels on the shared time tick; the hook owns page changes rather than requiring a reset effect from its caller
- `src/hooks/use-edge-swipe.ts` — edge swipes on a phone; on an open note the left edge opens the pages and the right edge the outline; `data-no-edge-swipe` opts an area out
- `src/hooks/use-swipe-action.ts` — swipe a card right to act on it (touch, under 640px). It may start on a button, which it then does not press; it leaves fields, `data-no-swipe`, a field being edited and sideways scrollers alone
- `src/hooks/use-completed-toast.ts` — the "Completed" toast and its Undo, shared by `TaskCard` and `useCompleteTask`
- `src/hooks/use-complete-task.ts` — completes a task with its subtasks and linked events, for the dashboard and a task shown in a note
- `src/hooks/use-tagged-items.ts` — `useTagUsage` and `useTaggedItems`, the reads behind the tag pages
- `src/hooks/use-page-nav-stack.ts` — the trail of pages behind the path above a note, kept in `sessionStorage`
- `src/hooks/use-property-definitions.ts` — reactive query hook for workspace property definitions
- `src/hooks/use-optimistic-value.ts` — generic optimistic-override hook (keyed on a serialized upstream snapshot) for edits that render before a DB write round-trips; `NotePageProperties` uses it for the page-level custom-value map. It clears whenever the upstream changes, so it is wrong for a field while it is being typed in: a debounced write landing mid-edit replaces the upstream with an older copy. A field holds its own draft while focused instead (`PropertyValueEditor`)
- `src/hooks/use-greeting.ts` — snapshots the greeting/date once per mount
- `src/hooks/use-hero-action.ts` — gathers live signals (tasks, recent tracking, mood, journal) and returns the chosen nudge, the most-relevant task, which day the mood row asks about, and `ready`
- `src/hooks/use-today-hours.ts` — today's hours for the ring and the hours section, with the clock read again each minute
- `src/lib/notes/notes-content.ts` — note document normalization, serialization (including math nodes), and plain-text extraction
- `src/lib/notes/notes-tree.ts` — tree building and visible block ordering helpers for note blocks
- `src/lib/notes/banner.ts` — a page's banner image: reading it out of `pages.properties`, writing it back, storing a picked file or a remote URL, and the drag-to-crop maths — see [Notes App Structure](#notes-app-structure)
- `src/lib/notes/import/*` — the Logseq/markdown importer: `logseq-normalize` (Logseq syntax → plain markdown, pure), `page-properties` (`key:: value` reading and reference unwrapping), `property-mapping` / `tag-mapping` (censuses + suggested actions), `title-allocator` (filename → unique title), `asset-index` (image reference → picked file), `pick-markdown-files`, `scan-import` (the dry run), `run-import` (the writes). Everything but the last two is pure — see [Notes App Structure](#notes-app-structure)
- `src/lib/notes/editor/*` — the single-document editor's non-React core: `block-schema` (the `block` wrapper node + `blockContent` grouping), `block-document` (assemble rows → one doc / decompose doc → rows, incl. legacy `taskList` → task-block migration), `block-diff` (churn-minimal rank/write diff), `block-persister` (debounced save + remote reconcile), `block-commands` (native split/merge/indent/outdent, over every selected block for the last two), `block-id-plugin` (stable block ids), `block-normalize` (one-content-node-per-block invariant), `slash-single` (slash detect/apply: a date goes in where it was typed, a heading or checkbox changes its line and keeps the words, a table or divider opens below), `markdown-paste` (parse pasted raw markdown text → block/`taskLine` nodes; detection + insertion for the editor's `handlePaste`, incl. `pasteUrlAsLink` which links a pasted bare URL `insertBlockNodes`, the shared insert, which puts blocks beside the caret's line rather than nesting them under it, and `copiedText`, the plain text of a copied selection; a paste into code stays as it is), `image-insert` / `image-adopt` (inline images — see [Notes App Structure](#notes-app-structure)), and `extensions` (the assembled Tiptap extension list)
- `src/lib/notes/query-block-content.ts` — encode/decode codec between the query UI's `QueryBlockConfig` and the stored note document (config lives in a `queryBlock` node's attrs)
- `src/lib/notes/notes.ts` — note page CRUD, metadata writes, attachment upserts, edge reconciliation, and the `ensureSystemPage` helper (feature-owned pages; `createStarterBlock: false` for lazy-created surfaces like the journal)
- `src/lib/notes/system-pages.ts` — deterministic ids for "system pages": notes pages tagged with `properties.kind` (e.g. `journal`) and located by `uuidv5(kind:userId:key)`, so features can reuse the notes store while staying hidden from `/notes`
- `src/lib/notes/page-nav-stack.ts` — pure trail logic (`pushEntry`, `popToEntry`, `stepTo`): going to a page already on the trail shortens it
- `src/lib/notes/tag-directory.ts` — the tags in use on notes, each with its pages
- `src/lib/notes/editor/note-tools.ts` — the phone toolbar's commands: `openInsertMenu`, `startLink`, `toggleChecklist`
- `src/lib/notes/properties.ts` — CRUD operations for property definitions and custom property value parsing

### PowerSync integration

- `src/lib/powersync/AppSchema.ts` — local schema definition, including each table's **local indexes**. These exist only in this device's SQLite file: PowerSync builds them over the same `json_extract` expression its views select, so a query written against a view uses them, and adding one needs no Supabase column, sync-rule change or migration — the next launch rebuilds it. An index earns its place when its predicate is *selective* and its query runs on a screen opened often or re-runs on every write to its table; a filter that matches most rows gains nothing, because the planner won't choose the index. Two traps: an `OR` across two columns makes SQLite abandon both indexes and scan (ask the two columns as branches of a `UNION ALL` instead — see `useEntityImages`), and every index is paid for on each insert
- `src/lib/powersync/db.ts` — database instance and lifecycle: `initLocal` (opens local SQLite, then ensures + primes the search index), `connectCloud`, `reconnectCloud`, `resetLocalDatabase` (drops the search index so it rebuilds)
- `src/lib/powersync/SupabaseConnector.ts` — sync connector implementation. `uploadData` pulls up to `CRUD_BATCH_LIMIT` (1000) CRUD entries per call — it is called again while anything is left, so this only decides how many round trips a bulk write costs — collapses them to one net op per (table, id), and executes them **per table** in `UPSERT_CHUNK`/`DELETE_CHUNK` sized requests (a thousand rows of block content is several MB, and PostgREST puts delete ids in the URL). Grouping per table which loses the order the local writes were made in — so `upload-helpers.ts` holds the order it has to be put back into: `PUT_TABLE_ORDER` sends a parent table before anything that references it (`pages` → `blocks` → `attachments`, `tags` → `entity_tags`), `DELETE_TABLE_ORDER` the reverse. **A table with a cross-table foreign key must be listed**: anything absent sorts last, alphabetically, and a child row that reaches Supabase before its parent is refused (SQLSTATE 23503). `upsertOneByOne` drops it only if its parent is gone from this device too, a genuine create/delete race, and otherwise sets it aside. The server's SQLSTATE is the only thing separating "retry this" from "this can never work". A data, integrity or access error (`isFatalResponseCode` — classes 22, 23, 42) sets aside that one row and uploads the rest, since the queue is strictly ordered and one unsatisfiable op otherwise blocks every write behind it forever; a refused bulk upsert is repeated row by row to find it. Anything else is rethrown as an `UploadError` carrying the code, and the batch is retried. Signed out, nothing is sent and the queue waits. `src/lib/powersync/rejected-uploads.ts` keeps the refused changes in the local-only `rejected_uploads` table, because the next download overwrites the local row; Settings lists them, to try again or discard.
- Ordering within a table, and across batches, comes from the op order — which is the order of the local writes. So **a row must be written locally after the row it points at**: see `storeFileBytes`/`insertAttachmentRow` in the attachment layer, and the note importer, which writes its `attachments` rows after the page's own transaction.

### Tests

- `tests/notes/*` — notes-specific Vitest suites
- `tests/tasks/*` — task-specific Vitest suites
- `tests/tracker/*` — tracker-specific Vitest suites
- `tests/quotes/*` / `tests/bookmarks/*` — quotes/bookmarks daily-pick + metadata suites
- `tests/events/*` — the recurrence-engine (`schedule.ts`), action-vocabulary (`actions.ts`), and event/occurrence parse (`events.ts`) suites
- `tests/links/*` — the cross-app reference token grammar (`tokens.ts`)
- `tests/search/*` — search text derivation (`derive-text.ts`) and the pure query grammar / fuzzy / highlight helpers (`match-query.ts`)
- `tests/tags/*` — tag membership, edits, and the tag pages' SQL on a real SQLite (`sqlite.helpers.ts`)
- `tests/dashboard/*` / `tests/day/*` / `tests/highlights/*` / `tests/shell/*` — the dashboard, the Day page, highlights and the year page, and the shared shell
- `tests/shared/*` — shared fixtures, builders, and assertions reused across app groups (incl. the capture classifier)
- `tests/README.md` — current suite map and short descriptions of what each test file covers

### Notes App Structure

Routing (path-based, shell in the layout):

- URLs are path-based: `/notes` (overview), `/notes/<id>` (a note) — no `?page=`/`?view=` query params or fallbacks. The graph is not one of them: it maps every app, so it lives at `/graph` (`src/app/graph/page.tsx`), outside the notes shell. The route is an optional catch-all `src/app/notes/[[...slug]]/page.tsx`, but the page itself returns `null`.
- **A surface waits for its data once.** A watched query re-runs whenever a table it reads is written, and reports `isFetching` while it does; `isLoading` means "no result yet" and goes back up when the query is mounted afresh, which a route change does. Gating a screen on either raw flag sends it back to a skeleton while it already has rows on screen, and returning to it looks like opening it for the first time. `src/hooks/use-settled.ts` turns that into "has loaded at least once"; use it for any surface-level gate (`useSystemPageBlocks` feeds it `isLoading || isFetching`, which is the pair to latch on)
- **A page's summary costs a block read.** `NOTE_PAGE_SELECT` carries a correlated subquery pulling the first block's JSON per page, which is right for a handful of cards and wrong for every page in the vault. `useAllNotePages` (always mounted — it feeds the wikilink title index) uses `NOTE_PAGE_COLUMNS` without it; `useAllNotePagesWithPreview(enabled)` is the summary-bearing list, taken only by the page-search popup while it is open and by the command palette, which only mounts when open
- **A screen you come back to should already be there.** Leaving an app unmounts its screen and closes every query it was watching, so returning rebuilds them from nothing — a skeleton on every navigation, which is the difference between an app and a website. `src/hooks/use-cached-query.ts` keeps the rows each query last settled on outside React, keyed by the query and its parameters, and a remount paints them while the real query re-runs. Use it for any query that decides what a screen first shows, except one that seeds an editor, which must start from current rows. A note is one of those, so it is read ahead instead: `preloadNote()` reads it before the screen changes (300ms at most), and `keep: false` shows those rows once and forgets them. Without that the old screen leaves for an empty page. Open a note through `dispatchOpenEntity("note", id)` or `useNotesNavigation`, which do this; a plain link doesn't, so `EntityRow` hands a press on its link to the first. The Notes list has no earlier visit to remember the first time, so `preloadNotesList()` reads it once the app is up. Keep its parameters the same between visits: a clock time in them makes every visit a new query, so Dash's nudge asks from the start of the hour. It also serves screen-level lists: Trash's three lists and Graph's edge, task, and journal queries join the cached notes and system-page lists. Event detail also caches its event lookup by id, occurrence timeline, and aggregate so a return visit can render the detail and timeline immediately. Its `isLoading` means "nothing to show", and its optional `isFetching` is false while remembered rows are shown; the occurrence hook still guards an uncached first load against a premature "not found". Don't keep the `WatchedQuery` itself alive between mounts: a live query re-runs on every write to the tables it reads, so every screen ever visited would go on querying in the background. Remembered rows are only ever shown to the query that produced them, and only while that query has no result of its own; `clearRememberedQueries()` runs on a local reset and on sign-out, where the rows describe a database or an account that is no longer there. The user id is cached too: `cachedUserIdOrNull()` gives `useCurrentUserId` its value at once after anything has resolved it, so a screen that derives a system page from it can query on its first render
- **One query for a list, not one per row.** A hook that reads a row's companion data — its tags, its preview image — belongs on the list, keyed by every visible id, not inside the card. Twenty cards each running their own lookup is twenty live queries that all re-run whenever anything writes to that table. `useEntityTags(ids)` and `useEntityImages(ids)` both return a `Map` the list indexes into; measured, batching the bookmark cards' image lookup took 20 cards from 13 ms to 0.04 ms
- The whole workspace UI lives in `src/components/notes/page/NotesWorkspace.tsx`, mounted by `src/app/notes/layout.tsx`. Because it sits in the **layout**, it persists across surface changes (list ↔ note is just a param change) and, crucially, **above the route loading boundary** — so navigating between notes never unmounts and re-skeletons the pages panel. `loading.tsx` returns `null` for the same reason (a full-page skeleton there would flash over the panel); a cold load is covered by `AppBootSkeleton`. `NotesWorkspace` derives its surface from `usePathname()`.
- Page cards navigate via the in-app transition: `selectPageOnClick` intercepts a plain left-click and lets cmd/ctrl/middle-click open a new tab.

Responsibilities:

- Draws the list or the open note, from the path (see Routing above).
- Keeps whether the desktop notes panel is shown in `useNotesLayoutState` (a `useSyncExternalStore`-backed `localStorage` store, shown in the server snapshot so hydration stays consistent), beside the open state of its groups, the phone's drawer and the outline sheet.
- Reads pages, blocks, backlinks, attachments, and mentions from local SQLite through `src/hooks/use-notes.ts`.
- Resolves note page tag ids from the `entity_tags` table (batched via `useEntityTags`) through the shared `tags` table.
- Supports custom page properties stored in `pages.properties.custom`, resolved against workspace-wide `property_definitions`.
- Uses `ManagePropertiesDialog` for workspace-wide property definition CRUD (create, rename, delete, emoji icons, and select-option editing).
- Preserves the shared header-first loading model used across the app.
- The page is edited as ONE ProseMirror/Tiptap document (`SingleBlockEditor`): each `blocks` row is a `block` node, so split/merge/indent/nesting/selection/undo are all native ProseMirror behavior (one undo timeline — Ctrl+Z and the toolbar buttons are identical). The block-row DB model is unchanged; a persister assembles rows → doc on load and decomposes doc → rows on save.

Key modules:

- `src/components/notes/page/*`
  - **The list:** `NotesListBar` (search or create, and a strip of tags with counts) over `NotesOverview` (favorites and recent notes as rows, gallery or timeline). `ViewSwitch` (over the shared `src/components/shell/ViewSwitch.tsx`, as in Bookmarks) picks the layout, on the first group's heading row. On a phone Graph has a button beside the search field; on a desktop the header holds Tags, Properties and Graph. The main button, "New note", opens `NotesPageSearchPopup` with `purpose="new"`: creating comes before the matches, and "Start without a title" makes an untitled note.
  - **An open note:** `NotePageShell` (mounted afresh per page) holds the note's drafts and actions and reports them up as a `NotePageShellHandle`; `NotesWorkspace` draws the bars from it. `NotesEditorContent` stacks the note itself: banner, `NoteHead` (icon, title, summary, tags), properties, the editor, then `NoteFoot`. It waits for the page, its blocks, files, tags and property definitions together, then shows all of it at once (`.note-arrive`); the editor takes the shell's rows (`blocks`) rather than read them again.
  - `NoteBars.tsx` — `NoteDesktopBar` (notes panel toggle, path, edited time, undo and redo, outline, favorite, note menu), `NotePhoneBar` (Notes, edited time, outline, favorite, More, with the path beneath), and `NoteTools`, the phone's toolbar in place of the app links: add a block, link, checklist, text color, tags, undo, redo. A locked note has only Unlock there. It rides above the keyboard and leaves the caret where it is. The note menu holds Find in note, Fold all, Lock note, Log an event, the copies, Share, Shortcuts, and Delete note.
  - `NotesPagesPanel.tsx` — the other notes: search, favorites, recently opened, and tags with their notes (twelve each, then a link to the tag's page). A 272px column on a desktop, `NotesPagesDrawer` on a phone.
  - `NoteOutline.tsx` — the note's headings: in the margin beside the text where there is room (from 1310px with the notes panel, 1040px without), otherwise in an "In this note" sheet.
  - `NoteSectionBar.tsx` — the heading of the part being read, pinned over the text at every width. One bar rather than sticky headings, since a heading and its text are mostly siblings and a sticky one would have nothing to stick within.
  - `NoteFoot.tsx` — what stands under the text: Linked from (notes with the words around the link, then other apps' items; eight, then "Show all") beside `LocalGraphPanel`, which is built only when it is close to view; Mentioned, not linked; Files; Logged here (`OccurrenceLog`); and the created date with the blocks, words and reading time.

- `src/components/notes/editor/SingleBlockEditor.tsx` + `useSingleBlockEditor.ts`
  - Mounts one Tiptap editor for the whole page from the block rows, owns the persister lifecycle + remote reconcile, and routes the structural keys (Enter/Tab/Backspace/Delete) through `editorProps.handleKeyDown` so block-level behavior beats plugin keymaps. Typing with a whole block selected (a divider, an image) goes on a new line under it (`typeBelowBlock`) rather than replacing it. Also handles `[[page]]` reference click/hover.

- `src/components/notes/editor/blockNodeViewDom.ts`
  - Plain-DOM NodeView for the `block` wrapper (a hover grip that opens the block menu, and the fold mark). It names the kind of each block (`data-kind`: text, heading, todo, rule or box), and `globals.css` spaces blocks by that alone. A new block that draws a box needs no margin of its own. Plain DOM instead of a React NodeView per block keeps large pages fast; a single shared React `BlockMenuLayer` renders the actual menu.

- `src/components/notes/editor/BlockMenuLayer.tsx` / `SlashMenuLayer.tsx` / `RefMenuLayer.tsx` / `TableToolbarLayer.tsx` / `LinkMenuLayer.tsx`
  - One shared React overlay each (not per block): the grip's block menu (text styles, Style, the four moves, delete, each named; a move that can't be made stays greyed in its place), the caret-anchored slash-command menu, the `[[`-triggered reference autocomplete, and the table menu (a row or column on either side, or delete one), whose button sits inside the row being edited, in room the last column keeps for it. All of them use the `EDITOR_MENU_*` classes in `menu-position.tsx`. The slash menu opens on a `/` that starts a line or follows a space, in text, headings and checkboxes; only typing opens it, and Escape keeps it shut for that `/`. In a table cell or a quote it offers dates only. `RefMenuLayer` searches **all entities** and inserts an `entityRef` chip node bound to the target id; it's portalled to `<body>` and re-anchors on scroll (see [Cross-App Links & References](#cross-app-links--references)). Shared with the cards' `RefField`.

- `src/components/notes/editor/menu-position.tsx`
  - Where the editor's menus go: `menuBounds` is the part of the window no bar or keyboard covers, `placeMenu` fits a menu above or below its anchor and cuts its height when neither side has room, and `AnchoredMenu` is the box they all use.

- `src/components/notes/MarkdownCheatsheetDialog.tsx`
  - Reference popup (opened from the note menu's "Shortcuts" item) listing every markdown/keyboard shortcut, grouped.

- `src/components/notes/graph/*` + `src/hooks/use-note-graph.ts` + `src/lib/notes/graph.ts`
  - A universal, Obsidian-style graph of the vault: **one node per item** — every note page plus any task/bookmark/quote/event that participates in a link (see [Cross-App Links & References](#cross-app-links--references)). `graph.ts` holds pure helpers (`buildGraph` builds an undirected, deduped, weighted node graph from resolved reference edges; `neighborhood` BFS; `isOrphan`); `use-note-graph.ts` is the reactive model — it resolves both endpoints of each `edges` row (`type IN ('ref','page_ref')`) to a node, colours notes by their first tag (other kinds take their app's accent on the canvas), surfaces linked items as nodes, and **collapses every unlinked item into one per-kind cluster** (`GraphCluster { kind, count, nodes }`) so an isolated node never litters the canvas — a cluster expands to its members when opened. `useGraphLayout` finds each item's place with `d3-force` in short slices, draws nothing until it is done, and keeps the places while the app is open, so the graph never moves by itself. `NotesGraphCanvas` draws SVG. Pan and pinch write the camera straight to the page; React only follows to choose icons and names (`pickLabels`: 12px at any zoom, never over each other, most linked first). Clusters stand beside the linked items (`dockPucks`). A tap lights an item and its links and shows `GraphCard`, whose Open goes to the note or `EntityPopup`; a second tap opens it too. A mouse drags a node, a finger always pans. `NotesGraphView` holds find (`findNodes`), the filters and the chosen item, and remembers them and the camera until the app closes. `GraphControls` is the header's second row: find, "Items with no links" and "Links away", which a phone keeps in a "Graph options" sheet with `GraphKey`, the key of apps and note tags that also filters. Inside an open cluster the row holds its find and the way back, and on a phone the tag filter. Because it maps every app, the graph is reached app-wide: the More menu, ⌘K, the notes list, and the "Graph" link under a note's own graph all open `/graph` (`next.config.ts` redirects `/notes/graph` there). `LocalGraphPanel` reuses the engine (mini variant, one node size on the screen at any zoom; a tap opens the item) at a note's foot and behind each card's `LinkedFrom` popover; it renders nothing for an item linked to nothing. Node size scales with degree in the full graph only; the mini graph is uniform. Only resolved links exist as edges, so links to not-yet-created pages don't appear.

- `src/components/notes/editor/TaskLineNode.ts` / `QueryBlockNode.tsx`
  - `taskLine` is a single checkbox line — each checklist item is its OWN block (`blockType: "task"`), no `taskList` wrapper. `queryBlock` is an atom NodeView rendering the existing `QueryBlockView`.

- **Markdown / Logseq import** — `src/lib/notes/import/*` + `src/components/notes/page/ImportLogseqDialog.tsx`
  - Row rendering lives in `ImportMappingRows.tsx`: one set of cells placed by row and column, so a phone gets a stacked layout (title, then path, then detail; the action select full-width) and a wide screen gets fixed columns that line up down a long list — and each closed select renders its own label (base-ui's `Select.Value` shows the raw *value* otherwise, surfacing encodings like `create:text`). Actions read as sentences with an icon per kind — built-in, existing, create, ignore — and a row whose action needs no name shows what will happen instead of an empty input.
  - Reached from **Settings → Data**, and only there: Settings is reachable on every surface (the header gear or the More menu on desktop, the More menu on a phone), so an item of its own would be both a duplicate entry point and a second mount of the dialog. Settings closes when it opens, so the dialog is mounted in `AppHeader` beside `SettingsDialog` (and only while open, since it queries every page, definition and tag) — mounting it inside Settings would unmount it mid-import. Four steps: **pick** a folder (`webkitdirectory`, so `webkitRelativePath` lets an image reference find its asset) or files → **scan** → **review** → **map** → run. Picking `pages/` instead of the vault root is an easy and quiet mistake — every note imports and every local image is simply absent — so the review step says so when the pick holds no `assets/` file and a banner failed to resolve.
  - **The scan is a real dry run.** Every file is read, normalized and parsed before anything is shown, so a per-file status (`ready` / `journal` / `already` / `notMarkdown` / `empty` / `failed`) is a fact rather than a guess from the extension. Only the verdict is kept — holding every parsed document would balloon memory on a large vault, and re-parsing at write time is the cheap half. `scan-import.ts`.
  - **Mapping runs after selection**, deliberately: it decides which tags and `property_definitions` get created, and those must reflect the files actually chosen. `property-mapping.ts` and `tag-mapping.ts` census the keys and values and *suggest* an action per row; the dialog shows the census and every row is overridable, so nothing is decided silently at write time. A key matching an existing definition (or a value matching an existing tag) maps onto it rather than making a twin, which is also what makes a second import idempotent — and the action carries that definition's **type**, so a `date::` mapped onto a Date property lands as an ISO day rather than a string the panel can't render. Folder tags never appear as rows, so they go through `tagNameFor` (the same hyphenation the screen insists on) and the checkbox says so. `tagDecisionProblem` blocks the run on either bad name a created tag can have: **cleared** (`ensureTagIdsByName` skips blanks, so it would create nothing and every page carrying the value would lose its tag in silence) or **spaced** (the `tag:<name>` search prefix stops at a space, so the tag it creates can never be found that way). Several of a real vault's values are page titles, which have spaces by nature, so the footer offers to hyphenate every spaced name at once — the block is a decision to make, not the same edit five times. The offending row carries the amber input and the suggestion.
  - **The Logseq layer is text-to-text.** `logseq-normalize.ts` rewrites what Logseq adds on top of markdown — leading `key:: value` page properties split off, block-level bookkeeping (`id::`, `collapsed::`, drawers) stripped, `{{embed [[X]]}}` → `[[X]]`, `- TODO/DONE foo` → `- [ ]`/`- [x]` — then hands plain markdown to `markdownToBlockNodes`. **No Logseq-specific structural code exists**: `listItemBlock` (`markdown-paste.ts:161-196`) already maps an outliner correctly, nesting a bullet's extra paragraphs as child blocks. What can't be translated (`{{query}}`, `((block refs))`, org blocks) is left as text and *counted*, and the count is what the picker shows beside a file.
  - **Titles come from the basename**, `___` → `/` and percent-decoded (`title-allocator.ts`): a Logseq `[[link]]` targets the basename, and the title is the key `reconcileEntityRefs` matches on, so a path-shaped title would break every link. Titles are globally unique and `createNotePage` *throws* on a collision after a full table scan, so the import prefetches every title once and allocates in memory — which also settles clashes between two files in the same batch. **The review step previews that**: it runs the same allocator over the selection in import order, so a file that will be renamed says so (and whether it clashed with an existing page or with another file in the batch) rather than being suffixed silently at write time.
  - **Writes are one transaction per file** (`run-import.ts` → `createNotePageFromBlockNodes` in `notes.ts`): page, blocks and tags together, so a malformed file costs only itself. It passes `deferEdges`, because reconciling inside the transaction reads every page title *per block* to build edges the second pass replaces anyway. Nothing awaiting I/O runs inside a write lock. Block ids are stamped *before* anything is written (`stampBlockIds`), because an image's file is stored against the block that owns it. The bytes are cached before the transaction and the `attachments` rows written after it, so no row can reach the server ahead of its block; a failed page write just drops the cached bytes, which nothing references and nothing has uploaded. `properties.kind` must stay absent or the page is hidden from `/notes`, search, graph and trash.
  - **Links resolve in a second pass.** `reconcileEntityRefs` silently drops a `[[Title]]` whose page doesn't exist yet, so a file linking to one imported later would lose the edge. Once every page is in, each imported block is reconciled again against a title index built once (`buildTitleIndex`, `src/lib/links/links.ts`) — without it, reconciling reads all page titles *per block*.
  - **Images come from two places.** A reference that resolves to a picked file is stored from disk; one that lives at a URL is fetched through `/api/remote-image` when the "download remote images" box is ticked (on by default, with the count from the scan, since a vault's images are often mostly remote). Left hotlinked they need the network on every read and are only pulled in page by page as each is opened by the editor's adopt pass. A downloaded image keeps its `src` so the original URL survives a markdown export; a local one drops it. Anything that can't be fetched keeps its hotlink, and the adopt pass can still try later.
  - **Banners come across as banners.** `banner::` maps to the page banner (a page attachment whose id lands in `properties.banner`) and `banner-align::` to its crop — `bannerAlignPercent` reads the percentages a real vault holds as well as CSS keywords, so a page arrives cropped the way it was left. A remote `banner::` goes through the same download step as a remote image and counts toward its total. The scan resolves each ref up front (`banner: "local" | "remote" | "missing"`), because a vault can name an asset it no longer holds: those files say `banner missing` in the review list and arrive without one, never with a `banner` key pointing at a file that was never stored.
  - Each page records `properties.importedFrom` + `importedAt`, which drives the `already imported` status; `properties.importedFrontmatter` holds unmapped keys (stored, not shown). The whole batch is undoable, and the undo **outlives the dialog** — you only know whether an import worked after opening a few pages. Every page is stamped with one `properties.importedBatch` per run (per-file timestamps differ by milliseconds and are no use for finding "the last import"), so `undo-import.ts` rebuilds the batch by query rather than holding ids in component state. Three affordances, same soft delete: an **Undo import** button on the done step, a 30s toast for right after closing, and **Settings → Data → "Undo last import"** showing the count and age. All call `softDeleteEntity` per page, so blocks, tags, links and stored images survive and each page is individually restorable from `/trash` — undoing an import is itself reversible. A batch whose pages are all trashed drops out of the query, so the button can't show a stale count.
  - Dropping a `.md` onto an open note inserts it inline at the drop point — the same normalizer, then the existing `insertMarkdown` (`useSingleBlockEditor.ts` `handleDrop`).

- **Copying a note** — the note's menu copies it as text, Markdown or an image. `exportNote` (`src/lib/notes/note-export.ts`) writes the first two from the live editor, with a nested block as a list item, which is what a pasted list becomes. `pictureOfNote` (`src/lib/notes/note-image.ts`) copies the page out of sight, removes everything classed `not-in-picture`, and draws it with `html-to-image`. A long note is drawn less sharp, and one no canvas can hold is refused. Give any new control on the note page that class
- **Link preview cards** — `src/lib/notes/link-embed.ts` + `src/lib/notes/editor/link-embed-insert.ts` + `src/components/notes/editor/LinkEmbedNode.tsx`
  - `/embed` asks for a web address and turns it into a card: title, description, host and thumbnail. The `linkEmbed` node is an atom in the `blockContent` group, so it sits in a `block` wrapper like any other block-level content, and its attrs *are* the card — **a snapshot taken once, never re-fetched**, so a note opens the same offline as online and reads the same a year later. The thumbnail is stored as a block-owned attachment and resolves through `useImageSource`, exactly as an inline image does
  - Metadata comes from `/api/bookmark-metadata`, the same auth-gated, SSRF-guarded proxy bookmarks use, and the image through `fetchRemoteImage`. **Every lookup is allowed to fail**: no metadata, a host that won't serve its image, or no network each give a thinner card rather than none — the URL and its host are always enough to show something and to click through
  - A thumbnail goes through `fetchPreviewImage` (`src/lib/storage/remote-image.ts`), which every stored `og:image` shares with a bookmark's preview — see the attachment layer below for what it does and why
  - The write order is `image-insert.ts`'s, for the same reason: mint the block id, cache the bytes under it, insert the block, flush so the `blocks` row lands, *then* write the `attachments` row — one written ahead of its parent is refused by the server's foreign key and stranded on one device. A failed insert discards the bytes, which is the whole cleanup
  - A card degrades to its URL in plain text (so edge reconcile and markdown round-trip keep the link, not a title that points nowhere) and to `[title](url)` in markdown; its title and description join the text the search index reads, which is the only copy of the linked page held here
  - A card carries its own hover actions (open, copy, edit, remove). Editing offers the address and the title, and they behave differently on purpose (`mergeLinkEmbedEdit`): the title is a label, yours to set and kept; changing the address makes everything else stale, so description, host and thumbnail are re-read (`refetchLinkEmbed`) and only a title you typed yourself survives. A relabel touches no network. Saving leaves the block owning exactly the thumbnail it shows (`keepOnlyBlockAttachment`) — not merely the one id being replaced, so a card that holds several older versions sheds them too; a new address with no picture of its own clears the block instead. Left behind they would be listed in the note's Files, which matches block-owned files whose block is alive, and nothing else would reclaim them: the orphan sweep looks for Storage objects with *no* live row, and Files deliberately won't delete a block-owned file, since that would strand the block pointing at it. A block that owns its files has to tidy its own history. The editor's link toolbar deliberately passes over one (`linkAt`): that toolbar edits a link *mark*, and a card is a node — there is no mark to change, and its rendered text spans a block, so the end position the toolbar infers from text length would run past the end of the document and make `removeMark` throw
  - **Pasting a URL makes a link**, not a card (`pasteUrlAsLink`). Embedding is deliberate, because a URL typed mid-sentence is the common case
- **Inline images** — `src/lib/notes/editor/image-insert.ts` / `image-adopt.ts` + `src/components/notes/editor/NoteImageView.tsx` + `src/hooks/use-attachment.ts`
  - The `image` node (`NotesImage`, in `NoteBlockEditorExtensions.ts`) carries an `attachmentId` attr pointing at a row in the attachment layer; `src` holds a plain URL for an image not yet stored. `NoteImageView` is the React NodeView that resolves whichever is set (`useAttachment` → `useAttachmentUrl`), shows a loading/missing/failed placeholder otherwise, and edits alt text. A blob URL must never be written into attrs — it's per-session and per-device, and attrs are persisted. The NodeView is attached in `extensions.ts` rather than on the node, so the node stays importable without dragging the db into it.
  - `insertImageFiles` is the single path behind paste (`handlePaste`, only when the clipboard carries no text — see `clipboardImageFiles`), drop (`handleDrop`, positioned with `posAtCoords`), and the `/image` slash command (`custom: "image-picker"`, handled in `SlashMenuLayer` like the date picker). It **mints the block id first**, caches the bytes under it, inserts the block carrying both ids, awaits `flushAllBlockDocumentPersisters()`, and only then writes the `attachments` row. That order is load-bearing twice over: because the `blocks` row lands immediately, removing the image produces a delete write and the persister's DELETE branch already drops the block's attachments — cleanup needs no code of its own; and because the row is written *after* the block's, the upload can't carry it to the server ahead of its parent. Nothing is recorded until the insert succeeds, so a failed write leaves no broken node and no row to undo. One image ⇒ one block (the node is block-level and `block-normalize` enforces one content node per block), which is what makes the entity-wide `deleteEntityAttachments(blockId)` correct.
  - `ImageAdopt` is a debounced pass that finds images still pointing at an `http(s)` URL (`findAdoptableImages`, pure over the doc JSON), downloads them through `fetchRemoteImage`, and records the attachment id (`adoptImage`, which takes the "point the node at it" step as a callback so its rollback is testable without an editor). It caches the bytes, then flushes the persisters and writes the `attachments` rows — an image it reaches may have been pasted seconds ago with its `blocks` row still on the debounce, and a row uploaded ahead of its block is dropped. One pass covers every URL route — the `![alt](url)` input rule, pasted markdown, and copying an image off a web page — instead of an async upgrade per route. It skips `data:`/`blob:` srcs and unstamped blocks, no-ops offline, and leaves the URL in place when a fetch fails.
  - **Both paths roll back a stored file that nothing ends up referencing** — a rejected insert slice, or a node that moved before the adopt pass could point at it. Nothing else would reclaim it: the persister's cascade needs a block row, and the orphan sweep only removes objects whose row is *gone*. In the adopt case a kept file is worse than a leak, since the image still carries its URL and the next pass would store another copy.

- **Page banner** — `src/lib/notes/banner.ts` + `src/components/notes/page/NotePageBanner.tsx`
  - A wide cover image above the page title. The bytes are an ordinary **page-owned attachment** (`attachFile(file, { pageId })`) and the page's `properties` JSON records which one it is: `banner` (the attachment id) and `bannerAlign` (the vertical crop as a percent, absent when centred). `attachments` has no role column, so this needs no schema change — and because the file is page-owned it syncs, appears in the note's Files marked "Banner", cascades on a hard delete and survives a soft one, so a page restored from the Trash keeps its banner.
  - `banner.ts` holds the model: `readPageBanner` / `writePageBanner` (clearing both keys when removed), `attachBannerFile` — which validates with `isAllowed` itself, since `pickImageFiles` validates nothing — `attachBannerFromUrl` (through the same `fetchRemoteImage` proxy as bookmark previews), and `nextAlignFromDrag`, pure so the drag maths is tested without a pointer.
  - Two components, because the two states belong in different places: `NotePageBanner` renders above the title with hover controls (reposition / replace / remove), and `AddBannerChip` sits in the heading, since there is nothing to hover over when a page has no banner. `NoteHead` takes it as a `bannerSlot`, so the heading stays unaware of banners.
  - **Replacing** a banner deletes the image it replaced (`bannerImageToDiscard` names the rule, since it decides a deletion) — by id, because a banner is stored against the *page* and clearing the page's attachments would take every file on it, and never when the same picture is chosen again, which the reuse-an-existing-image source makes possible. **Removing** a banner still only clears the property and keeps the file: "Remove banner" reads as taking it off the page, not as deleting a picture, and the file stays in the note's Files, where it can be deleted deliberately. Deleting it there clears the property in the same handler, and a banner whose row is gone renders nothing rather than a broken frame.
  - The gallery card shows it as a cover strip (`NoteCardCover` in `overview-views.tsx`), mounted only for a page that has one so a plain card runs no lookup — the same per-card cost `BookmarkCard` already pays through `useEntityImage`.

- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorSlash.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts`
  - Shared Tiptap building blocks reused by the single-document schema: reference decorations (`[[page refs]]` + `{date}` tokens) / date auto-format / markdown links / arrow replacement; markdown-typing input rules that create blocks — divider (`---`), image (`![alt](url)`), checkbox (`[]`/`[x]`), and block color (`!blue`/`!none`) — alongside the ones each node ships (headings, quote, code, math); inline (`$...$`) and block (`$$...$$`) math with KaTeX NodeViews; the slash command catalog (+ filter/group helpers, including `/math`, `/todo`, `/date`); the code block toolbar; and per-block background colors.

- `src/lib/notes/editor/block-persister.ts`
  - Debounced per-page persister (2s after the last key, 10s at most while typing goes on; a save that fails is tried again): decomposes the doc to rows, diffs against the last-known set (churn-minimal ranks, net-zero writes, failure retention), reconciles per-block edges, and merges remote row changes back into the open doc with `addToHistory:false`. `flushAllBlockDocumentPersisters()` flushes on `beforeunload`. An optional `deleteWhenEmpty` deletes the whole page when the doc is emptied (the journal uses it so a cleared day leaves nothing behind).
  - All block content shares one shape — a normalized note document. Query blocks store their config inside a `queryBlock` node's attrs (via `src/lib/notes/query-block-content.ts`), so nothing special-cases query content.

- `src/lib/notes/editor-document-helpers.ts`
  - `getResolvedPageReferenceAtPosition` — resolves the `[[title]]` under a cursor position (backs reference click/hover), plus related document helpers.

- `src/lib/notes/property-helpers.ts`
  - Property definition config parsing, property resolution, and option badge styling.

- `src/components/notes/BlockContextMenu.tsx`
  - `BlockContextMenuContent` — the positioning-free block-menu button row (type conversion, move, indent/outdent, delete), and `BlockStyleMenu`, its Style page, rendered by `BlockMenuLayer`.

- `src/components/notes/block-context-menu-options.ts`
  - Context menu option generation logic, providing block-type-aware action lists.

- `src/components/notes/NotesPageBreadcrumb.tsx`
  - The path above an open note, in both bars: Notes, the pages you came through, then the current one. `src/components/notes/page/useNotesNavigation.ts` builds the trail from presses, links and the browser's back button, over `src/hooks/use-page-nav-stack.ts`.

- `src/components/notes/QueryBlockView.tsx` / `QueryBlockFilters.tsx` / `QueryBlockCells.tsx`
  - Inline query block UI: filter builder, column selector, sorting, and cell renderers. Every choice in it opens the one `QueryMenu` (`QueryBlockMenu.tsx`). Each filter is a small chip that reads as a phrase (`FilterChip`), and its fields open under it. A filter with no value yet is skipped, numbers are compared as numbers, and "is any of" holds several options. Query blocks display filtered views of pages with property columns.
  - Config is encoded/decoded through `src/lib/notes/query-block-content.ts`; the result table sizes columns from shared width constants so rows span the full scrollable width.
  - Inline cell and tag edits are optimistic via `src/hooks/use-optimistic-value.ts`, and tag cells reuse the shared `TagSelector`.

- `src/components/notes/PagePeekPopover.tsx`
  - Page peek preview shown on hover, or on a tap on a touch screen, over page reference links.

Additional notes editor behavior:

- **Sticky headings** — heading blocks stick to the top of the scroll viewport for orientation in long documents.
- **Block style** — the block (grip) menu's one Style entry: a color, or a callout. The colors are `INK_COLORS`, the same ones words and highlights take, named after item colors; each has one pair of values in `globals.css` (`--ink`, `--mark`) that all three are drawn from. A block has one or the other (`setBlockStyle`), and both are drawn as the same rounded box. A to-do or code takes a color only. `!blue`, `!none` and the slash menu do the same.
- **Text color and highlight** — `TextColorButton` in both note bars colors the selected words, or what is typed next. In the editor they are marks (`NoteBlockEditorInk.ts`); in a `blocks` row the text stays plain and an `ink` attribute on the line lists the colored stretches (`src/lib/notes/editor/ink.ts`, at the edges of `block-document.ts`). A Dash that doesn't know a mark shows its whole note empty, and another copy of Dash, on an older version, may share the rows; an attribute it passes over. Markdown has no color, so copies leave it out.
- **Callouts** — note, tip, important and warning, from the slash menu or Style in the block menu. A callout is a quote with a `callout` attribute (`src/lib/notes/editor/callout.ts`), so an older Dash shows a quote. In Markdown they are GitHub's alerts (`> [!TIP]`), both ways.
- **Folding** — `src/lib/notes/editor/folding.ts`. A heading folds the blocks up to the next heading as high; any block folds those nested in it. The ids of folded blocks are kept in `localStorage`, so folding never saves or syncs. A part opens by itself when the caret, find or the outline goes into it.
- **Find in note** — `src/lib/notes/editor/find.ts` + `NoteFindBar.tsx`, from the note menu or Ctrl+F. Case and accents don't matter, and a chip or a card matches by its words.
- **Locking** — `locked` in the page's properties, so it syncs. The editor is read-only, `src/lib/notes/editor/lock.ts` refuses whatever would write past that, and the head, properties, files and tools lose their controls. A control inside a block that edits it takes the class `note-edit-only`, which hides it. A task shown in the note can still be ticked.
- **Tasks in a note** — `/task` makes a task, or takes an open one, and shows its own `TaskCard` (`TaskEmbedNode.tsx`): title, priority, date, link, tags and subtasks are all edited in place, and are the task's own. A row stores it as a line with a link to the task and `embed: "task"` (`src/lib/notes/editor/task-embed.ts`), so an older Dash shows the link. Deleting the block leaves the task.
- **Mentions** — `NoteMentions.tsx` lists lines in other notes that write this note's title without linking it, and links one on a press. `useUnlinkedMentions` narrows them in SQLite and `src/lib/notes/mentions.ts` decides: whole words, not in links or code, titles of three letters or more. A mention in a locked note can't be linked from here.
- **Markdown shortcuts** — every block type can be created by typing its markdown (`#`, `>`, ` ``` `, `---`, `[]`, `![]()`, `!color`, …); `[[` autocompletes page links and `{date}` renders a date token. The full list is under "Shortcuts" in the page menu.
- **Date tokens** — typing `{May 2, 2025}` or the date slash commands (`/today`, `/tomorrow`, `/date`) inserts an inline date chip, styled as a link-underline in tracker teal (dates read as time, matching the reference-chip link treatment). Date chips, reference chips and inline math are `selectable: false`: the caret steps over them, since a selected one would be replaced by the next letter typed.
- **Hover grip** — a drag/menu handle appears in the left margin on hover; clicking it opens the block menu.
- **Links** — a link doesn't open when pressed. `LinkMenuLayer` puts a bar by it on hover or tap: open, copy, edit, unlink. A link card opens when pressed and has a menu for the rest. Both edit in `LinkForm`.
- **Cards and the keyboard** — a press on a query, link card or task card never focuses the note, so only a field in it brings up the keyboard (`handleDOMEvents.mousedown` in `useSingleBlockEditor.ts`).
- **Emoji icons** — pages, properties and highlights take a Fluent Emoji by name, or any emoji character, drawn by the device. Each Fluent one is its own small file in `public/icons/emoji` (`bun run generate:icons`), so a page loads only the ones it shows; the service worker keeps those. `SpriteIcon` gives its `<img>` an `onLoad`, because React holds a change of screen for up to 0.8s until new images without one have loaded. `findIcons` (`IconPickerPanel.tsx`) searches names first, then related words, adds country flags, leaves skin tones out until asked for ("waving hand dark"), and takes a typed or pasted emoji as it is.

Conventions:

- Keep `src/components/notes/page/NotesWorkspace.tsx` (mounted by `notes/layout.tsx`) as the route orchestrator and state wiring layer; the `[[...slug]]` page/loading files stay empty.
- Move reusable route-local UI and hooks into `src/components/notes/page/` before expanding the route file.
- Keep editor-owned helpers alongside the editor when they are specific to note block behavior.
- Attachments are owned by either a page or a block, never both.
- The whole page is one editor; there is no per-block mounting. Keep block chrome as plain DOM in the NodeView + one shared React overlay, not a React NodeView per block, which is slow at 100+ blocks.
- Page navigation triggers an entrance animation; the skeleton shows until the editor's blocks load.

### Custom Page Properties

The notes app supports Notion-style custom properties per page:

- **Schema**: `property_definitions` table holds workspace-wide definitions (name, type, config with optional icon and select options).
- **Per-page values**: Stored in `pages.properties.custom` as `{ [definitionId]: value }`.
- **Supported types**: text, number, date, select, checkbox, url.
- **UI**: `src/components/notes/page/NotePageProperties.tsx` is the folded section under the title, with its count: a card of rows on hairlines. A value is typed in the same place it is read (`TypedValue`), so nothing moves when it is pressed. Its fields exist only while it is open (`FoldingRows`), and taking one off gives an Undo toast. `+` opens `ManagePropertiesDialog` with its `note` prop.
- **Management**: `src/components/notes/ManagePropertiesDialog.tsx` provides workspace-wide property definition CRUD with emoji picker, type selector, and select-option editing. A new property is named and given its kind at the top; each of the others says its kind and how many notes have it (`PROPERTY_USES_QUERY`), and opens in place to be renamed, given an icon or options, or deleted. A new select opens at once, since it needs options. Opened from the notes list: Properties in the desktop header, Manage properties in the phone's More menu. Opened from a note (`note`), each row also has Add, the ones the note lacks come first, and a new property goes on the note at once.
- **Data flow**: `src/lib/notes/properties.ts` handles definition CRUD and value parsing. `src/hooks/use-property-definitions.ts` provides reactive query access.

## Dashboard Structure

The home route (`src/app/page.tsx`) is the welcome dashboard and the app's `start_url`. `DashFrame` lays it out as one scroll at every width: the hero, then the sections. The hero is at least as tall as the screen, so no section shows until the page is scrolled; the arrow at its foot scrolls to them. On a phone the sections are panels in their apps' tints that slide up over the hero; from `sm` they are plain cards in a 760px column. `Drift` moves behind the hero.

- **Order:** quote, bookmark to revisit, today's tasks, today's hours, journal. Each is a `DashSection` in its own app's tint, whose content enters through `motion/Reveal`.
- **Ring:** `DayRing` draws today's 24 hours, noon at the top and midnight at the bottom, each run of hours in its activity's color and the empty hours in plain grey. `useTodayHours` (`useTimeGrid` + `summarizeDay`) feeds both the ring and `TodayTracking`. The ring is for reading; painting happens on the Day page and in Tracker.
- **Mood:** `MoodPicker` is always shown. Late at night it asks about yesterday until yesterday is rated.
- **Nudge:** `useHeroAction` gathers signals — pending/overdue/due-today tasks (and the most-relevant one), whether time was logged in the last 2h (`recentNaiveWindow`), whether mood was rated, and whether today's journal page exists — and feeds the pure `chooseHeroAction` picker (`src/lib/dashboard/hero-action.ts`). `HeroAction` shows one: a task opens its popup, plan scrolls to `#today-tasks`, track goes to `/tracker`, journal scrolls to `#journal`. When the pick is the mood, the mood row above is the nudge and no second one shows. Until every signal is in, `MoodBones` holds the space.
- **Today's tasks:** `TodayTasks` lists up to five overdue or due tasks, then counts the rest. Completing one goes through `trackTaskCompletion` and `useCompletedToast`, so it undoes the same way as on the Tasks page.
- **Search and capture:** the search field opens search (`useCommandPalette()`, also ⌘/Ctrl+K anywhere) and the Capture button opens `QuickCapture` (also ⌘/Ctrl+I). On a phone the top row holds Capture, Settings and the More menu.
- There is no route restoration — the app always opens on the dashboard.

## Tasks App Structure

Primary route:

- `src/app/tasks/page.tsx`

Responsibilities:

- Runs the main task list query and tag filter query from local SQLite
- Maintains local UI filter state for task state, priority, tag filters, and pagination
- Reads the list order from `?sort=` and `?reverse=1` (`buildTaskOrderBy` in `src/lib/tasks/tasks.ts`: due date, priority, date added, title; each ends in `id ASC` so `LIMIT` paging can't skip or repeat a row). Tasks with no date stay last either way, and one with no priority sorts as the medium it shows as. An unknown value falls back to `due`, and changing it resets the paging window with the filters. There is no by-completion order: under the default `pending` filter every row has no `completed_at`, so it would collapse to `id ASC` and look shuffled
- Groups the list by what it is sorted by: due date (Overdue, Today, Upcoming, No date; only while just `pending` is on), priority, or date added (Today, Last 7 days, Last 30 days, Older). Titles run in one list. `src/lib/tasks/task-groups.ts` builds the query: it ranks rows inside each group with a window function, so each group pages on its own (`GROUP_PAGE_SIZE`, `LoadMoreSentinel`) and still carries its full count, with the local day as the boundary. Groups stack on a phone and stand side by side from `sm`
- Renders the filter row through `TaskFilterBar` (below): scrolling state/priority/tag pills with **Tags and Sort pinned at the right edge** — an opaque `bg-background` backing, with a hairline `border-l` divider on a phone, so the pills clip at the boundary instead of running under the controls. The row's own `.pill-scroller` mask fades the pills as they reach the divider, and only when there is more to scroll to: scrollbars are hidden app-wide, so that fade is the only cue the row scrolls. `useScrollAffordance` observes the row's first and last child and sets `more-start` / `more-end`, which drive two registered properties the mask reads. An observer rather than `animation-timeline: scroll()` because a scroll timeline holds its last progress once the row stops overflowing — the band would stay painted on the wrong side until something scrolled it again. From `sm` up both controls also show their label. The tag button is `TagFilterButton`, carrying the selected-tag count; the sort button names the order at every width, with arrows for its direction
- Keeps optimistic draft tasks in memory before they are persisted
- Renders the shared header (main action "New task") with the filter row beneath it
- Distinguishes an empty list caused by having no tasks from one caused by the active filters: the first offers the add action and the second offers Clear filters, both through `EmptyState`. The count behind that decision includes trashed rows — an account whose tasks are all in the trash is not "empty" — and Clear filters resets the state filter to *all* states, not back to `pending`, or it would land on another empty view whenever nothing is pending
- Uses `TaskCard` for task editing and subtask management
- Lays a flat list out in the same CSS multi-column masonry the quote, bookmark, and event lists use (`columns-1 md:columns-2 xl:columns-3`), so cards pack under each other regardless of height. `content-visibility: auto` (with `contain-intrinsic-size: auto 150px`) applies from the seventh card, not the first: on content that is already on screen it delays the first paint instead of helping. Multi-column flows down each column before moving right, so a sorted list reads column by column rather than left to right. Tab and screen readers walk the same order.
- Draft cards render first, ahead of the sorted rows, so a new task never appears below the fold
- Links to `/tags` from the desktop header (`ManageTagsLink`), where tags are edited

Important child components:

- `src/components/tasks/TaskCard.tsx`
  - Owns inline task editing behavior
  - Handles title, priority, due date, tags, state changes, and subtasks
  - Completing goes through `trackTaskCompletion` (`src/lib/tasks/undo-state.ts`), and so does a swipe to the right on a phone (`useSwipeAction`). The caller records the task and subtasks as they stand (`recordTaskState`) and saves them completed; it returns the way back, and Undo writes those rows again. It also takes back what the scheduler did about it (`trackCompletionLog` in `src/lib/events/materialize.ts`): the event log the completion added, and the next task if one has been made. If you have already changed that next task, the event stays as it is, log included. A subtask, or reopening a task, raises no toast
  - Shows subtask progress as a segmented bar with "N of M", and folds finished subtasks behind a toggle; a trashed card shows them all
  - Persists a draft through `createTask()` in `src/lib/tasks/create-task.ts`, the same path capture, `/share`, and event materialisation use — the card keeps no INSERT of its own
  - A failed draft save leaves the draft and its text on screen, reports the error in the draft footer, and returns the button to "Save Task"
  - Uses `debouncedUpdate()` for merged updates
  - Uses optimistic local state for deletes and subtasks

- `src/components/tasks/TaskMetadataEditor.tsx`
  - Shared due-date and tag picker row
  - Used inside both task editing and the `/share` task creation flow

- `src/components/tasks/TasksPageSkeleton.tsx`
  - Shared loading primitives for tasks route fallback and in-page loading state

- `src/components/tasks/TaskFilterBar.tsx`
  - The filter row in one place: the scrolling state/priority/tag pills (active first), the pinned tag filter (`TagFilterButton`) and the sort menu. Pure presentation — every filter value and its setter is a prop, so the page owns the state

- `src/components/tasks/TaskSortMenu.tsx`
  - The list's order control: a pinned button with the order's name and arrows for its direction, opening a radio menu of `TASK_SORT_OPTIONS` where each order says what it puts first. A last row, Reverse, turns the current one around. `SORT_ICONS` is a `Record<TaskSort, LucideIcon>`, so adding an order without an icon fails to compile

Tasks page loading model:
- Route navigation into `/tasks` uses `src/app/tasks/loading.tsx`

- In-page initial query loading uses `TasksFilterRowSkeleton` and `TasksContentSkeleton`
- The header remains real chrome instead of being skeletonized

## Tracker App Structure

Activities and moods start empty. `StarterOffer` (`src/components/tracker/StarterOffer.tsx`) offers a ready-made set on the week view until there are some or it is declined, and Settings can add it at any time; both call `addStarters` (`src/lib/tracker/starters.ts`), which skips names and values already in use. Nothing is offered before the first sync, when an account's own would look missing.

Routing (path-based, shell in the layout):

- URLs are path segments: `/tracker/week`, `/tracker/activity`, `/tracker/mood`; `/tracker` redirects to `/tracker/week`. The `[view]` page and `loading.tsx` return `null`.
- The whole tracker UI lives in `src/components/tracker/TrackerWorkspace.tsx`, mounted by `src/app/tracker/layout.tsx`. Because it sits in the **layout**, it persists across view changes and **above the route loading boundary**, so switching views never unmounts the shell or flashes a route skeleton. `TrackerWorkspace` reads the view from `usePathname()` and navigates by pushing the sibling path (a `pendingView` render-time guard keeps the tab switch instant). **Each view is built on its first visit and kept mounted after**, shown and hidden rather than swapped: a year heatmap owns its own queries, so unmounting it would throw them away and draw a full skeleton on every return. That is also why there is no crossfade between views; a native tab bar switches instantly, and the animated tab underline carries the cue. A view that stays mounted has to be told when it is off screen: both year grids portal their floating "This year" button to `<body>`, where the panel's `hidden` cannot reach it, so they take an `active` prop that gates the portal and its dialog. A cold load is covered by `AppBootSkeleton` (view-shaped by pathname). This mirrors the notes layout-hoist pattern.

Responsibilities:

- Serves three views: `week`, `activity`, and `mood`
- Holds the brush and renders the toolbar, the week's widgets and the journal; the grid's own data and writes come from `useTimeGrid`
- Renders the shared header and a tracker-specific tab strip
- Uses `ManageActivitiesDialog` and `ManageMoodsDialog` (titled Activities and Moods) for their CRUD

**`src/hooks/use-time-grid.ts`** owns the grid itself — activity types, the day window's `time_logs` and `daily_ratings`, the optimistic overlay for both, and the two writers — for *any* set of days, so the week view and the Day surface paint the same cells through one implementation. It exposes `setCell` as an intent ("this hour becomes that activity, or nothing"); the brush stays with each surface. Optimistic entries are dropped by render-time reconciliation guarded on the source data's identity, so there's no extra render pass.

**Undo and redo** (`src/hooks/use-grid-history.ts`): the week view and the Day surface paint through `useGridHistory(grid)`, which keeps the last 100 steps while the screen is open. A step is one stroke (`onStroke` marks its start), one mood, or one filled year. Undoing a step made on another week goes there; the Day page starts afresh for each day, and so do its steps. `UndoButton` draws both buttons: beside the week's pill on a phone, shown only when they have something to do, and in the tab row on a desktop. `useUndoKeys` adds Ctrl/Cmd+Z, Shift+Z and Y outside text fields.

**Fill a year** (`FillYearDialog`, `src/lib/tracker/fill-year.ts`): tracks the same hours of one activity, sleep unless changed, from 1 January to 31 December, days to come included. Only empty hours are filled, all in one transaction. With no sleep activity yet, it makes one. It opens from the Tracker's header, or its More menu on a phone.

**The day is keyed two ways, and `src/lib/tracker/day-keys.ts` holds both.** `time_logs.start_timestamp` is UTC-naive — local wall-clock parts stamped into a UTC instant — so its day is the *UTC* date of that instant (`utcDateKey`, `utcDayBounds`), while `daily_ratings.rating_date`, the journal key and every other app's timestamp are the *local* day (`localDateKey`, `localDayBounds`). They coincide for tracker rows only because the write pre-shifts. Nothing should derive a day key outside that module: the UTC-naive storage is a known debt whose eventual migration wants one seam, not a scatter of `getUTCHours()` calls.

**`src/lib/tracker/day-summary.ts`** rolls one day's cells up by activity, busiest first — shared by both year grids' popovers and the Day surface.

### The Day surface

`src/app/day/[date]/page.tsx` — `/day/<yyyy-MM-dd>`, a cross-app destination like `/trash`, carrying its own `AppConfig` (`src/lib/shared/destinations.ts`, shared with its skeleton). Bare `/day` is today. `src/components/day/DaySurface.tsx` answers "what happened on this day" across every app, in this order:

- **Date header** — the weekday opens a calendar; beside it Today, the highlight flag, and the previous/next arrows
- **Highlights** — a banner per highlight in its tag's color: press to edit, X to remove with an Undo (see [Highlights](#highlights))
- **Journal** — first, because it is the one thing here you come to write (`DailyJournalEntry`, which materializes its page on the first keystroke). The page passes `hasEntry` from `useJournalEntryDays`, which tests for *blocks*, not for the page: linking a day creates its page, and a day you have only mentioned should still read as unwritten
- **On this day** — the same date in earlier years, newest first: its highlights, mood and the start of its journal (`useOnThisDay`, `OnThisDay`). A year with none of these is left out, and so is the section when no year has any
- **The day** — `MoodPicker`, the hours tracked, and one bar of the day's shares with the rest hatched (`summarizeDay`)
- **Hours** — the same `ActivityToolbar` and `TimeGrid` as the week; given one day, the grid lays it out as two halves with every block named
- **Tasks** due or completed that day, **Logged** (events), **Saved** (notes, bookmarks and quotes kept that day), and **Linked from** (`useBacklinks` on the day's journal page id, the anchor a `[[day]]` reference resolves against)

`src/components/skeletons/DayLoadingSkeleton.tsx` is its boot and route fallback. The date and its buttons show at once; `DayBodySkeleton` stands under them until the whole day is read.

Everything it lists is an `EntityRow` (`src/components/links/EntityRow.tsx`) inside an `EntityList` card: the kind's icon on its app's tint (`EntityTile`), a label, a second line and a detail at the right, opening through `dispatchOpenEntity` exactly as an inline `[[ ]]` chip does, so a task opens its popup and a note navigates. Kinds that only navigate pass `href` as well, which keeps the row a real link. Use it on any surface that lists several kinds together rather than choosing icons there: a new kind then reaches every such list at once.

`src/hooks/use-day.ts` holds its reads. Every store it touches timestamps a **real instant**, so they all window on `localDayBounds`; the tracker rows are the exception and go through `useTimeGrid`. **Sections stay separate deliberately** — interleaving UTC-naive blocks with real instants into one chronological feed would order them wrongly by the viewer's UTC offset.

**A day is a linkable entity.** `[[Sep 15, 2026|day:<id>]]` is a reference like any other, so a day carries backlinks and appears in the graph — which is how Tracker, keyed by date rather than by id, joins it at all. The anchor is the journal page that date already owns (a real `pages` row with a deterministic id), so nothing new is stored: `RefKind` gains `day`, `classifyEntityRow` reads a `journal` page as one, and the `[[` picker *recognises* a day rather than searching for one — a query that parses as a date offers it, whether or not anything is written there. Inserting the reference creates that page, since an edge endpoint has to be a real row, and `DailyJournalEntry` stops pruning an empty day that something links to. Opening one routes to `/day/<key>`, read back from the page's `key` (`systemPageKey`) because `systemPageId` is one-way. A `{MMM d, yyyy}` chip links its day too: `reconcileEntityRefs` reads the chips out of the same extracted text as the `[[ ]]` tokens (`parseDateTokensInText`, strict about the canonical form because `new Date` reads `{summary}` as March) and writes a `ref` edge to the journal page's deterministic id — the page needn't exist, since a backlink resolves the *source* and reconcile runs inside transactions where creating one isn't safe. So a date in a note is two-way: the chip opens the day, and the day lists the note. Use `REF_KIND_ICON` and `REF_KIND_APP` wherever a day can appear, not ``getApp(`${kind}s`)``: a day has no app, and that lookup silently falls back to the first one.

**The search index holds only days with a journal**, and only its words: an empty journal page gets no row, and the date is left out, or "mon" would find every Monday. A date is recognized instead (below).

**⌘K recognises a date** — "sep 15", "2026-09-15", "yesterday", "today" — and offers it under *Go to*. That recognition is `parseDayQuery` (`date-tokens.ts`), shared with the `[[` picker so both agree on what a date is: it fills in the current year (`new Date("sep 15")` lands in 2001) and demands a month name or digits around a separator first, because `new Date` otherwise reads "meeting notes 2026" as January. The dashboard's date opens today. A day wears emerald, near Tracker's teal but apart from it.

**The dates already on screen lead here.** A `{date}` chip in a note opens its day (`DateTokenNode` renders through a React NodeView for that, parsing its label back to a date since the attr holds only what it displays); a day in either year heatmap opens it; the week journal's dates and an occurrence's date are links. Task due chips are deliberately left alone — their click opens the calendar editor, and repointing it would cost the ability to change a due date. The Day header's previous/next arrows use directional React view transitions for the day content only; Today, the date picker, and other routes have no view-transition animation. `next.config.ts` enables Next's view-transition integration, and `src/app/globals.css` disables the default root crossfade and the slides for reduced motion.

Every change to a task's state goes through `setTaskState` (`src/lib/tasks/tasks.ts`), which writes the state and `completed_at` together, so a task finished anywhere shows on its day. `journalPageTitle` / `dayLabelFromPageTitle` (`system-pages.ts`) are likewise the only place the `Journal · ` prefix is built and taken off, since three readers strip it.

Two stores carry a field for it: `tasks.completed_at` (any edit moves `updated_at`, so it can't answer *when it was finished*) and `addedAt` on quotes and bookmarks. Some rows carry neither, so `useDayCaptures` windows on `COALESCE(NULLIF(json_extract(content,'$.addedAt'),''), updated_at)` — a block's `updated_at` is set on insert, so for anything never edited since it *is* the capture time, and the fallback stops applying the moment a row carries a real `addedAt`.

Important child components:

- `src/components/tracker/ActivityToolbar.tsx`
  - The brushes: an eraser, then a pill per activity. `phoneRows` sets one or two rows on a phone; `splitPillRows` balances the two by width

- `src/components/tracker/TimeGrid.tsx`
  - The hours of one day or several, in three layouts: one day is its morning beside its afternoon, an hour to a row, each half painted on its own (`day-halves`); the week on a phone is columns, one day wide and paintable and the rest slim until tapped (`week-columns`); the week from `sm` is a strip per day with its hours across (`day-strips`)
  - Neighbouring hours of one activity draw as one labelled block (`joinHours`, `src/lib/tracker/hour-runs.ts`). On a strip a name breaks between words and fades at the block's edge, and a block of one or two hours shows its whole name above it on hover, key focus or tap (`BlockTag`)
  - Takes a `brush` and calls `onPaint` for each hour. `useHourPainting` (`src/hooks/use-hour-painting.ts`) turns a drag, tap or key press into those calls: the first hour decides whether the stroke fills or clears, hours a fast drag jumped are filled in, and with no brush the touch scrolls the page. `onStroke` comes before the first hour of each. Arrow keys, Home and End move between hours
  - Every hour has its number, in both of the week's layouts. On a phone the days' names stay in view under the brushes while the hours scroll
  - The day tile holds the mood picker, when `ratings` is passed, and the day's name opens `/day/<key>`

- `src/components/tracker/WeekGridFrame.tsx`
  - Holds the week's brushes over its hours. On a phone the brushes stick to the top, and `--week-sticky-top` tells `TimeGrid` where its days' names stick under them. A sideways swipe on the grid, or on the cards and journal below it, changes the week (`useSwipe`, `src/hooks/use-swipe.ts`); with a brush picked up, a day's paintable hours carry `data-no-swipe` and a drag there paints

- `src/components/tracker/WeekNavigator.tsx`
  - A step either side of the week, whose number and year are both pickers. `pill` is the phone's version, floating above the app bar

- `src/components/tracker/WeekViewSkeleton.tsx`, `TimeGridSkeleton.tsx`, `YearGridSkeletons.tsx`
  - The shapes of the week and the two year views, shared by the in-app and cold-boot skeletons

- `src/components/tracker/YearActivityGrid.tsx`
  - Year heatmap for tracked activity, a 24h × 365-day canvas with every day numbered, and every hour, or every other one where two digits would touch. On a phone it runs edge to edge and scrolls with the page; wider, it is a framed window that scrolls inside itself. From `lg` a "This year" panel (`ActivityYearInsights`) stands beside it: a total-hours headline with a monthly sparkline, a ranked **activities explorer** (hours · share · bar per activity), and a **sleep-per-night** strip. Clicking any activity or the sleep strip swaps the panel for a drill-down — monthly trend, weekday pattern, cadence stats, and peak/recency — with a back control. Below `lg` the same opens in a dialog from the Insights button in `YearViewControls`. Reads from the pure rollups in `src/lib/tracker/year-insights.ts`.

- `src/components/tracker/YearRatingGrid.tsx`
  - Year calendar for daily mood, twelve month cards. A mood's pill dims every other day. "Insights" opens a "Mood in <year>" dialog with `MoodYearInsights`: an average-mood headline + monthly sparkline (colored by each month's mood), a ranked **mood explorer** (days · share per level), and a **weekly rhythm** strip, with the same drill-down pattern as the activity panel.

- `src/components/tracker/YearViewControls.tsx`
  - The highlights flag and the filled "Insights" button: side by side from `sm`, floating above the app bar on a phone. A year with no data shows an `EmptyState`.

- `src/components/tracker/ManageActivitiesDialog.tsx`
  - Thin wrapper around the shared named-color CRUD dialog
  - Each activity carries a `category` (`productive | neutral | rest | sleep`), editable per row, plus inline rename

- `src/components/tracker/widgets/*`
  - Weekly analytics and summaries. Below the full-width grid the Week view is a two-column region on desktop (`lg`): widgets on the left, the journal as a sticky column on the right; it stacks to one column on smaller screens.
  - Widget semantics (productive/passive split, sleep stats) are driven by each activity's `category`, threaded from the page as a name→category map — never inferred from the activity name
  - The cards stay mounted from week to week, so a pick is kept as a day or a name and looked up in the data on each render. A pick with nothing to show counts as none

- `src/components/journal/WeekJournalDiary.tsx`
  - The Week view's journal, in the right-hand column beside the widgets: one card with a row per day so far, each a `DailyJournalEntry` with its date, a link to that day, beside it (future days and entirely-future weeks are hidden). See [Journal](#journal).

Tracker loading model:

- `src/app/tracker/loading.tsx` returns `null` (the workspace lives above the boundary and shows its own view-scoped skeletons); cold loads use `AppBootSkeleton`.
- Within the workspace, `loadingActivities || loadingLogs` shows `WeekViewSkeleton` for the week view body.
- The shared header remains real chrome during loading.

## Journal

One journal per day, shared by the dashboard and the tracker Week view.

- **Storage:** each day is one notes system page (`kind:"journal"`, key = the `yyyy-MM-dd` day (`journalDayKey`), id via `systemPageId`), edited with `SingleBlockEditor`. Journal pages are hidden from `/notes` and the graph (the `kind IS NULL` filter).
- **Lazy, self-cleaning:** `ensurePage` materializes the page on the first keystroke and `deleteWhenEmpty` deletes it again if the day is cleared, so browsing or emptying days persists nothing.
- **Two editor profiles:** `NOTE_EDITOR_EXTENSIONS` (`src/lib/notes/editor/extensions.ts`) and `JOURNAL_EDITOR_EXTENSIONS` (`extensions-journal.ts`) share one list (`extensions-shared.ts`) and differ in the code block: the notes editor highlights syntax with `lowlight`, a journal renders it plain. That keeps the highlighter (~86KB gzip) out of the tracker route, where a week can mount seven entries at once — and it is why the list is a prop of `SingleBlockEditor` rather than an import. Both constants are built once, not per editor.
- **The journal profile keeps the whole schema**, refs and `{date}` chips included: a journal block can hold a pasted table, an image or `$math$`, and a node type missing from the schema would make that stored content unparseable.
- **Deferred until near the viewport:** the tracker's diary waits for an `IntersectionObserver` (`rootMargin: 900px`) before rendering rows, so a phone does not build editors below the grid and the widgets. Until then it shows placeholders sized to the real rows.
- **One query for inbound links:** `useLinkedTargets(pageIds)` answers "is this day linked?" for a whole week in one query; the entry takes `isLinked` as a prop instead of counting `edges` per day.
- **`DailyJournalEntry`** — one day's inline editor. The caller passes `hasEntry` from a single batched `useJournalEntryDays` query for the whole week, so a day with content mounts straight to the editor (over a compact loader) and an empty day shows a quiet prompt until opened — no per-entry query and no placeholder→skeleton→content flip. The entrance animation is off here because day-switching remounts the editor constantly.
- **Surfaces:** `DashboardJournal` (a Mon–Sun day strip over the selected day) and `WeekJournalDiary` (the tracker's week-of-days diary). Both live in `src/components/journal/`; `src/hooks/use-journal.ts` holds `journalDayKey` and `useJournalEntryDays`.

## Highlights

One-off waypoints in a year — the handful of days worth remembering, kept out of the daily log. Named "highlight" rather than "event" precisely because it is not the Events app (that tracks recurring things with an occurrence history) and not a second journal: a highlight is a single dated line.

- **Storage:** one notes system page (key `"year"`, via `systemPageId`), one block per highlight, `content = { at, title, note, emoji }`. Page, block and tag rows are all stored under `HIGHLIGHT_STORED_KIND` (`"highlight"`), one constant the page writer, block writer and tag writer read. `at` is a local calendar day (`yyyy-MM-dd`) — the same key `localDateKey`/`journalDayKey` use, so a highlight lands on the day the Day surface shows and "18 Apr" stays 18 Apr wherever it is read. `emoji` is a Fluent Emoji sprite name or a raw emoji (`SpriteIcon` renders both). **Tags are the highlight's only classification, and its only colour:** membership lives in `entity_tags` with `entity_kind = "highlight"` (the same table tasks, bookmarks, events and notes use), written through `setEntityTags` and dropped with `deleteEntityTags`. **Two at most** (`MAX_HIGHLIGHT_TAGS`): the picker stops there and the write path clamps and dedupes, so the limit holds for the stored data rather than only in the dialog. No schema change, and no table: the collection is deliberately small (tens a year), so a cached load of the whole registry is a few hundred rows even after a decade. If it ever grows past roughly a thousand highlights, the escalation is a `highlights` table indexed on `(user_id, at)` — the read path would not change.
- **Read path:** `useHighlights` runs one cached query for the registry (`useSystemPageBlocks`) plus one batched `useEntityTags` over the same ids, so every highlight carries its `tagIds`; `useHighlightsByYear` / `useHighlightDays(year)` / `useDayHighlights(dateKey)` derive from it in JS. Grouping and the day lookup (`byDay`, a `Map` the year grids `get` per cell) are in-memory over that small list — there is no `json_extract` predicate and no per-view query.
- **Marking:** a single flag sits at the head of the Day surface's date navigation, beside the previous/next arrows (filled once the day has a highlight, with a count badge past one) and opens `HighlightDialog`, a sheet on a phone in the Year accent: a big borderless title, then rows for Day / Icon / **Tags** (`TagSelector`) / Note. There is no colour control: a highlight has no colour of its own. `DailyJournalEntry` carries no mark action of its own; the day owns the flag. On the Day page each highlight is a banner under the date; pressing it opens the same dialog, and its X removes it with an Undo toast. The dialog also opens from a pin in the tracker's year views and from a row on `/year`, and deleting there is an undo toast too, not a confirm.
- **In the week and the journals:** a day that is a highlight wears the same squircle — beside the day's name in the tracker's grid (`TimeGrid`), beside the date in the tracker's week journal (`WeekJournalDiary`), and next to the entry dot in the dashboard's date strip (`DashboardJournal`). All three read the week's events through `useHighlightsForDays(dayKeys)`, so one query serves the whole strip.
- **Header:** `/year` links to `/tags` from its desktop header (`ManageTagsLink`), because a highlight's language is its tags. **Mark today** is its main button and opens the dialog in place.
- **Reading:** `/year` shows one year at a time, starting with the newest: its highlights under month headings, with a count above. The year figure is a picker, the buttons beside it step to the earlier or later year that has something, a list of years stands at the side from `lg` when there is more than one, and `?year=` deep-links one. A row opens *that highlight's editor*; its tags link to their own pages. The year views' day popovers list the day's highlights too.
- **Year views:** a date shows nothing until asked — no dot, no inline label. The flag that reveals the pins carries only its count (`YearPinsToggle`; the count is the year's events, so a day with two of them reads as two): it sits beside "Insights" in `YearViewControls`, or in the head of the activity view's side panel where that is shown. While it is on, the flag wears the Year app's tint. Toggling the flag lays a map-style callout over each marked day: a bubble with a leader drawn from the date it belongs to (`YearHighlightPins`). Placement runs in two passes, both before the browser paints — the bubbles render, their **measured** width and height go to `placePins`, and the returned positions commit. An estimate would either nudge a bubble that fitted (a one-line label is 30px tall) or let two overlap. `placePins` (`src/lib/highlights/pin-layout.ts`) keeps each pin on the axis it was told not to move on, pulls every result inside the container, and prefers an overlap over a pin that wanders to a different date. The mood grid lays each **month card out in lanes, in date order**: a month with four or more highlights splits into two columns (each pin given its lane's width, the lanes spanning the card's full width including its padding), and pins alternate columns, stacking downward inside each — so reading left to right, top to bottom follows the calendar, and no pin climbs out of its own month. Months with fewer keep one column, where the bubble keeps its natural width and its label stays whole. No pin starts above its card's header — the month keeps its own name — and a stack taller than its card's days reserves the difference as a spacer at the card's foot (`onLayout` reports the overhang per group), so the last pin can't land on the next month's header either. The spacer is measured against the day block, which adding it doesn't move, so growing a card can't feed back into the measurement — and it is rendered only while the pins are shown, so hiding them returns every card to its normal height. The activity grid nudges along the day's row, right and left alternately. In the mood grid a leader runs from the anchor to the nearest edge of the bubble, so it is right whichever way the bubble moved and can never point at a neighbouring date — it starts at the one it belongs to (a bubble that covers its anchor exactly draws no line). The activity grid has no leader: that bubble already sits beside its row, so its point is a small diamond on its own left edge. The bubble's width comes from its label (`w-max`, clamped at 13rem and two lines), never from the room left beside its anchor. Pointing at a pin thickens its leader and its diamond — written straight onto the SVG nodes, so the other pins don't re-render. Clicking a pin opens that highlight's editor. In the activity grid the anchor is the day's row's centreline at the grid's left edge (rows *are* days on that canvas, so it is row arithmetic), and the bubble sits ten pixels to its right, level with it, wearing its point on its left edge. Rows outside the visible window keep their own position instead of being pulled into it. In the rating grid the anchor is **measured** from the day's cell, and re-measured by a `ResizeObserver`; not deferred to `requestAnimationFrame`, because a background tab never runs one, so the pins would not exist until the tab was looked at.
- **Shared with the other feature collections:** `nextSortRank` (append rank) and `ensureSystemPage` come from `src/lib/notes/notes.ts`. A day's highlights are summarised for a pin by `summarizeDayHighlights` (titles joined, first highlight's icon and colours), so both year grids build the same bubble; `PIN_BOX` in `pin-layout.ts` is the footprint they both place with. Day keys become Dates through `localDayFromKey` (`src/lib/tracker/day-keys.ts`), never `new Date("yyyy-MM-dd")`, which would parse as UTC.
- **Files:** `src/lib/highlights/highlights.ts` (parse/group/summary helpers + block CRUD), `src/hooks/use-highlights.ts`, `src/components/day/HighlightDialog.tsx`, `src/app/year/page.tsx`. `DaySurface`, `YearRatingGrid`, `YearActivityGrid`, `DayPopover`, `TimeGrid`, `WeekJournalDiary` and `DashboardJournal` consume them; `yearApp` in `destinations.ts` gives the route its header identity, and the More menu and `CommandPaletteProvider` each link to it.

## Shared Named-Color CRUD Pattern

The Activities and Moods dialogs share one reusable primitive:

- `src/components/ManageNamedColorItemsDialog.tsx`

This component owns:

- dialog open behavior
- create input and color picker UI
- optimistic create overlays
- optimistic color updates
- optional inline rename (opt-in via `onRename`)
- optional per-row category dropdown (opt-in via `categoryOptions`/`onUpdateCategory` — used by activities)
- delete confirmation dialog before removing items
- reconciliation between optimistic and persisted rows

It is wrapped by:

- `src/components/tracker/ManageActivitiesDialog.tsx`
- `src/components/tracker/ManageMoodsDialog.tsx`

Tags have their own editor (see [Tags](#tags)).

If one of these dialogs breaks, start with the shared component first.

## Tags

One `tags` table serves tasks, notes, bookmarks, events and highlights, so a rename or a new color shows everywhere at once. Tags are edited in one place, `/tags`.

- **Routes:** `src/app/tags/layout.tsx` mounts `TagsSurface` for both `/tags` and `/tags/<id>`; both pages return `null`. The surface reads the tag off the address (`tagIdFromPath`), so `TagLink` only changes the address: moving between tags is instant, works offline, and keeps the list beside the page where it was. `/tags/_` is the offline stand-in for a tag never opened before.
- **The index** (`TagsSurface`): every tag, fullest first, with how many things carry it and a bar split by kind. A desktop also keeps the list of tags by name at the left (`TagsFrame`).
- **A tag's page** (`TagPage`): what carries it, grouped by kind, eight rows a group until "Show all". Kind pills show one kind; "Narrow to" adds a second tag and keeps what has both. Both live in the address (`?kind=`, `?with=`), so Back steps out of them. Rows are `EntityRow`s, and dots at the right show each row's other tags. A highlight is listed as a day and opens it.
- **Editing** (`TagEditor`): a sheet with a name, a color and Delete. An existing tag saves as you go: a color at once, a name when the field is left or the sheet closes. Two tags may share a name; the sheet says so. Delete asks nothing, because `restoreDeletedTag` puts the tag and every link back under the same ids.
- **`src/lib/tags/tagged-items.ts`** holds the SQL, as builders the tests run on a real SQLite. Read membership through `LIVE_ITEM_SQL`: an `entity_tags` row outlives its item's trip to the Trash, so a bare count would not match the list it leads to.
- **`src/lib/tags/manage-tags.ts`** — `renameTag`, `recolorTag`, `deleteTag`, `restoreDeletedTag`. **`src/lib/tags/entity-tags.ts`** — `setEntityTags`, the single writer of membership.
- **`createTag`** (`src/lib/tasks/tags.ts`) resolves once the row is written, not debounced: a membership row that reaches the server ahead of its tag is refused by the foreign key and dropped.
- A `TagPill` anywhere links to its tag's page, except in a compact row or inside another button.

## Universal Capture

Two entry points:

- **PWA share target** — `src/app/share/page.tsx`. The manifest (`public/manifest.json`) declares a GET `share_target` at `/share`; on an installed Android PWA a shared link/text lands here, in `CaptureTriage mode="page"`. (iOS Safari doesn't support Web Share Target.)
- **App shortcuts** — the manifest's `shortcuts`, shown on a long press of the installed app's icon: New task and New note open their list with `?new=1`, and Capture opens Dash with it (`useNewItemParam`). Track time opens the week
- **In-app quick capture** — `src/components/capture/QuickCapture.tsx`, opened from the dashboard's Capture button or ⌘/Ctrl+I (`CaptureProvider`; the shortcut is ignored while you type in a field). One field, filled from the clipboard unless you have typed, over a row of type pills (`CaptureTypes`: Task, Note, Quote, Link), in the color of the app the text will go to. The type is guessed from the text until you pick one. Save, or ⌘/Ctrl+Enter, stores it in one step. "Add details" opens `CaptureTriage` with the same text and type.

`src/components/capture/CaptureTriage.tsx` is the full form. It:

- classifies the payload with `classifyShare` (`src/lib/shared/capture.ts`) → a smart default target (URL → Bookmark with platform detected, short text → Quote, prose → Note)
- holds one shared field model (title / text / url / author / due date / tags), so fetched metadata and edits persist when the user switches the target; a URL auto-fetches its title/description via `/api/bookmark-metadata` into the active fields
- maps those fields to the chosen target with `buildCaptureInput` (`src/lib/shared/capture-actions.ts`) — the one url is a bookmark's address, a task's link, a quote's source link, and a last line in a note's text. It's a pure function so the mapping is covered by tests: a field the user filled going missing for one target is invisible otherwise

**Sharing out** — `ShareItem` (`src/components/shell/`) is in the menus of quotes, bookmarks and notes. `shareText` (`src/lib/shared/share-out.ts`) opens the browser's own list of apps; where it has none the item isn't shown.

Both save through `saveCapture` (same module) → `createBookmark` / `createQuote` / `createTask` / `createNoteFromText`, then show `CaptureSaved`: "Saved to X", with Open, Capture another and Done. `NewItemDialog` shows the same form with `fixed` (one type, no type pills) and `onSaved` (a toast in place of `CaptureSaved`).

All writes are local (offline-safe). The proxy (`src/proxy.ts`) preserves `/share?...` across a login round-trip via `sanitizeNextPath`.

## Cross-App Links & References

Any entity can reference any other (task→bookmark, quote→note, event→note, note→anything, …) via inline `[[ ]]` chips. Everything is stored in the generic `edges` table (the same table that backs notes' `[[wikilinks]]`), so there are no new tables.

- **Token grammar** — `src/lib/links/tokens.ts`. `[[label|kind:id]]` is an id-bound link to any entity (what new inserts produce); a bare `[[label]]` resolves by page title. `stripRefs(text)` returns the label-only text for any surface that shows the raw string without an editor (command palette, dashboard, lists, graph labels). `parseRefSegments` splits a string into text runs + id-bound chips for the editor.
- **Edges** — `source_block_id → target_id`, both an entity id that may be a block id, a task id, or a page id (all uuids, globally unique). `type` is `page_ref` (note wikilink) or `ref` (id-bound); reference-consuming queries match `type IN ('ref','page_ref')`. `source_block_id` has no foreign key (a source may be a task, not only a block), so edge cleanup on entity delete is handled in app code (`deleteEntityEdges`, the block persister, `deleteNotePage`). Indexes on `edges(source_block_id)`, `edges(target_id)`, and `blocks(page_id, type)` keep linking and backlinks flat.
- **Reconcile (single writer)** — `reconcileEntityRefs(sourceId, texts)` in `src/lib/links/links.ts` extracts tokens from the text a source owns and diff-writes its edge rows to match (deterministic uuidv5 ids; **serialized per source id** to avoid concurrent-insert races). Every source has exactly one reconcile call site, so nothing clobbers. **Tasks roll up to the root task**: a subtask's references attach to the parent task's id, as the deduped union of the root title + all subtask titles — a task + its subtasks is one graph node.
- **Authoring** — `src/components/links/`. `EntityRefNode` is a shared inline atomic Tiptap node rendered as a chip (Lucide kind-icon + accent link-underlined label; click dispatches an open event). `RefField` wraps a plain card field as a one-line rich editor hosting those chips — string in / string out, so the card keeps its own (debounced) column persistence; supports `singleLine`, `clearOnCommit`, `maxLength`, `readOnly`. Used by the notes editor and the four block-app cards (task title + subtasks + the add-subtask composer, bookmark note, quote text, event title). The `[[` picker is `RefMenuLayer` backed by `useEntitySearch`.
- **Backlinks** — `src/hooks/use-links.ts` + `src/lib/links/resolve.ts`. `useBacklinks(id)` resolves every inbound edge to `{kind,id,label}` (deduped; note sources collapse block→page). `LinkedFrom` (the four cards and an event's page) is a compact "N linked" popover with the local graph + the linking-items list. A note's foot (`NoteFoot`) lists the notes that link to it with the words around each link (`useLinkedNoteReferences`), then the other apps' items from `useBacklinks`. A reference chip anywhere dispatches an open event that `CommandPaletteProvider` handles (notes navigate; the four open in `EntityPopup`). Because that popup renders the real cards, `ToastProvider` wraps `CommandPaletteProvider` in `layout.tsx` — a card's delete needs the undo toast, and a provider only reaches its own subtree.
- **Graph** — the notes graph is a universal one-node-per-item graph over these edges; see the notes graph module above.
- **Tags** — a second synced association table, `entity_tags(entity_id, entity_kind, tag_id)`, is the single source of truth for tag membership across tasks, notes, bookmarks, events and highlights (the `tags` table holds only definitions). `src/lib/tags/entity-tags.ts` mirrors the edges writer: `setEntityTags(entityId, kind, tagIds)` diff-writes membership (deterministic uuidv5 ids, serialized per entity) and bumps the owning row's `updated_at` so a tag change rides the search reconciler's watermark; `deleteEntityTags` cleans up on an entity's delete, and `deleteTag` on a tag's (`bumpTaggedItems` touches what carried it). `useAllTags()` (`src/hooks/use-tags.ts`) is the one read of the definitions — every surface that resolves a tag id to a name and colour takes it from there, over a cached query, rather than writing the `SELECT` out again; `useEntityTags(ids)` (batched) reads membership for display; `useEntitiesByTag(tagId)` backs the ⌘K `tag:` view, and `useTaggedItems` the tag pages (see [Tags](#tags)). Filters are indexed joins (`… id IN (SELECT entity_id FROM entity_tags WHERE tag_id = ?)`); FTS aux carries resolved tag **names**. Tags live only here — no task, bookmark, event, or note row carries a tag field of its own.

## Search

Full-text search over every app is backed by **SQLite FTS5**, run in the same browser-local database. The whole layer lives in `src/lib/search/` with the React binding in `src/hooks/use-search-index.ts`.

**The index is a local-only, disposable cache.** It is never synced (not part of `AppSchema`), and `resetLocalDatabase` or a browser eviction wipes it. Every path tolerates it being empty or missing and rebuilds — so eviction, a schema bump, and a reset are all non-events. Three local tables:

- `search_index` (fts5) — one row per navigable entity: `kind, entity_id` (UNINDEXED) + `title, body, aux`. Covers note pages, top-level tasks, bookmark/quote/event blocks, and journal pages with text (kind `day`, with an empty `title`: `searchEntities` fills in the date and `dateKey` from the page). bm25 weights title ≫ body > aux.
- `occurrence_index` (fts5) — one row per logged occurrence: `occ_id, thing_id, thing_kind, at` (UNINDEXED) + `action, place, note`. Feeds the events Timeline only — occurrences stay out of ⌘K.
- `search_meta` — `schema_version`, `watermark`, `tag_names`, `backfill_done`, `backfill_cursor`.

**One reconciler is the sole maintainer.** `search-index.ts` registers a single `db.onChangeWithCallback({tables:['pages','blocks','tasks','tags']})` watcher; there are no per-write or per-delete hooks. It fires for both local edits and synced remote writes, so a watermark-based pass (upsert rows whose `updated_at` moved past the stored watermark, then prune orphans by anti-join against the live source rows) covers inserts, updates, and deletes from any source. Note bodies can't be extracted in SQL (nested ProseMirror JSON), so `derive-text.ts` derives them in JS via `extractNoteText`, with each `[[…]]` link reduced to its label (a change there needs a higher `SCHEMA_VERSION`, so every device rebuilds); every note edit bumps the owning page's `updated_at` (`touchNotePage` / the persister's `onPersisted`), so a page-level watermark catches block adds/edits/deletes. An item's row stores its tags' *names*, and a rename touches neither the item nor its links, so `search_meta` also keeps the names last read (`tag_names`): a changed name re-reads every item that carries the tag. Writes are serialized through one promise chain.

**Lifecycle** (`src/lib/powersync/db.ts`): `initLocal` calls `ensureSearchIndex()` (probe FTS5, create tables, read build state; on a `schema_version` mismatch it clears and forces a rebuild) then `primeSearchIndexLocal()` — which starts the reconciler and **builds immediately on local open** (a returning user's data is already local from prior syncs, so a wiped or version-bumped index rebuilds on the next launch with no manual reset). A first-ever user starts empty; the reconciler indexes rows as the first sync streams them in, and `buildSearchIndexAfterSync()` is the backstop. The backfill is batched, resumable (a persisted cursor), and reports progress through a small external store — surfaced as `SearchIndexProgressBar` on the header and a line in the sync popover.

**Query API** (`query.ts` + the pure `match-query.ts`): `searchEntities(query, {kinds?, limit?, perKind?, excludeId?})` parses the input into a `kind:` filter, `"exact phrases"`, and free terms (`parseSearchQuery`), builds an FTS MATCH (`buildMatch` — phrases locked to adjacency, terms prefix-matched), ranks by bm25, and returns hits with `highlight()`/`snippet()` markers. A 1-char query falls back to `LIKE`; when exact/prefix finds nothing, a bounded edit-distance pass (`fuzzyMatchTitle`) recovers typos. Highlight markers are private-use sentinels that surfaces split with `toHighlightSegments` (or strip with `stripHighlight`). Everything in `match-query.ts` is pure and unit-tested (`tests/search/`). `occurrences.ts` mirrors this for the timeline (`searchOccurrences`), matching text via FTS and subject-name matches via ids the caller resolves.

**Surfaces & fallback:** ⌘K (`CommandPaletteProvider`) and the `[[` picker (`useEntitySearch`) both call `searchEntities`; the events Timeline calls `searchOccurrences`. Each keeps an in-JS substring match as a live fallback and switches to FTS once `isSearchIndexReady()` (exposed to React as `useSearchIndexReady()`) — so search always works, including before the first build and if FTS5 were unavailable.

## Quotes App Structure

Route: `src/app/quotes/page.tsx`. Quotes are `type:"quote"` blocks on one hidden system page (`kind:"quote"`, key `"library"`) — no schema change; `content` is `{ text, author, link, favorite }`. `src/lib/quotes/quotes.ts` is the CRUD layer (`updateQuote` takes a partial patch), `src/hooks/use-quotes.ts` the live query, `QuoteCard` the editable card (masonry list, newest first; it picks its surface from the id, and `look.ts` its text size from the length), and `DashboardQuote` the favorites-weighted daily "quote of the day" (dashboard section + `variant="hero"` in the `HeroPanel` atop `/quotes`; its height and `Drift` colors are in `src/components/quotes/hero.ts`, shared with the skeleton). The optional source `link` renders as a `TaskLink` chip at the end of the attribution line (reused from Tasks), links out from the daily quote's `Attribution`, is searchable via the quote's aux (url + host), and is prefilled from a captured URL.

## Bookmarks App Structure

Route: `src/app/bookmarks/page.tsx`. Bookmarks are `type:"bookmark"` blocks on one hidden system page (`kind:"bookmark"`, key `"library"`). `src/lib/bookmarks/bookmarks.ts` is the CRUD layer (content JSON holds `url/title/note/favorite/unread/addedAt`; tag membership lives in the shared `entity_tags` table), `src/hooks/use-bookmarks.ts` the live query, three views of the list, newest first (see below), and `DashboardBookmarks` the unread-weighted daily "revisit" (dashboard section + `variant="hero"` in the `HeroPanel` atop `/bookmarks`; see `src/components/bookmarks/hero.ts`). Titles are fetched server-side via `/api/bookmark-metadata` (auth-gated + SSRF-guarded); a single omni-field on the page does both search and paste-to-add. Filtering by tag is one `TagFilterButton` beside that field, shown once a bookmark has a tag and hidden while a pasted link turns the field into an add action. It wears the first selected tag's colour and reads `<first> +N`; it filters the browse query in SQL and the FTS results in JS.

The layout switch on the list's heading picks a view, remembered per device (`useBookmarkView` in `src/components/bookmarks/view.ts`, which also holds each view's layout classes, shared with the skeleton):

- **Cards** — `BookmarkCard`: thumbnail, editable title and note, tags, the site, and read/unread, tags, star and a menu.
- **List** and **Tiles** — `BookmarkLine` and `BookmarkTile` (`BookmarkCompact.tsx`): the title is a link, with read/unread and a menu beside it. The menu adds Star and Edit, which opens the same `BookmarkCard` in a dialog.

`BookmarkParts.tsx` holds what all three share: the picture, the read button, the menu and refetching.

## Events App Structure

Routes: `src/app/events/page.tsx` (the grid) + `src/app/events/[id]/page.tsx` (single-subject detail). The Events app is an **occurrence log** — a dated history of things that happen — that also schedules tasks. An occurrence can attach to *any* entity, not just an event.

Two block types on one hidden system page (`kind:"event"`, key `"log"`, title "Events") — no schema change:

- **Event** (`type:"event"`) — a tracked "thing". Content JSON: `title/link/priority` (tags live in `entity_tags`), an optional `schedule` (`null` = log-only, no task materialization), a `daysBefore` lead time, `defaultPlace`, an optional external subject (`subjectKind`/`subjectId`), `active`, and materialization bookkeeping (`lastMaterializedKey`/`lastTaskId`/`lastLoggedKey`).
- **Occurrence** (`type:"occurrence"`) — one dated record ("Serviced · Jul 25"). Content JSON: `at` (ISO instant), `action` (the free "what happened" string), `place`, `note`, `source` (`manual`/`task`/`schedule`), and its subject (`subjectId` + a denormalized `subjectKind`).

**Occurrences attach to any subject.** The subject id lives in `content.subjectId` (queried via the `OCCURRENCE_SUBJECT_SQL` expression), NOT `parent_block_id` — a subject may be a note page id or task id that the `blocks.parent_block_id` FK would reject, so occurrence rows keep `parent_block_id` NULL. An event with no `subjectId` is its own subject; set one (the "Tracks" field) and the event's logs land on that other thing's timeline. Occurrences never write to the `edges` table and `RefKind` has no `occurrence`, so they stay out of backlinks, the graph, and the global ⌘K palette. They are searchable only in the events **Timeline**, through a dedicated local `occurrence_index` (see [Search](#search)).

Files:

- `src/lib/events/events.ts` — event + occurrence CRUD. `createEvent` (blank, log-only; accepts a caller-supplied `id` so navigation can beat the write and no empty card flashes first), `logOccurrence` (`at: null` stores an entry with no date)/`updateOccurrence`/`deleteOccurrence`, `deleteEvent` (cascades the event's own occurrences), and `deleteSubjectOccurrences(subjectId)` — called from each app's delete path so a deleted note/bookmark/quote/task leaves no orphan logs (there is no shared cross-app delete chokepoint). Pure stats helpers (`computeThingStats`/`statsFromAggregate`) derive last-done, average gap, expected cadence, overdue, and next-due.
- `src/lib/events/schedule.ts` — the pure, DB-free recurrence engine (like `capture.ts`, so tests don't load PowerSync): the `EventSchedule` union (`once`/`weekly`/`monthly`/`yearly`/`interval`), `nextOccurrenceOnOrAfter` (local-calendar, month-length clamping; `interval` is anchored to the last occurrence so "every N days" self-corrects to when the thing actually happened), `formatSchedule`/`describeSchedule`, and the `dueOccurrence` lead-window decision.
- `src/lib/events/recall.ts` — what a card and its page say at a glance, pure: `describeGap` (a usual gap in days, weeks, months or years), `dueStatus` (the one due pill: late, soon or later), and `countByMonth` (how often each thing happened in each of the last twelve months, by the month it was locally).
- `src/lib/events/actions.ts` — pure, DB-free helpers that keep the free-text `action` from fragmenting: `caseKey` (case/whitespace key → silent-snap + dedup), `stemKey` (inflection key → suggestions only), `editDistance`, `buildActionVocabulary`, and `rankActionMatches` (→ `exact`/`reuse`/`didYouMean` buckets). Stemming and fuzzy matching only *suggest*; the stored surface form is never rewritten, so a bad stem degrades a hint, never corrupts data.
- `src/lib/events/materialize.ts` — `materializeDueEvents()`, the client-side reconciler (no server cron; fired fire-and-forget from `useEventMaterializer` on the dashboard + `/events`; idempotent, StrictMode-safe). Two jobs: **complete → log** (a materialized task now `completed` records an occurrence at its completion time, closing the doing→record loop so cadence stays accurate and an `interval` advances) and **due → materialize** (turn a due schedule into a Task via a **deterministic** `uuidv5(eventId:occurrenceKey)` id, gated by `lastMaterializedKey` + a **pending-gate**). Both log to the *effective subject* = `subjectId ?? eventId`. Also `generateTaskForEvent(eventId)` — the user-fired counterpart: spawn a one-off task from an event on demand (works for log-only events too). It copies title/link/tags/priority (due today) and points the same complete→log slot at the task via a `manual:<taskId>` key, so completing it logs an occurrence of source `"task"` (vs `"schedule"`); the prefix leaves scheduled dedup untouched and never retires a `once` event. Both create paths read tags from `entity_tags`.
- `src/hooks/use-events.ts` — live queries: `useEvents`/`useEvent`, `useOccurrences` (all, or one subject's), `useThingAggregates` (per-subject count/first/last computed in SQLite so the grid never materializes rows in JS), `useThingMonths` (the last twelve months' entries, counted per thing by `countByMonth`), `useActionVocabulary`, `useSubjectLabels` (resolve subject ids → labels per kind for the cross-kind feed), `useAllOccurrenceSubjects` (every distinct subject + kind, so the Timeline resolves labels across all history for name matching), and `useEventMaterializer`.

The card views (All, Scheduled, Overdue) filter by tag through the same `TagFilterButton`, beside the tabs and painted by its tag; it is hidden on the Timeline tab, which lists occurrences rather than cards. Every card's `entity_tags` rows are read up front (events and non-event subjects alike) because the filter runs before the render window — a card off screen still has to be judged. The filter resets the window on change and the heading count follows it.

The **Timeline** view (`src/app/events/page.tsx`) searches the full occurrence history via `searchOccurrences` (`src/lib/search/occurrences.ts`): FTS over action/place/note plus every occurrence of a subject whose name matched, ranked and highlighted. Before the index is ready it falls back to an in-JS substring filter over the loaded window.

Components (`src/components/events/`):

- `EventCard` (list card) and `SubjectCard` (another app's item you have logged against, under that app's tile)
- `EventFacts` — `DuePill`, and `YearBars`: twelve bars, one a month, filled where it happened
- `EventDetailSurface` — the page for either: usual gap, next due or last logged, `EventHeatmap` (the last 53 weeks; it scrolls sideways on a phone), Make a task, schedule, and `EventSubjectField` ("Tracks", the other item its logs land on) at the left from `lg`, the log at the right
- `EventLogNow` — the way to log. It always opens Compose, so nothing is logged by accident: a popover on a desktop card, a dialog elsewhere. `variant` is `icon` (on other apps' cards), `tint` (the "Log" pill on an event card) or `main` (the page's filled button). `EventComposeDialog` is the same form for a menu item
- `ActionInput` — typeahead/dedup/fuzzy over the vocabulary, rendered as a positioned `div`, not a popover, so it can nest inside the Compose popover
- `OccurrenceLog` — a thing's log by month; each entry can be edited, or deleted with an Undo that puts it back under the same id
- `NewEventDialog` — a name, how it repeats, the usual place, a link and tags; it opens the new event's page
- `ScheduleFields` — the repeat line and its choices, in `NewEventDialog` and `EventScheduleDialog`
- `EventScheduleDialog` — how it repeats, the lead time, the task it makes, and a pause switch; removing the schedule can be undone

**Logging from other apps:** "Log an event" is in a note's page menu (`NoteBars.tsx`) and on the bookmark and quote cards — each passes its own `{subjectKind, subjectId}`. The corresponding deletes wire `deleteSubjectOccurrences` into `bookmarks.ts`, `quotes.ts`, `trash.ts`, and `TaskCard`'s permanent-delete branch.

`createTask` (`src/lib/tasks/create-task.ts`) takes an optional deterministic `id`, used by the materializer.

## Using Events

Every occurrence is one dated record — *what happened, when* — belonging to one subject; from that history Dash derives cadence, next-due, and overdue, and a schedule (if any) turns the same event into a task generator. The generic shapes:

- **Pure log (no schedule).** Make an event "Call Mom" and hit Log each time with the action "Called". Dash shows how often you call and when you last did; no tasks are created (`schedule = null`).
- **Self-correcting chore (`interval`).** "Service the car — every 6 months", lead 7 days. Seven days before it's due a task appears in Tasks; completing it logs a "Serviced" occurrence and the 6-month clock restarts from that date, not from the calendar.
- **Calendar reminder.** "Pay rent — monthly on the 1st", lead 3 days → a task each month on the 28th.
- **Log onto another thing.** On a note (or bookmark/quote), hit "Log an event" and type an action → the note grows its own timeline, and the entry also appears in the Events feed under the note's name (subject resolved by `useSubjectLabels`).
- **Scheduled event *about* another thing.** Set what an event "Tracks" (say, the Car note): its reminder tasks still fire, but each completion logs onto the Car note's timeline instead of the event's own (effective subject = `subjectId ?? eventId`).
- **Generate a task on demand.** "Make a task" (event card ⋯ menu, or the event's page) spawns a one-off task from any event right now — no schedule needed. Completing it logs an occurrence just like a scheduled task, so it also covers a log or task that was lost.

Reusing an action word: typing an `action` autocompletes from words already used; a case/spacing match ("Serviced" vs "serviced") snaps together silently on commit, while a tense or typo ("Servicing", "Servcied") is offered as *did you mean* and never rewrites what you typed.

## Data And Write Flow

### Read path

- UI components use `useQuery()` from `@powersync/react`
- Queries read from local SQLite, not directly from Supabase
- This keeps the UI fast and available offline

### Write path

There are three common write patterns:

1. Direct local execute
   - Used when the action should persist immediately
   - Example: some direct inserts/deletes via `db.execute()`

2. Debounced field updates
  - Implemented in `src/lib/shared/debounced-update.ts`
   - Used when rapid repeated edits should merge into one update
   - `debouncedJsonEdit()` (same file) changes one key inside a JSON column. Edits wait together and go into the row as it stands when they save, so two quick edits, or one from another device, don't undo each other. A page's properties are written only this way, through `updateNotePageProperties` (`src/lib/notes/notes.ts`)
  - Important for task editing and notes page metadata updates

3. Single-document editor persistence
   - Implemented in `src/lib/notes/editor/block-persister.ts` (+ `block-diff.ts`)
   - The editor holds one ProseMirror doc; on each edit a debounced flush decomposes it to block rows and writes them in one transaction
   - Before writing, the decomposed rows are diffed against the last-known set so net-zero churn (e.g. edit + undo within the debounce window) writes nothing, and sibling ranks are reused where possible to avoid rank churn
   - A failed flush retains the pending writes for a future retry instead of dropping them; remote row changes for a not-locally-dirty page reconcile back into the open doc with `addToHistory:false`

4. Debounced execute batching
  - Also implemented in `src/lib/shared/debounced-update.ts`
   - Used for insert-like or one-shot writes that should batch and dedupe

Important implementation notes:

- Pending updates are keyed by `table:id`, not just `id`
- `flushAllUpdates()` flushes queued executes before updates
- `tasks`, `pages`, and `blocks` are treated as having `updated_at`

## Auth And User Context

- `src/lib/shared/auth.ts` exposes `getCurrentUserId()`
- Many create flows fetch the user id before local writes
- `src/components/SettingsDialog.tsx` signs out through Supabase client auth

## App Registry And Visual Identity

- `src/lib/shared/apps.ts` is the central registry for each app's route, name, and icon for tasks, tracker, notes, quotes, bookmarks and events
- An app's colors come from `[data-app="<id>"]` in `src/app/globals.css`; a new app needs a block there, in light and dark, beside its registry entry
- The header, the app links (desktop bar and phone bar), and search all read this registry, so an entry shows up in each on its own
- If a new app is added, start there first
- **Stacking order**, so a layer added later doesn't land under one it should cover: dialog and drawer at 50, alert dialog at 60/61, the editor's `[[` menu at 80, and **toasts at 90** — a toast reports what just happened, so nothing that can raise one may hide it. An undo offered from inside a dialog and rendered behind it is worse than no undo, since the delete still went through
- **Every route has a face.** A `layout.tsx` per route sets the tab title (`"<Name> | Dash."`) and a `public/icon-<name>.svg` favicon, so a pinned tab says which app it is. The places that are not apps — Dash, a day, the year, the graph, tags, the trash — are no different: `src/lib/shared/destinations.ts` holds their `AppConfig`s. None belongs in the registry above, but each needs the identity the shared shell renders — and each is shared with its loading skeleton, so a route and its skeleton wear the same face
- **Reusing the notes backend:** Quotes, Bookmarks, and Events are feature-owned "system pages" (`src/lib/notes/system-pages.ts` — a `kind` tag + deterministic `uuidv5` id, hidden from `/notes`). This is the pattern for any app that wants storage/sync without a schema change (highlights use it too — `HIGHLIGHT_STORED_KIND`); extend `SystemPageKind` and add a thin CRUD lib + hook (mirror `src/lib/quotes/`, `src/lib/bookmarks/`, or `src/lib/events/`).

The notes app follows that same pattern, so new shell behavior should extend the shared primitives instead of introducing app-only chrome.

## Installed-App Feel

Dash is installed as a PWA, and the things that give a standalone web app away as a browser are mostly small. `globals.css` carries them together under one heading:

- **`overscroll-behavior: none`** on `html`/`body`, `contain` on scroll containers. The loudest tell: on Android a downward swipe at the top of a scroller fires pull-to-refresh and *reloads the app*; on iOS the rubber band drags the page off its background
- **`-webkit-tap-highlight-color: transparent`** — the grey flash on every tap
- **`-webkit-touch-callout: none`** on the body — long-pressing a link or image otherwise opens the browser's own "Open in new tab / Save image" menu. Typing surfaces opt back in
- **`user-select: none` on chrome only** (buttons, labels, tabs, menu items). A long press on a control should act on it, not raise selection handles — but a note, a quote and a task title stay selectable, which is the line native apps draw too

`src/lib/shared/haptics.ts` is the other half: a short buzz on actions that *commit* a change — a task ticked, an hour painted, something trashed with an undo. Deliberately sparse, since haptics stop meaning anything when everything buzzes, and never on navigation. `navigator.vibrate` is Android/Chrome only — iOS has no API for it at all — so it is a bonus, and anything that buzzes must also show what happened. Reduced-motion silences it: there is no "reduce haptics" query, and it reuses an escape hatch the user already has.

**Opening a screen offline.** `next.config.ts` precaches the app's shells (`APP_SHELLS`, ~6 KB gzipped each), so every section opens offline on a device that has never visited it — a screen cached only on visit would not open at all on a fresh install. The shells hold no rows, since every screen renders from local SQLite after hydration, so the list grows when an app is added and never when data is. Supplying `additionalPrecacheEntries` *replaces* the plugin's own `public/` scan rather than adding to it, hence `publicAssets()` beside it — without that the icons and web manifest silently leave the precache. `/tracker/[view]` names its three views with `generateStaticParams`, which makes them prerendered and precacheable rather than on-demand.

**What the precache is allowed to keep.** The service worker fetches every precache URL once, at install, and keeps the answer until that entry's revision changes — so a wrong answer, once stored, is permanent. Three rules keep one out:

- **Static files never meet the sign-in check.** `src/proxy.ts` excludes them from its matcher *by extension* (`svg`, `png`, `ico`, `json`, `txt`, fonts…), not by name, so a file added to `public/` is covered without being listed. A static file that goes through the check can be answered with the login page, and the precache would store that page under the file's URL. Nothing private lives in `public/`. `tests/shared/precache-guard.test.ts` pins which paths are checked and which aren't.
- **A redirect is refused, not followed.** `refuseRedirectedPrecache` (`src/lib/shared/precache-guard.ts`), passed as a precache plugin in `sw.ts`, rejects any response that arrived by redirect. Serwist otherwise follows it and stores the final page under the original URL; here the only redirect is the sign-in check, so following it means caching the login page as an icon or a whole shell, and a shell captured that way opens as the sign-in page offline. Rejecting one entry fails the install, which is the intent — the running worker stays in charge and the next update check retries. Supplying any `cacheWillUpdate` plugin switches off Serwist's own rejection of error responses, so the guard repeats it.
- **A known-bad copy is replaced by bumping `PUBLIC_ASSET_GENERATION`** in `next.config.ts`. A `public/` file's revision is its own hash folded with that constant, and an entry is never fetched again while its revision is unchanged — so nothing on a device can repair a bad copy of an unchanged file; a new revision makes every installed copy fetch it again.

To clear a bad entry on one device by hand, delete the precache under DevTools → Application → Cache Storage and reload. **Never "Clear site data"**: that also wipes IndexedDB and OPFS, which hold the local database and any file or tag that has not reached the server yet.

Data pages are deliberately not precached — one URL per note or per day is unbounded and would still miss the next one. They fall back to their section's shell (`fallbacks` in `src/app/sw.ts`): `/notes/<id>` → `/notes/_`, `/day/<date>` → `/day`, `/events/<id>` → `/events/_`, `/tags/<id>` → `/tags/_`. The table is `src/lib/shared/offline-shells.ts`, and each shell named there must be in `APP_SHELLS`. That works because none of those pages renders anything server-side — the notes route returns `null`, and the day, event and tag surfaces read their date/id from `usePathname` rather than `useParams`, which would come from the shell's own payload and pin every URL to whatever the shell was built for — so the shell hydrates, the router sees the real URL, and the right thing renders from SQLite. Notes, events and tags prerender the single id `_` as that stand-in, not their list: the list and the detail draw different placeholders, and HTML that does not match the address makes React throw the page away and draw it again.

A route's page must be a plain wrapper, not `export { X as default } from …`: Next cannot read segment config such as `generateStaticParams` through a re-export, and says nothing about it.

**Landing edits when the app goes away.** Writes are debounced before they reach SQLite (a second for a field, longer for a note body), so the newest keystrokes live only in a pending timer. `src/components/FlushOnHide.tsx`, mounted below PowerSync, flushes both queues on `visibilitychange → hidden` and `pagehide`. On a phone it first takes the focus from the field being typed in, since titles save when they lose it. `flushForPause()` then lets no write wait for 1.5s: a note's title is looked up before it is queued. **`beforeunload` alone would not do** — that fires when a *tab* closes, which is not how an installed app ends: a phone backgrounds it and the OS reclaims it later with no unload at all, and iOS standalone barely fires it. Anything relying on it loses whatever was mid-debounce, which surfaces as "my offline edits vanished" even though the loss happened on the way out, not on the way back. For a tab closed or reloaded on a desktop, the same component handles `beforeunload`: it starts the save and has the browser ask before leaving, only when a field or an open editor holds something unsaved (`hasPendingWrites`, `hasUnsavedBlockEdits`). It covers every screen, so no page needs a handler of its own.

**Picking up a deployment.** An installed app has no reload gesture — and `overscroll-behavior: none` turns off pull-to-refresh, the nearest thing to one — so a new version has to be applied deliberately. `src/app/sw.ts` sets `skipWaiting: false`, which makes Serwist listen for a `SKIP_WAITING` message and, more importantly, stops a new worker activating under a running page and leaving it asking for JS chunks the new deployment does not have. `src/lib/shared/app-update.ts` is the client half and the single place a reload happens, so the flush of pending writes before it can't be skipped by one path and not another. Three ways in: `AppUpdateWatcher` (mounted in the layout, inside the toast provider) offers a toast when an update lands mid-use and applies one silently when you return after `AWAY_BEFORE_SILENT_UPDATE_MS` — never over unsaved work, since writes are debounced and a reload would drop an edit the user believes is saved; and Settings has a "Check for updates" that applies one or says you're current.

Not done: `viewport-fit=cover` for an edge-to-edge layout under the notch. It needs `env(safe-area-inset-*)` applied across the header and side gutters, and checking on a real device.

## Motion System

Animation is standardized on the [Motion](https://motion.dev) library (`motion/react`) with one shared vocabulary so the whole app feels consistent (calm and subtle: short durations, one house easing curve, small offsets).

**Tokens (single source of truth):** `src/lib/shared/motion.ts` exports `DURATION` (`fast` 0.12 / `base` 0.2 / `slow` 0.4s), `EASE` (`standard` = the house curve `[0.2, 0.9, 0.2, 1]`, `exit`), `SPRING_SOFT` (micro-interactions), `STAGGER_STEP`, and reusable variants (`fadeSlideUp`, `staggerContainer`/`staggerItem`, `popoverPresence`). It is pure (no `motion/react` import) so it is unit-tested in the node project. The same values are mirrored as CSS custom properties (`--motion-duration-*`, `--motion-ease-*`, `--motion-stagger-step`) in `globals.css`, which the CSS animation utilities (`.animate-fade-slide-in`, `.animate-stagger`, `.transition-smooth`, …) consume.

**Primitives (`src/components/motion/`):** `Reveal` (scroll-triggered `whileInView`), `FadeIn` (mount entrance), and `AnimatedList` + `MotionListItem` (staggered enter/exit lists; pass `layout={false}` inside CSS `columns` containers where FLIP is unreliable, and `enter={false}` for a list that arrives with its screen and shouldn't make a second entrance). Prefer these over new bespoke animation code.

**From one screen to the next:** `src/app/template.tsx` wraps each screen in `ScreenTransition` (React's `<ViewTransition>`, which Next's React has and the installed one doesn't, so `tests/setup/dom.ts` stands in for it). Apps fade into each other; a screen inside an app (`/day/<date>`, `/events/<id>`) comes in from the right and leaves that way. Every screen draws its own header and app bar, so each is a `SharedPart`: named the same on both screens, it stays put while the rest changes, the named pill travels to the next app, and the main button changes shape. `events/template.tsx` does the same between the list and one event; days slide by `day-prev`/`day-next`. The CSS is under "Smooth Transitions" in `globals.css`.

- A `SharedPart` is stacked above the screens (`z-index` on its group), or a screen with a background of its own would fade in over it.
- The back button gets no such fade: React shows a page reached by `popstate` at once. What moves then is the content's own `.skeleton-settle-in`, so a new screen's scroller should carry it.
- The tracker keeps its views mounted, so there a tab or a week comes in from its own side by CSS (`.slide-in-side`, `--slide-from`).

**What answers an action:** `src/lib/shared/flourish.ts`. `move(element, name)` plays one short movement (`pop`, `star`, `shrink`, `round`, `paint`, …) and `mark(element, name)` draws one thing around it, which goes along if the element moves. Both run on the browser's own animations, so nothing renders again and a plain editor node can use them.

- Call them from the handler, never from an effect, so saved data loads quietly. `CaptureSaved` is the exception: it only ever appears in answer to a save.
- Each kind of action has its own mark, through its own helper: `ticked` a green ring, `starred` four glints as the star turns upright, `felt` a halo in the mood's color, `logged` a line round the stopwatch as its hand goes round. Taking it back gets `shrink` and no mark. Keep them quick, small and near what was pressed; nothing bounces about.
- `DrawnCheck` is the tick that draws itself. A ticked subtask or Today row stays up for a moment (`JUST_DONE_MS`, `TICKED_MS`) so the tick is seen; the second must stay under the write's 1s wait, or the row goes first. `.just-done` draws the stroke through a title.
- A picked mood fills with its color and a halo opens behind it. No faces.
- They move `scale`, `rotate` and `translate`; Motion owns `transform`.

**Lists:** `LeavingItems`/`LeavingItem` fade a deleted or filtered card out while the rest close up (bookmarks, quotes, events); `FoldingRows`/`FoldingRow` fold a row shut (trash).

**What scrolling must not pay for:** a loop that moves a background repaints every frame, even off screen, so `.skeleton` sweeps by `transform`. An observer that builds something early takes `nearScreen(px)`: `rootMargin` alone counts for nothing where the page scrolls inside an element. The tracker's journal builds its editors one at a time, each in an idle moment.

**Reduced motion:** every primitive gates on `useReducedMotion()` and renders a static element when reduced motion is preferred. `globals.css` also has a global `@media (prefers-reduced-motion: reduce)` block that neutralizes all CSS animations/transitions, so both mechanisms are covered.

**Where it's applied:** dashboard sections (`Reveal`), task list add/remove/complete (`AnimatePresence` on the tasks masonry + `TaskCard` exit — the DB delete is immediate and the card animates out as it unmounts), subtask and complete-toggle/mood micro-interactions, toasts, custom popover exits (`PagePeekPopover`, `DayPopover`), the tracker view tabs (a `layoutId` underline), and skeleton→content fade-in. The Base UI / vaul / cmdk overlays keep their own CSS `data-open`/`data-closed` enter/exit (converting them would fight the libraries' own mount control), and the notes list↔note swap has its own crossfade (an `AnimatePresence` there would remount the Tiptap editor).

**Testing:** DOM tests set `MotionGlobalConfig.skipAnimations = true` and stub what jsdom lacks (`matchMedia`, the two observers, `PointerEvent`) in `tests/setup/dom.ts` (wired via `setupFiles` in `vitest.dom.config.ts`) so `AnimatePresence` exits resolve synchronously and `useReducedMotion()` works under jsdom.

## Typography and Display Font

The type system has four roles, all wired through Tailwind v4 tokens in `src/app/globals.css` and loaded via `next/font` in `src/app/layout.tsx`:

- **Body** — Inter (`font-sans`), the global default.
- **Display / heading** — user-selectable (`font-heading` → `--font-heading`): Fraunces (default), Hanken Grotesk, Lora, or Bricolage Grotesque. Applied to wordmarks, page titles, section headers, dialog titles, tabs, filter pills, and filled buttons.
- **Soft / reflective** — Lora (`font-serif`): the journal, greetings, empty states, and quiet lines such as counts and summaries.
- **Mono** — Geist Mono (`font-mono`): notes code/query blocks, math inputs, log viewer.

Tracker numerals additionally use `tabular-nums` so digits align in columns.

Display-font switching:

- Each candidate exposes its own next/font CSS var (`--font-fraunces`, `--font-hanken`, `--font-serif` for Lora, `--font-bricolage`), applied to `<body>`.
- `--font-heading` is defined on `body` (not `:root`) and overridden by `body[data-display-font="…"]` rules. It must be on `body` because custom properties resolve `var()` against the declaring element, and the per-font vars live on `<body>`.
- `src/hooks/use-display-font.ts` (`useSyncExternalStore` + `localStorage`) writes the choice; a pre-paint inline script in the layout applies it before first paint to avoid a flash. Default (Fraunces) uses no attribute.
- Config and the `isDisplayFont` guard live in `src/lib/shared/display-font.ts`; the picker UI is the Display font section of `SettingsDialog`.
- One note can have its own font and text size (`src/lib/notes/note-text.ts`, `NoteTextDialog`), kept as `font` and `textSize` in its page properties. `.note-sheet` gets `data-font`, which sets both type variables under it, and `data-text-size`, which sets `--note-scale`. A text size in the note multiplies by that scale, and so does `--note-first-line`, which places the grips.

## PowerSync

- `src/components/powersync-provider.tsx` intentionally waits only for local init before rendering the app (and requests persistent storage via `navigator.storage.persist()` so the local DB + search index resist eviction)
- Cloud sync happens after the app is already usable
- `src/lib/powersync/db.ts` exposes `initLocal()`, `connectCloud()`, `reconnectCloud()`, and `resetLocalDatabase()`; `initLocal` also opens the local search index and builds it if needed (see [Search](#search))

This is one of the most important architectural choices in the codebase:

- local DB ready == UI may render
- cloud connected != required for first paint

## Debugging Entry Points

If you are debugging behavior in this repo, start from the narrowest owning surface:

- navigation or app shell issues: `AppHeader`, `src/components/shell/*`, route `loading.tsx`
- tasks editing issues: `TaskCard.tsx`, `TaskMetadataEditor.tsx`, `debounced-update.ts`
- activity/mood dialog issues: `ManageNamedColorItemsDialog.tsx` first, then the wrapper dialog file
- tag issues: `src/components/tags/*`, `src/lib/tags/*`
- hour grid behavior: `TimeGrid.tsx`, `use-hour-painting.ts`, `use-time-grid.ts`, then `TrackerWorkspace.tsx` or `DaySurface.tsx`
- sync/bootstrap issues: `powersync-provider.tsx`, `src/lib/powersync/db.ts`, `SupabaseConnector.ts`
- links / backlinks / references (`[[ ]]`, chips, graph nodes): `src/lib/links/*`, `src/components/links/*`, `RefMenuLayer.tsx`, `use-note-graph.ts` (see [Cross-App Links & References](#cross-app-links--references))
- command palette / global search / ⌘K: `src/components/command/CommandPaletteProvider.tsx` (UI), `src/lib/search/*` (index + query; see [Search](#search))
- search index not building / stale results: `src/lib/search/search-index.ts` and its wiring in `src/lib/powersync/db.ts`

A few repo-specific patterns matter repeatedly:

- Notes edit as one ProseMirror document (`SingleBlockEditor`); a debounced persister writes block rows and reconciles remote PowerSync changes back into the open doc.
- Other views use optimistic local state on top of PowerSync query data.
- Route loading uses real header chrome where possible and skeletonizes only the content below it.
- Mobile dialogs launched from overflow menus are opened outside the dropdown subtree to avoid key input problems.
- The app intentionally favors local responsiveness over immediate cloud confirmation.

## Common Validation Commands

```bash
bun run dev
bun run build
bun run lint
bun run test
bunx tsc --noEmit
```

### Testing

Vitest is split between fast node-based suites and a jsdom integration layer for hook-level and DOM-adjacent behavior.

- `tests/notes/` — notes-specific tests
- `tests/tasks/` — task-specific tests
- `tests/tracker/` — tracker-specific tests
- `tests/search/` — search text derivation + the pure query/fuzzy/highlight helpers
- `tests/tags/` — tag membership, edits, and pages
- `tests/shell/` — the shared header, menus, sheets, and toasts
- `tests/shared/` — reusable fixtures, builders, and assertions shared across app groups

Primary commands:

- `bun run test` runs both layers: the node-based suites, then the jsdom-backed integration suites.
- `bun run test:node` runs only the node-based suites.
- `bun run test:dom` runs only the jsdom-backed integration suites.

Both layers are Vitest suites. `bun test` starts Bun's built-in runner instead, which does not support the `vi.mock` hoisting or the jsdom setup these files rely on; `bunfig.toml` stops it with that message before it reports false failures.

See [tests/README.md](../tests/README.md) for the current suite map.

### Project Organization

- `src/app/` — App Router routes for the dashboard, tasks, tracker, notes, quotes, bookmarks, events, day, year, tags, graph, trash, login, share-target, and the metadata API route
- `src/components/` — shared shell UI (`shell/`, `ui/`) plus each app's own components
- `src/lib/shared/`, `src/lib/tasks/`, `src/lib/tracker/`, `src/lib/notes/`, `src/lib/quotes/`, `src/lib/bookmarks/`, `src/lib/events/`, `src/lib/highlights/`, `src/lib/tags/` — helpers grouped by responsibility
- `src/lib/powersync/` — local SQLite schema, database bootstrap, and sync connector
- `tests/` — Vitest suites grouped by app plus shared test helpers
- `docs/design/` — the design boards as plain HTML, with instructions; `docs/screenshots/` — the pictures in the README. Neither is part of the build

Feature entry points:

- `src/app/tasks/page.tsx` + `src/components/tasks/`
- `src/app/tracker/layout.tsx` + `src/app/tracker/[view]/` + `src/components/tracker/`
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/` + `src/components/notes/page/` + `src/components/notes/editor/`
- `src/app/quotes/page.tsx` + `src/components/quotes/` + `src/lib/quotes/`
- `src/app/bookmarks/page.tsx` + `src/components/bookmarks/` + `src/lib/bookmarks/`
- `src/app/events/` + `src/components/events/` + `src/lib/events/`
- Tags: `src/app/tags/` + `src/components/tags/` + `src/lib/tags/`
- Day and Year: `src/app/day/` + `src/app/year/page.tsx` + `src/components/day/` + `src/lib/highlights/`
- Capture: `src/app/share/page.tsx` + `src/components/capture/` + `src/lib/shared/capture*.ts`

## When To Update This Document

Update this guide when any of the following changes:

- a route gets a major structural rewrite
- shared shell behavior changes
- data flow or sync behavior changes
- a reusable component becomes the main owner of a workflow
- optimistic update or loading-state patterns change