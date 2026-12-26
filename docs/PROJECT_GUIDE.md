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
  - Mounts `ThemeProvider`, `PowerSyncProvider`, and Vercel analytics
  - `<body>` carries `suppressHydrationWarning` because the pre-paint display-font script mutates its attributes before hydration
  - Defines the global full-height app layout
  - Loads the app's fonts via `next/font`: Inter (body), Lora (serif/journal), Geist Mono (code), plus the display candidates Fraunces / Hanken Grotesk / Bricolage Grotesque. Each exposes a CSS var; the active display face is applied by a small pre-paint inline script that sets `data-display-font` on `<body>` from `localStorage` (see [Typography](#typography-and-display-font))

- `src/components/powersync-provider.tsx`
  - Initializes local SQLite first with `initLocal()`
  - Only after local init succeeds does it render the app tree
  - Starts `connectCloud()` in the background so sync does not block the UI

### Shared shell components

- `src/components/AppHeader.tsx`
  - Shared sticky header used by app pages
  - Renders differently on mobile and desktop
  - Handles theme toggle, sync indicator, logout, and the mobile overflow menu — which now carries only what the page passes as `mobileMenuItems`, and isn't rendered at all when there are none. **Settings moved to the switcher FAB on mobile**, where a thumb is; the header keeps the gear on desktop. `AppSwitcher` dispatches `OPEN_SETTINGS_EVENT` and `AppHeader` listens, so the dialog (and the importer it opens) stays mounted in one place rather than the switcher carrying a second copy.
  - Hosts `SearchIndexProgressBar` — a hairline bar on the header's bottom edge, shown only while the search index is building (see [Search](#search))

- `src/components/AppSwitcher.tsx`
  - App-to-app switcher used in the shell; its footer also links to the Dashboard and the vault Graph (`/graph`)
  - Uses the registry in `src/lib/shared/apps.ts`
  - Prefetches other app routes (and the graph) for faster handoff

- `src/components/MobileBottomFabs.tsx`
  - Shared mobile bottom shell used across the app
  - Holds the app switcher plus app-specific primary actions; the center action shell matches the switcher FAB's `bg-card` and `shadow-lg` surface

- `src/components/SyncIndicator.tsx`
  - Displays PowerSync connection/upload/download state
  - Used in the header so sync state is always visible
  - Its status popover also surfaces the search index state (`idle`/`building N/M`/`ready`/`unavailable`)

- `src/components/SettingsDialog.tsx`
  - Responsive settings surface (centered dialog on desktop, bottom drawer on mobile)
  - Sections: Account, Appearance (theme), Display font, Notifications (web push), Data (reset local data — confirming closes both dialogs at once, then wipes the local DB + search index and re-syncs in the background)
  - The Display font section uses `useDisplayFont` (see [Typography](#typography-and-display-font))

### Route-level loading behavior

- `src/app/{tasks,tracker,notes,quotes,bookmarks,events}/loading.tsx`
  - Route-level fallback for navigation into each app
  - Each renders the real header shell plus an app-specific skeleton from `src/components/skeletons/*` (shared with the cold-start boot skeleton)

- `src/components/AppBootSkeleton.tsx`
  - Cold-start fallback (shown by `powersync-provider` while the local DB opens) that picks the route-shaped skeleton by pathname (`/tracker/<view>` for the tracker; `/graph`, `/notes/<id>` and bare `/notes` for the graph, editor and notes overview), so a refresh boots into the matching skeleton with no blank gap

- `src/components/ui/skeleton.tsx`
  - The one skeleton vocabulary: `Skeleton` (a shimmer bone — the default, for detail pages/editors) and `SkeletonWave` (wraps a long scroll list; direct children breathe in a staggered top-down wave). Animation lives in `globals.css` (`.skeleton*`) and falls back to a static box under `prefers-reduced-motion`; content fades in over the skeleton it replaces (`.skeleton-settle-in`)

Important convention:

- The header is treated as stable app chrome, not data-dependent content.
- Loading UI should generally appear below the real header when possible.
- Every loading skeleton mirrors its real layout (desktop and mobile) so nothing shifts on handoff.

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
- `src/app/year/page.tsx` — the year list of highlights (see [Highlights](#highlights))
- `src/app/trash/page.tsx` — the cross-app trash
- `src/app/api/bookmark-metadata/route.ts` — auth-gated, SSRF-guarded server proxy that fetches a URL's `<title>`/OG metadata (used by bookmarks + capture to prefill titles)

### Shared components

- `src/components/AppHeader.tsx`
- `src/components/AppSwitcher.tsx`
- `src/components/MobileBottomFabs.tsx`
- `src/components/SyncIndicator.tsx`
- `src/components/LogViewerDialog.tsx`
- `src/components/ManageNamedColorItemsDialog.tsx`
- `src/components/tags/*` — shared tag selection and pill-strip primitives used by tasks, notes, bookmarks, and events. `TagSelector` owns the search-and-toggle popover: pass `allowCreate={false}` where it filters a list rather than tagging an item (the inline "Create <query>" row is wrong there), `align` for a trigger pinned to the right edge, and `triggerContent`/`triggerProps` when the trigger is an icon button. `TagFilterButton` is the filter-mode preset of it — capped at three tags, `summary="count"` for a numbered badge (tasks) or `"tag"` to name the first selected tag with `+N` for the rest (bookmarks, events), the name truncated rather than allowed to widen the control. `tagColor` paints it in that tag's palette and drops the tool ring, so it wears one border exactly like a task's tag pill; `size="md"` is for a search field — a 32px pill whose corners curve concentrically inside a 42px capsule; `variant="inline"` renders it as a rounded chip that takes the height of a pill group instead of the square tool control. The `tool` shell comes from `src/components/ui/tool-button.ts` — base, size and ring kept separate there so a coloured button isn't outlined twice — shared with the sort menu so the two can't drift.
- `src/components/ui/color-swatches.tsx` — the named-colour dot strip, used by `ManageNamedColorItemsDialog` (both the create form and the inline editor) and by the highlight dialog's tag row, so a palette or selected-ring change lands everywhere at once.
- `src/components/tracker/YearSelect.tsx` — the calendar icon plus year dropdown the tracker's two year views and `/year` all use.
- `src/components/ui/calendar.tsx` — the single date picker every date field renders (tasks, notes properties, query cells and filters, events, the day surface, the `/` date command). For single-date calendars it appends a quick-pick row — Today, Tomorrow, Next week — from `DATE_PRESETS`, with the matching day highlighted. The row is sized `w-0 min-w-full` so it takes its width from the grid instead of setting it; without that, the label row widened the calendar and stretched every day cell with it. Consumers that treat "no date" as a real value pass `clearable` to get a `×` at the end of the row (task due dates and the three notes date fields do); the rest omit it, since they require a date. Pass `presets={false}` to suppress the row, or an array of `{ label, date }` to replace it — an event log wants "Yesterday" where a due date does not. A caller that passes its own `footer` keeps it: the preset row renders above it rather than replacing it.
- `src/components/motion/*` — the shared Motion primitives (see **Motion system** below): `Reveal` (scroll reveal), `FadeIn` (entrance wrapper), `AnimatedList` + `MotionListItem` (staggered enter/exit lists), `Presence` (hand-rolled popover enter/exit). All honor reduced-motion.
- `src/components/journal/*` — the day journal, shared by the dashboard and the tracker: `DailyJournalEntry` (one day's inline editor over a lazily-created per-day page) and `WeekJournalDiary` (the tracker's week-of-days diary). See [Journal](#journal).

### Dashboard components

- `src/components/dashboard/DashboardHero.tsx` — the centered hero (greeting, search bar, contextual action/mood)
- `src/components/dashboard/DashboardGreeting.tsx` — presentational greeting: the date as a small serif eyebrow above the greeting (centered stack)
- `src/components/dashboard/HeroAction.tsx` — the contextual nudge button (opens a task, scrolls to a section, or navigates)
- `src/components/dashboard/MoodPicker.tsx` — a dot per configured mood (from the `moods` table) writing to `daily_ratings` (night hero + shared)
- `src/components/command/CommandPaletteProvider.tsx` — the global ⌘/Ctrl+K command palette, mounted app-wide in the root layout. Runs ranked full-text search across all five entities (via `searchEntities`, see [Search](#search)) — with match highlighting and note-body snippets — and runs Go-to-app (including the workspace Graph) / Quick-capture / New-item commands; built on `SearchPopup`. Filter tokens (`src/lib/search/filter-tokens.ts`, pure + unit-tested) parse the query into at most one `kind:` and one `tag:` filter plus free terms — they **combine** (`kind:task tag:work` = tasks tagged work), but never two kinds or two tags. Each renders as a labeled, colored, removable chip in the input (the tag chip in the tag's own color; both carry a "kind"/"tag" word); the input shows only the terms; backspace-at-start drops the nearest chip. "Filter by kind" / "Filter by tag" completion groups teach and apply them. A `tag:` filter lists every entity carrying that tag across apps — the cross-app "under a tag" view over `entity_tags` (`useEntitiesByTag`) — restricted to the kind when combined, with trailing text narrowing within. Also listens for reference-chip open events (see [Cross-App Links & References](#cross-app-links--references))
- `src/components/command/EntityPopup.tsx` — opens any task/bookmark/quote/event in a blurred modal by reusing that app's own card (looked up live by id; notes deep-link to `/notes/<id>`). Used by the palette, the dashboard hero nudge, and reference-chip clicks. It closes itself on either thing a card can do out from under it: the route changing (following an event title or a reference chip — an external link changes no path and leaves it open), and its entity ceasing to resolve, which is what deleting from the card's own menu does. Both lookups exclude trashed rows, like every list query
- `src/components/dashboard/TodayTasks.tsx` / `TodayTracking.tsx` — borderless reveal widgets
- `src/components/dashboard/DashboardQuote.tsx` / `DashboardBookmarks.tsx` — the daily "quote of the day" / "revisit" resurfacing cards (a `variant` renders either the compact dashboard tile or the larger hero atop `/quotes` and `/bookmarks`); render nothing until there's content
- `src/components/dashboard/DashboardJournal.tsx` — this week's journal as a Mon–Sun day strip (dots mark days with an entry, future days disabled) over the selected day's inline editor; one page per day (see [Journal](#journal))
- `src/components/dashboard/AppsFab.tsx` — bottom horizontal app strip (single-click nav) over a blurred scrim; a dashboard-specific order (bookmarks, tasks, tracker, notes, quotes) centered on Tracker, with the ends scroll-reachable on narrow screens
- `src/components/capture/QuickCapture.tsx` — in-app capture modal (opened by the dashboard Capture button / ⌘/Ctrl+I); seeds `CaptureTriage` from the clipboard (see [Universal Capture](#universal-capture))

### Task-specific components

- `src/components/tasks/TaskCard.tsx`
- `src/components/tasks/TaskMetadataEditor.tsx`
- `src/components/tasks/ManageTagsDialog.tsx`
- `src/components/tasks/TasksPageSkeleton.tsx`

### Tracker-specific components

- `src/components/tracker/ActivityToolbar.tsx`
- `src/components/tracker/TimeGrid.tsx`
- `src/components/tracker/WeekNavigator.tsx`
- `src/components/tracker/WeekViewSkeleton.tsx`
- `src/components/tracker/YearActivityGrid.tsx`
- `src/components/tracker/YearRatingGrid.tsx`
- `src/components/tracker/ManageActivitiesDialog.tsx`
- `src/components/tracker/widgets/*`

### Notes-specific components

- `src/components/notes/editor/*` — the single-document editor: `SingleBlockEditor` mount, the plain-DOM block NodeView (`blockNodeViewDom.ts`), the `taskLine`/`queryBlock` nodes, and the shared React overlays (`BlockMenuLayer`, `SlashMenuLayer`, `RefMenuLayer`, `TableToolbarLayer`)
- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts` / `NoteBlockEditorSlash.ts` — shared Tiptap nodes, marks, and extensions reused by the editor schema
- `src/components/notes/ReadOnlyBlockRenderer.tsx` — non-editable render of a page's blocks (peek/backlink previews) through the same schema
- `src/components/notes/BlockContextMenu.tsx`
- `src/components/notes/block-context-menu-options.ts`
- `src/components/notes/ManagePropertiesDialog.tsx`
- `src/components/notes/MobileRailDrawer.tsx`
- `src/components/notes/page/*`

### Library folders

- `src/lib/shared/apps.ts` — app registry used by header/switcher/FAB shell
- `src/lib/shared/auth.ts` — current-user lookup with session caching
- `src/lib/shared/share.ts` — parsing incoming share payloads and title generation
- `src/lib/shared/capture.ts` — pure capture classifier (`classifyShare`, `detectPlatform`, `looksLikeQuote`); no DB imports so it stays testable
- `src/lib/shared/capture-actions.ts` — `buildCaptureInput` (the triage's shared fields → the fields the chosen target stores) + the `saveCapture` dispatcher that writes a capture into the chosen app (bookmark/quote/task/note) + `captureResultHref`
- `src/lib/shared/daily-pick.ts` — shared deterministic "of the day" primitives (`dayNumber`, `hashInt`, pool/index salts) reused by the quotes + bookmarks daily picks
- `src/lib/shared/debounced-update.ts` — debounced local writes and execute batching
- `src/lib/shared/logger.ts` — runtime logging abstraction
- `src/lib/shared/ranked-order.ts` — reusable LexoRank ordering helpers that can be shared across app groups
- `src/lib/shared/utils.ts` — shared UI/class/date/escapeHtml helpers
- `src/lib/shared/display-font.ts` — display-font options, storage key, and the `isDisplayFont` guard (see [Typography](#typography-and-display-font))
- `src/lib/shared/greeting.ts` — pure time-of-day greeting pools + `timeOfDayForHour` (used by the dashboard hero and the next-best-action picker)
- `src/lib/shared/motion.ts` — the shared Motion vocabulary (durations, easings, spring, variants); the single source of truth for animation feel, mirrored by the CSS `--motion-*` tokens (see [Motion system](#motion-system))
- `src/lib/shared/item-colors.ts` — the 23 assignable color names shared by tags, tracker activities, and moods, with swatch, tag badge, grid cell, and chart/graph colors; stored names stay stable across all three
- Collection cards in Notes, Tasks, Quotes, Bookmarks, and Events, Tracker week widgets, Graph stages, Trash rows and toolbar, Day summary and entity rows, and Event detail panels use `bg-muted/40 dark:bg-card/80` with their own borders and layouts. `EntityPopup` reuses the Task, Bookmark, Quote, and Event cards on a solid `bg-background` backing. Task subtask panels use `bg-muted/50` in light mode and `bg-black/20` in dark mode. Dashboard sections remain unframed. Tracker week hour headers use `bg-muted` like the sticky Mood and Day columns. Activity cell fills keep small labels legible in both themes, while year-grid labels and other informational metadata use the full `text-muted-foreground` rather than reduced-opacity variants.
- Light-mode `--background` in `src/app/globals.css` is `oklch(0.985 0 0)`. `--field-surface` distinguishes Dashboard and Notes search triggers and the command/search popup inputs from the page and card fills. Graph search uses the same surface; small fields, inline card editors, document titles, and the rich-text editor retain their own backgrounds.
- `src/lib/dashboard/hero-action.ts` — pure rule+weighted-score picker (`chooseHeroAction`) for the hero's contextual nudge
- `src/lib/tasks/colors.ts` — tag palette and class helpers backed by the shared item colors
- `src/lib/tasks/tasks.ts` — priority, due-date, and URL helpers (`normalizeUrl`/`getLinkHost`/`extractFirstUrl`); pure (no DB) so the capture classifier can import it
- `src/lib/tasks/create-task.ts` — `createTask(...)` (extracted from the inline INSERTs so share/capture share one path)
- `src/lib/tasks/tags.ts` — tag creation helpers
- `src/lib/quotes/quotes.ts` / `quotes/daily.ts` — quote CRUD over the `kind:"quote"` system page (content `{ text, author, link, favorite }`; `updateQuote` takes a partial patch), and the favorites-weighted `pickDailyQuote`
- `src/lib/bookmarks/bookmarks.ts` / `bookmarks/daily.ts` / `bookmarks/metadata.ts` / `bookmarks/fetch-metadata.ts` / `bookmarks/ssrf.ts` — bookmark CRUD over the `kind:"bookmark"` system page, the unread-weighted `pickDailyBookmark`, the pure `parseMetadataHtml`, the SSRF host guard shared by both proxy routes, and `refreshBookmarkMetadata` (fills the title and stores the og:image as the bookmark's preview attachment, fetched through `fetchRemoteImage` to dodge CORS; `refreshBookmarkTitle` is the title+image wrapper). Two server routes back it: `src/app/api/bookmark-metadata/route.ts` (returns `{title,description,image,host}`; it streams until `</head>` or 1 MB — the cap only binds on pages whose head is mostly script). When scraping leaves the title or image empty it falls back to **oEmbed** (`src/lib/bookmarks/oembed.ts`), which is the only thing that works for a page rendered in the browser: YouTube serves a fetcher a shell with no og tags and an empty `<title>` whatever User-Agent it is asked with, so a video link had no title, description or image. An endpoint the page advertises (`<link type="application/json+oembed">`) is preferred, with a small table for providers like YouTube that advertise nothing. A discovered endpoint is chosen by the page — the one attacker-controlled URL this server fetches — so it must be **on the page's own host**, and still goes through the blocked-host guard: that guard alone would follow a redirect from a public host to a private one, and cross-host providers are the ones in the table, which we vetted. What counts as a gap is the point: `parseMetadataHtml` reports whether each value is the page's own answer (`og:`) or a site-level fallback (`<title>`, `name="description"`), because YouTube's shell says " - YouTube" and describes YouTube — non-empty and useless. So an `og:` value always wins, a site-level title loses to the provider's, and a site-level description is dropped only when the page said nothing about *itself* at all — no og:title and no og:image, the shell signature — since otherwise a `name="description"` is very likely the real thing (oEmbed carries none, and nothing beats boilerplate). A page that gave its own title and an image is never asked twice and `src/app/api/remote-image/route.ts` (streams the image bytes; shared with the notes editor's inline images)
- `src/lib/events/events.ts` / `events/schedule.ts` / `events/actions.ts` / `events/materialize.ts` — event + occurrence CRUD over the `kind:"event"` system page, the pure recurrence engine, the pure action-vocabulary helpers, and the on-mount reconciler that materializes due scheduled events into Tasks (see [Events App Structure](#events-app-structure))
- `src/lib/tracker/activities.ts` — tracker activity palette and cell/dot class helpers backed by the shared item colors
- `src/lib/tracker/ratings.ts` — `setDailyRating` upsert (insert/update/clear) for the mood picker, shared by the dashboard
- `src/lib/tracker/moods.ts` / `src/hooks/use-moods.ts` — the user-configurable, ordered mood scale (`moods` table): `DEFAULT_MOODS` seed, `moodByValue`/`moodHex`/`moodDotClass`, and `moodRange`/`moodTier` (good/bad-day classification computed from the scale's range). `daily_ratings.score` stores a mood's `value`.
- `src/lib/tracker/day-keys.ts` — UTC-naive/local date-key helpers, incl. `recentNaiveWindow` for the "logged in the last 2h" check
- `src/lib/tracker/year-insights.ts` — pure, DB-free year rollups for the tracker year views: `computeActivityYearInsights` (total hours, monthly totals, and a per-activity breakdown — hours/share, monthly trend, weekday pattern, cadence, peak month and recency — plus a sleep-per-night rollup; future-excluded via a UTC now-gate) and `computeMoodYearInsights` (average + coverage, monthly/weekday mood averages, a per-mood-level breakdown — days/share, monthly & weekday counts, streak, peak month, recency — and a weekly-rhythm summary; local-date gated). Rendered by `src/components/tracker/year-insights.tsx`
- `src/hooks/use-notes.ts` — local SQLite query hooks for note pages and blocks (excludes `properties.kind`-tagged system pages from Notes lists)
- `src/hooks/use-quotes.ts` / `src/hooks/use-bookmarks.ts` / `src/hooks/use-events.ts` — live query hooks reading the quote/bookmark/event blocks off their system page (a "settled" latch keeps the empty state from flashing during the page-id → query swap); `use-events.ts` also serves occurrences, per-subject aggregates, the action vocabulary, subject-label resolution, and `useEventMaterializer`
- `src/lib/links/tokens.ts` / `links.ts` / `resolve.ts` — the cross-app link layer: the `[[label|kind:id]]` token grammar (`parseRefTokens`/`stripRefs`/`formatRefToken`/`refKindAccentVar`), the generic reader/writer over `edges` (`reconcileEntityRefs`/`replaceEdges`/`deleteEntityEdges`, serialized per source id), and the opaque-id → `{kind,label}` resolver. See [Cross-App Links & References](#cross-app-links--references)
- `src/components/links/*` — `EntityRefNode` (shared inline chip Tiptap node), `RefField` (wraps a plain card field as a one-line rich editor hosting chips), `Backlinks` (inline inbound chips, notes rail), `LinkedFrom` (card "N linked" popover: local graph + linking-items list)
- `src/hooks/use-links.ts` / `use-entity-search.ts` — reactive backlinks (`useBacklinks`) and the shared all-entity `[[` search. `useEntitySearch` runs the ranked FTS query when the index is ready and falls back to the in-JS per-app match otherwise (see [Search](#search))
- `src/lib/search/*` + `src/hooks/use-search-index.ts` — the local full-text search layer: `derive-text.ts` (pure per-kind → `{title,body,aux}` derivation), `search-index.ts` (the FTS5 engine — probe, DDL, watermark reconcile, backfill, progress store), `query.ts` (`searchEntities` — the ranked query API for ⌘K + `[[`), `match-query.ts` (pure query parser + fuzzy + highlight helpers), `occurrences.ts` (`searchOccurrences` for the events timeline). `use-search-index.ts` binds the progress store to React. See [Search](#search)
- `src/components/SearchIndexProgressBar.tsx` — the one-time build indicator on the app header (renders nothing when idle)
- `src/lib/storage/*` + `src/hooks/use-attachment-url.ts` / `use-attachment.ts` / `use-entity-image.ts` — the file-attachment layer. Bytes live in a private Supabase Storage bucket (`attachments`), never in PowerSync — only the `attachments` metadata row syncs. `attachFile(file, {pageId}|{blockId})` caches the bytes locally (`local-blob-store.ts`, OPFS with an IndexedDB fallback) and inserts a `pending` row; a caller whose owner row isn't written yet splits that in two — `storeFileBytes`, then `insertAttachmentRow` once the owner exists — because a row uploaded ahead of its parent is refused by the foreign key and dropped, leaving the file on one device (`discardStoredBytes` drops bytes that never got a row, which is the whole cleanup since nothing else refers to them); `attachment-sync.ts` is a `db.onChange` reconciler (the sole bytes maintainer) that uploads pending rows (`UPLOAD_CONCURRENCY` at a time — independent requests that would otherwise queue one behind another on a vault import), resolves a view URL (local cache → download-and-cache), and sweeps Storage objects with no live row — the offline-safe cascade-delete backstop. `paths.ts` holds the pure path/validation/orphan helpers, and `remote-image.ts` is the one client path for pulling a remote image in through the `/api/remote-image` proxy: `fetchRemoteImage` for the bytes, and **`fetchPreviewImage`** — shared by a link card's thumbnail and a bookmark's preview — for a stored `og:image`, because all three steps have to agree. It bounds the image to 640px (`downscale.ts`) since an og:image is routinely 2400px for a card that draws it a tenth that wide, and the browser's one-pass reduction at that ratio uses its cheap filter, which makes a banner carrying text look ragged; stepping down by halves once, on the way in, is both sharper and a fraction of the bytes to sync. SVG and GIF are left alone (a vector already scales; a canvas keeps a GIF's first frame and silently drops the rest), and every failure path returns the original blob, so the worst case is the picture we already had. Re-encoding changes the format and `extFor` trusts a file name's extension over the mime type, so the original extension is dropped rather than left lying about the bytes. `blob-preview.ts` is a bounded in-memory cache (primed by `attachFile`, evicted oldest-first on an entry and byte budget) holding both the blob and **one stable object URL per attachment id**. It exists for two reasons, and a flicker-free paste needs both: reading bytes back out of the local store is async, so `NoteImageView` reads the URL *during render* rather than resolving in an effect (which paints a placeholder for a frame first); and the editor replaces its whole document whenever rows change — which rebuilds every `<img>` — so the src has to be a string the browser has already decoded. A URL minted per mount re-fetches and re-decodes on each of those rebuilds, which is visible. A shared URL needs shared ownership, so consumers `acquirePreviewUrl`/`releasePreviewUrl` and it is revoked only once nothing holds it *and* it has left the cache, deferred a tick so a remount that re-acquires cancels it (React's development double-mount does exactly that). `resolveUrl` still mints its own URL from the cached blob for callers that own their lifetime, and `useAttachmentUrl` swaps a re-resolved URL in *before* revoking the old one, so an upload finishing never blanks a live image. `deleteEntityAttachments(id, ctx?)` joins an entity's delete fan-out (see `deleteBookmark`, the block persister's DELETE, and `deleteNotePage`). Lookups: `useAttachmentUrl` (a row → a viewable URL), `useAttachment` (one row by id — how an inline image resolves, since it carries an attachment id rather than an owning entity id), `useImageSource` (the whole chain — preview → id → row — shared by every surface that renders a stored image from an id alone), `useEntityImages(ids)` (the first image for each of a list's entities, batched — one query for every card on screen, asking `block_id` and `page_id` as two branches of a `UNION ALL` so both stay indexed) and `useEntityImage` (the same for one entity). Surfaces: the notes editor's inline images and page banners (see [Notes App Structure](#notes-app-structure)), the Notes details rail (`NotesDetailsRail.tsx` — upload, image thumbnails, download, delete; it lists every file on the page, so a block-owned inline image shows as "In the page" and can only be removed by deleting the image itself), and bookmark preview images (the list calls `useEntityImages` and hands each card its row; `BookmarkCard` only resolves the URL)
- `src/lib/shared/trash.ts` + `src/hooks/use-trash.ts` / `use-trash-action.ts` + `src/components/toast/ToastProvider.tsx` — the shared soft-delete (trash) layer. Deleting a bookmark/quote/event/note-page/task stamps a reversible marker — `blocks.deleted_at` / `pages.deleted_at`, or `tasks.state='trashed'` — instead of destroying rows; relationships (edges/tags/attachments/occurrences) survive so a restore is lossless. `softDeleteEntity`/`restoreEntity` flip the marker (bumping `updated_at` so the search reconciler catches it) and cascade the occurrence log; `purgeEntity` delegates to the existing hard-delete functions for the real fan-out. Every list/search query gains `deleted_at IS NULL` (the central `useSystemPageBlocks` seam covers bookmarks/quotes/events). `useTrashAction` (via the app-wide `ToastProvider`, mounted in `layout.tsx`) is the delete→undo-toast entry point every card calls; `useTrashedItems` feeds the global `/trash` page, reachable from the AppSwitcher footer + ⌘K palette like Graph. Its bulk controls (Select, Restore all, Delete all, and Restore/Delete over a selection) sit in a toolbar above the list rather than the header's `actions` slot, which renders on desktop only — a phone had no way to empty the Trash. `purgeEntities`/`restoreEntities` run a list one at a time, since each purge is a fan-out across several tables; the caller passes a snapshot because the reactive list shrinks as they land, and the selection is read off the live list so an item removed on another device drops out instead of being acted on twice. Note *blocks* are excluded (the editor owns them); trash covers note *pages*.
- `src/hooks/use-derived-state.ts` — `useDerivedState(source, transform)`: local editable state that re-syncs from a prop via adjust-during-render (the endorsed alternative to a setState-in-effect), used by `TaskCard`
- `src/hooks/use-autosize-textarea.ts` — grows a textarea to fit its content, recomputing on width/masonry-column changes (quote + bookmark cards)
- `src/hooks/use-display-font.ts` — reads/writes the selected display font via `useSyncExternalStore` + `localStorage`, applying it to `<body data-display-font>`
- `src/hooks/use-settled-timestamp.ts` — page-keyed timestamp display that keeps the last settled value while debounced writes are pending, adopts the DB timestamp once writes finish, and refreshes relative labels on the shared time tick; the hook owns page changes rather than requiring a reset effect from its caller
- `src/hooks/use-edge-swipe.ts` — mobile edge swipe gesture detection
- `src/hooks/use-page-nav-stack.ts` — page navigation stack with sessionStorage persistence (used by breadcrumb)
- `src/hooks/use-property-definitions.ts` — reactive query hook for workspace property definitions
- `src/hooks/use-optimistic-value.ts` — generic optimistic-override hook (keyed on a serialized upstream snapshot) for edits that render before a DB write round-trips; `NotePageProperties` uses it for the page-level custom-value map. It clears whenever the upstream changes, so it is wrong for a field while it is being typed in: a debounced write landing mid-edit replaces the upstream with an older copy. A field holds its own draft while focused instead (`PropertyValueEditor`)
- `src/hooks/use-greeting.ts` — snapshots the greeting/date once per mount (single seed shared by hero + collapsed top bar)
- `src/hooks/use-hero-action.ts` — gathers live signals (tasks, recent tracking, mood, journal) and returns the chosen hero action + most-relevant task
- `src/lib/notes/notes-content.ts` — note document normalization, serialization (including math nodes), and plain-text extraction
- `src/lib/notes/notes-tree.ts` — tree building and visible block ordering helpers for note blocks
- `src/lib/notes/banner.ts` — a page's banner image: reading it out of `pages.properties`, writing it back, storing a picked file or a remote URL, and the drag-to-crop maths — see [Notes App Structure](#notes-app-structure)
- `src/lib/notes/import/*` — the Logseq/markdown importer: `logseq-normalize` (Logseq syntax → plain markdown, pure), `page-properties` (`key:: value` reading and reference unwrapping), `property-mapping` / `tag-mapping` (censuses + suggested actions), `title-allocator` (filename → unique title), `asset-index` (image reference → picked file), `pick-markdown-files`, `scan-import` (the dry run), `run-import` (the writes). Everything but the last two is pure — see [Notes App Structure](#notes-app-structure)
- `src/lib/notes/editor/*` — the single-document editor's non-React core: `block-schema` (the `block` wrapper node + `blockContent` grouping), `block-document` (assemble rows → one doc / decompose doc → rows, incl. legacy `taskList` → task-block migration), `block-diff` (churn-minimal rank/write diff), `block-persister` (debounced save + remote reconcile), `block-commands` (native split/merge/indent/outdent), `block-id-plugin` (stable block ids), `block-normalize` (one-content-node-per-block invariant), `slash-single` (slash detect/apply), `markdown-paste` (parse pasted raw markdown text → block/`taskLine` nodes; detection + insertion for the editor's `handlePaste`, incl. `pasteUrlAsLink` which links a pasted bare URL and `insertBlockNodes`, the shared slice insert), `image-insert` / `image-adopt` (inline images — see [Notes App Structure](#notes-app-structure)), and `extensions` (the assembled Tiptap extension list)
- `src/lib/notes/query-block-content.ts` — encode/decode codec between the query UI's `QueryBlockConfig` and the stored note document (config lives in a `queryBlock` node's attrs)
- `src/lib/notes/notes.ts` — note page CRUD, metadata writes, attachment upserts, edge reconciliation, and the `ensureSystemPage` helper (feature-owned pages; `createStarterBlock: false` for lazy-created surfaces like the journal)
- `src/lib/notes/system-pages.ts` — deterministic ids for "system pages": notes pages tagged with `properties.kind` (e.g. `journal`) and located by `uuidv5(kind:userId:key)`, so features can reuse the notes store while staying hidden from `/notes`
- `src/lib/notes/page-nav-stack.ts` — pure push/pop/popTo logic for the page breadcrumb stack
- `src/lib/notes/properties.ts` — CRUD operations for property definitions and custom property value parsing

### PowerSync integration

- `src/lib/powersync/AppSchema.ts` — local schema definition, including each table's **local indexes**. These exist only in this device's SQLite file: PowerSync builds them over the same `json_extract` expression its views select, so a query written against a view uses them, and adding one needs no Supabase column, sync-rule change or migration — the next launch rebuilds it. An index earns its place when its predicate is *selective* and its query runs on a screen opened often or re-runs on every write to its table; a filter that matches most rows gains nothing, because the planner won't choose the index. Two traps: an `OR` across two columns makes SQLite abandon both indexes and scan (ask the two columns as branches of a `UNION ALL` instead — see `useEntityImages`), and every index is paid for on each insert
- `src/lib/powersync/db.ts` — database instance and lifecycle: `initLocal` (opens local SQLite, then ensures + primes the search index), `connectCloud`, `reconnectCloud`, `resetLocalDatabase` (drops the search index so it rebuilds)
- `src/lib/powersync/SupabaseConnector.ts` — sync connector implementation. `uploadData` pulls up to `CRUD_BATCH_LIMIT` (1000) CRUD entries per call — it is called again while anything is left, so this only decides how many round trips a bulk write costs — collapses them to one net op per (table, id), and executes them **per table** in `UPSERT_CHUNK`/`DELETE_CHUNK` sized requests (a thousand rows of block content is several MB, and PostgREST puts delete ids in the URL). Grouping per table which loses the order the local writes were made in — so `upload-helpers.ts` holds the order it has to be put back into: `PUT_TABLE_ORDER` sends a parent table before anything that references it (`pages` → `blocks` → `attachments`, `tags` → `entity_tags`), `DELETE_TABLE_ORDER` the reverse. **A table with a cross-table foreign key must be listed**: anything absent sorts last, alphabetically, and a child row that reaches Supabase before its parent is refused (SQLSTATE 23503) and dropped by `upsertSkippingOrphans` — silently, since the local row is fine. That drop is a backstop for a genuine create/delete race, not a substitute for ordering. Every other failure is rethrown as an `UploadError` **carrying the server's SQLSTATE**, because the code is the only thing separating "retry this" from "this can never work": a data, integrity or access error (`isFatalResponseCode` — classes 22, 23, 42) discards the batch, since the queue is strictly ordered and one unsatisfiable op otherwise blocks every write behind it forever.
- Ordering within a table, and across batches, comes from the op order — which is the order of the local writes. So **a row must be written locally after the row it points at**: see `storeFileBytes`/`insertAttachmentRow` in the attachment layer, and the note importer, which writes its `attachments` rows after the page's own transaction.

### Tests

- `tests/notes/*` — notes-specific Vitest suites
- `tests/tasks/*` — task-specific Vitest suites
- `tests/tracker/*` — tracker-specific Vitest suites
- `tests/quotes/*` / `tests/bookmarks/*` — quotes/bookmarks daily-pick + metadata suites
- `tests/events/*` — the recurrence-engine (`schedule.ts`), action-vocabulary (`actions.ts`), and event/occurrence parse (`events.ts`) suites
- `tests/links/*` — the cross-app reference token grammar (`tokens.ts`)
- `tests/search/*` — search text derivation (`derive-text.ts`) and the pure query grammar / fuzzy / highlight helpers (`match-query.ts`)
- `tests/shared/*` — shared fixtures, builders, and assertions reused across app groups (incl. the capture classifier)
- `tests/README.md` — current suite map and short descriptions of what each test file covers

### Notes App Structure

Routing (path-based, shell in the layout):

- URLs are path-based: `/notes` (overview), `/notes/<id>` (a note) — no `?page=`/`?view=` query params or fallbacks. The graph is not one of them: it maps every app, so it lives at `/graph` (`src/app/graph/page.tsx`), outside the notes shell whose rails it never shows. The route is an optional catch-all `src/app/notes/[[...slug]]/page.tsx`, but the page itself returns `null`.
- **A surface waits for its data once.** A watched query re-runs whenever a table it reads is written, and reports `isFetching` while it does; `isLoading` means "no result yet" and goes back up when the query is mounted afresh, which a route change does. Gating a screen on either raw flag sends it back to a skeleton while it already has rows on screen, and returning to it looks like opening it for the first time. `src/hooks/use-settled.ts` turns that into "has loaded at least once"; use it for any surface-level gate (`useSystemPageBlocks` feeds it `isLoading || isFetching`, which is the pair to latch on). The notes overview did this wrong *and* paid for three full-table `COUNT(*)` scans (one over `blocks`, re-run on every keystroke's write) to produce a loading flag whose numbers nothing read
- **A page's summary costs a block read.** `NOTE_PAGE_SELECT` carries a correlated subquery pulling the first block's JSON per page, which is right for a handful of cards and wrong for every page in the vault. `useAllNotePages` (always mounted — it feeds the wikilink title index) uses `NOTE_PAGE_COLUMNS` without it; `useAllNotePagesWithPreview(enabled)` is the summary-bearing list, taken only by the page-search popup while it is open and by the command palette, which only mounts when open
- **A screen you come back to should already be there.** Leaving an app unmounts its screen and closes every query it was watching, so returning rebuilds them from nothing — a skeleton on every navigation, which is the difference between an app and a website. `src/hooks/use-cached-query.ts` keeps the rows each query last settled on outside React, keyed by the query and its parameters, and a remount paints them while the real query re-runs. Use it for screen-level lists: Trash's three lists and Graph's edge, task, and journal queries join the cached notes and system-page lists. Event detail also caches its event lookup by id, occurrence timeline, and aggregate so a return visit can render the detail and timeline immediately. Its `isLoading` means "nothing to show", and its optional `isFetching` is false while remembered rows are shown; the occurrence hook still guards an uncached first load against a premature "not found". Keeping the `WatchedQuery` itself alive between mounts was the other option and was not taken: a live query re-runs on every write to the tables it reads, so every screen ever visited would go on querying in the background. Remembered rows are only ever shown to the query that produced them, and only while that query has no result of its own; `clearRememberedQueries()` runs on a local reset and on sign-out, where the rows describe a database or an account that is no longer there. The other half of the same problem was the user id: it is cached, but `useCurrentUserId` resolved it through a promise, so every mount rendered once with `null` and any screen deriving a system page from it had nothing to query on its first render — `cachedUserIdOrNull()` makes it synchronous once anything has resolved it
- **One query for a list, not one per row.** A hook that reads a row's companion data — its tags, its preview image — belongs on the list, keyed by every visible id, not inside the card. Twenty cards each running their own lookup is twenty live queries that all re-run whenever anything writes to that table. `useEntityTags(ids)` and `useEntityImages(ids)` both return a `Map` the list indexes into; measured, batching the bookmark cards' image lookup took 20 cards from 13 ms to 0.04 ms
- The whole workspace UI lives in `src/components/notes/page/NotesWorkspace.tsx`, mounted by `src/app/notes/layout.tsx`. Because it sits in the **layout**, it persists across surface changes (overview ↔ note ↔ graph are just param changes) and, crucially, **above the route loading boundary** — so navigating between notes never unmounts and re-skeletons the pages rail. `loading.tsx` returns `null` for the same reason (a full-page skeleton there would flash over the persistent rail); a cold load is covered by `AppBootSkeleton`. `NotesWorkspace` derives its surface from `usePathname()`.
- Two flash fixes ride on this: page cards navigate via the in-app transition (`selectPageOnClick` intercepts a plain left-click, letting cmd/ctrl/middle-click still open a new tab), and the details rail keeps its last content during a param swap (page-keyed adjust-during-render snapshot) so it doesn't blink data → skeleton → data.

Responsibilities:

- Registers the notes app in the shared shell and launcher.
- Orchestrates the overview, editor, and graph surfaces from the path (see Routing above).
- Keeps the desktop pages/details rail preference in `useNotesLayoutState` as a `useSyncExternalStore`-backed `localStorage` store, with the default rail layout as the server snapshot so hydration stays consistent.
- Reads pages, blocks, backlinks, attachments, and mentions from local SQLite through `src/hooks/use-notes.ts`.
- Resolves note page tag ids from the `entity_tags` table (batched via `useEntityTags`) through the shared `tags` table.
- Supports custom page properties stored in `pages.properties.custom`, resolved against workspace-wide `property_definitions`.
- Uses `ManagePropertiesDialog` for workspace-wide property definition CRUD (create, rename, delete, emoji icons, and select-option editing).
- Preserves the shared header-first loading model used across the app.
- The page is edited as ONE ProseMirror/Tiptap document (`SingleBlockEditor`): each `blocks` row is a `block` node, so split/merge/indent/nesting/selection/undo are all native ProseMirror behavior (one undo timeline — Ctrl+Z and the toolbar buttons are identical). The block-row DB model is unchanged; a persister assembles rows → doc on load and decomposes doc → rows on save.

Key modules:

- `src/components/notes/page/*`
  - Route-local overview, navigation, details, search, and supporting notes hooks.
  - Includes the notes editor header metadata row, which reuses the shared tag selector and tag pill strip.

- `src/components/notes/editor/SingleBlockEditor.tsx` + `useSingleBlockEditor.ts`
  - Mounts one Tiptap editor for the whole page from the block rows, owns the persister lifecycle + remote reconcile, and routes the structural keys (Enter/Tab/Backspace) through `editorProps.handleKeyDown` so block-level behavior beats plugin keymaps. Also handles `[[page]]` reference click/hover.

- `src/components/notes/editor/blockNodeViewDom.ts`
  - Plain-DOM NodeView for the `block` wrapper (a hover grip that opens the block menu). Plain DOM instead of a React NodeView per block keeps large pages fast; a single shared React `BlockMenuLayer` renders the actual menu.

- `src/components/notes/editor/BlockMenuLayer.tsx` / `SlashMenuLayer.tsx` / `RefMenuLayer.tsx` / `TableToolbarLayer.tsx`
  - One shared React overlay each (not per block): the grip's block menu (convert/color/move/delete), the caret-anchored slash-command menu, the `[[`-triggered reference autocomplete, and the table add/delete row+column controls. `RefMenuLayer` searches **all entities** and inserts an `entityRef` chip node bound to the target id; it's portalled to `<body>`, fixed-positioned at the caret, viewport-clamped, and re-anchors on scroll (see [Cross-App Links & References](#cross-app-links--references)). Shared with the cards' `RefField`.

- `src/components/notes/MarkdownCheatsheetDialog.tsx`
  - Reference popup (opened from the editor's three-dot "Shortcuts" item) listing every markdown/keyboard shortcut, grouped and color-accented.

- `src/components/notes/graph/*` + `src/hooks/use-note-graph.ts` + `src/lib/notes/graph.ts`
  - A universal, Obsidian-style graph of the vault: **one node per item** — every note page plus any task/bookmark/quote/event that participates in a link (see [Cross-App Links & References](#cross-app-links--references)). `graph.ts` holds pure helpers (`buildGraph` builds an undirected, deduped, weighted node graph from resolved reference edges; `neighborhood` BFS; `isOrphan`); `use-note-graph.ts` is the reactive model — it resolves both endpoints of each `edges` row (`type IN ('ref','page_ref')`) to a node, colours notes by their first tag and other kinds by the app accent, surfaces linked items as nodes, and **collapses every unlinked item into one per-kind cluster** (`GraphCluster { kind, count, nodes }`) so an isolated node never litters the canvas — a cluster expands to its members when opened. `useForceSimulation` wraps `d3-force`; `NotesGraphCanvas` renders SVG with pan/zoom, **fit-to-all on load** (no minimum zoom, so a sparse graph still fills the viewport; re-fits when late clusters arrive), node drag-to-pin, hover-neighbourhood highlight, and a Lucide kind-icon inside each node (the icon carries the accent colour; the node body follows the theme); clicking a node opens its target — notes open the page, other kinds open `EntityPopup`. `NotesGraphView` adds the controls (search, hide-orphans, tag filter, neighbour depth, a **show-other-apps** toggle, and an in-graph "← Overview" exit since the graph hides the app chrome). Because it maps every app, the graph is reached app-wide — the ⌘K palette ("Graph" under Go to) and the app switcher's footer both open `/graph`, its own route rather than a mode of the notes workspace (`next.config.ts` redirects the old `/notes/graph`). `LocalGraphPanel` reuses the engine (mini variant, one uniform node size) in the details rail's Connections tab and behind each card's `LinkedFrom` popover. Node size scales with degree in the full graph only; the mini graph is uniform. Only resolved links exist as edges, so links to not-yet-created pages don't appear.

- `src/components/notes/editor/TaskLineNode.ts` / `QueryBlockNode.tsx`
  - `taskLine` is a single checkbox line — each checklist item is its OWN block (`blockType: "task"`), no `taskList` wrapper. `queryBlock` is an atom NodeView rendering the existing `QueryBlockView`.

- **Markdown / Logseq import** — `src/lib/notes/import/*` + `src/components/notes/page/ImportLogseqDialog.tsx`
  - Row rendering lives in `ImportMappingRows.tsx`: one set of cells placed by row and column, so a phone gets a stacked layout (title, then path, then detail; the action select full-width) and a wide screen gets fixed columns that line up down a long list — and each closed select renders its own label (base-ui's `Select.Value` shows the raw *value* otherwise, surfacing encodings like `create:text`). Actions read as sentences with an icon per kind — built-in, existing, create, ignore — and a row whose action needs no name shows what will happen instead of an empty input.
  - Reached from **Settings → Data**, and only there: Settings is reachable on every surface (the header gear on desktop, the switcher FAB on mobile), so an item of its own would be both a duplicate entry point and a second mount of the dialog. It sits in Settings rather than the notes header because that header already carries four labelled actions — an icon-only fifth read as an afterthought. Settings closes when it opens, so the dialog is mounted in `AppHeader` beside `SettingsDialog` (and only while open, since it queries every page, definition and tag) — mounting it inside Settings would unmount it mid-import. Four steps: **pick** a folder (`webkitdirectory`, so `webkitRelativePath` lets an image reference find its asset) or files → **scan** → **review** → **map** → run. Picking `pages/` instead of the vault root is an easy and quiet mistake — every note imports and every local image is simply absent — so the review step says so when the pick holds no `assets/` file and a banner failed to resolve.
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

- **Link preview cards** — `src/lib/notes/link-embed.ts` + `src/lib/notes/editor/link-embed-insert.ts` + `src/components/notes/editor/LinkEmbedNode.tsx`
  - `/embed` asks for a web address and turns it into a card: title, description, host and thumbnail. The `linkEmbed` node is an atom in the `blockContent` group, so it sits in a `block` wrapper like any other block-level content, and its attrs *are* the card — **a snapshot taken once, never re-fetched**, so a note opens the same offline as online and reads the same a year later. The thumbnail is stored as a block-owned attachment and resolves through `useImageSource`, exactly as an inline image does
  - Metadata comes from `/api/bookmark-metadata`, the same auth-gated, SSRF-guarded proxy bookmarks use, and the image through `fetchRemoteImage`. **Every lookup is allowed to fail**: no metadata, a host that won't serve its image, or no network each give a thinner card rather than none — the URL and its host are always enough to show something and to click through
  - A thumbnail goes through `fetchPreviewImage` (`src/lib/storage/remote-image.ts`), which every stored `og:image` shares with a bookmark's preview — see the attachment layer below for what it does and why
  - The write order is `image-insert.ts`'s, for the same reason: mint the block id, cache the bytes under it, insert the block, flush so the `blocks` row lands, *then* write the `attachments` row — one written ahead of its parent is refused by the server's foreign key and stranded on one device. A failed insert discards the bytes, which is the whole cleanup
  - A card degrades to its URL in plain text (so edge reconcile and markdown round-trip keep the link, not a title that points nowhere) and to `[title](url)` in markdown; its title and description join the text the search index reads, which is the only copy of the linked page held here
  - A card carries its own hover actions (open, copy, edit, remove). Editing offers the address and the title, and they behave differently on purpose (`mergeLinkEmbedEdit`): the title is a label, yours to set and kept; changing the address makes everything else stale, so description, host and thumbnail are re-read (`refetchLinkEmbed`) and only a title you typed yourself survives. A relabel touches no network. Saving leaves the block owning exactly the thumbnail it shows (`keepOnlyBlockAttachment`) — not merely the one id being replaced, so a card edited before this existed sheds its older versions too; a new address with no picture of its own clears the block instead. Left behind they would be listed in the page's Files rail, which matches block-owned files whose block is alive, and nothing else would reclaim them: the orphan sweep looks for Storage objects with *no* live row, and the rail deliberately won't delete a block-owned file, since that would strand the block pointing at it. A block that owns its files has to tidy its own history. The editor's link toolbar deliberately passes over one (`linkAt`): that toolbar edits a link *mark*, and a card is a node — there is no mark to change, and its rendered text spans a block, so the end position the toolbar infers from text length ran past the end of the document and `removeMark` threw
  - **Pasting a URL is unchanged** — it stays a link (`pasteUrlAsLink`). Embedding is deliberate, because a URL typed mid-sentence is the common case
- **Inline images** — `src/lib/notes/editor/image-insert.ts` / `image-adopt.ts` + `src/components/notes/editor/NoteImageView.tsx` + `src/hooks/use-attachment.ts`
  - The `image` node (`NotesImage`, in `NoteBlockEditorExtensions.ts`) carries an `attachmentId` attr pointing at a row in the attachment layer; `src` holds a plain URL for an image not yet stored. `NoteImageView` is the React NodeView that resolves whichever is set (`useAttachment` → `useAttachmentUrl`), shows a loading/missing/failed placeholder otherwise, and edits alt text. A blob URL must never be written into attrs — it's per-session and per-device, and attrs are persisted. The NodeView is attached in `extensions.ts` rather than on the node, so the node stays importable without dragging the db into it.
  - `insertImageFiles` is the single path behind paste (`handlePaste`, only when the clipboard carries no text — see `clipboardImageFiles`), drop (`handleDrop`, positioned with `posAtCoords`), and the `/image` slash command (`custom: "image-picker"`, handled in `SlashMenuLayer` like the date picker). It **mints the block id first**, caches the bytes under it, inserts the block carrying both ids, awaits `flushAllBlockDocumentPersisters()`, and only then writes the `attachments` row. That order is load-bearing twice over: because the `blocks` row lands immediately, removing the image produces a delete write and the persister's DELETE branch already drops the block's attachments — cleanup needs no code of its own; and because the row is written *after* the block's, the upload can't carry it to the server ahead of its parent. Nothing is recorded until the insert succeeds, so a failed write leaves no broken node and no row to undo. One image ⇒ one block (the node is block-level and `block-normalize` enforces one content node per block), which is what makes the entity-wide `deleteEntityAttachments(blockId)` correct.
  - `ImageAdopt` is a debounced pass that finds images still pointing at an `http(s)` URL (`findAdoptableImages`, pure over the doc JSON), downloads them through `fetchRemoteImage`, and records the attachment id (`adoptImage`, which takes the "point the node at it" step as a callback so its rollback is testable without an editor). It caches the bytes, then flushes the persisters and writes the `attachments` rows — an image it reaches may have been pasted seconds ago with its `blocks` row still on the debounce, and a row uploaded ahead of its block is dropped. One pass covers every URL route — the `![alt](url)` input rule, pasted markdown, and copying an image off a web page — instead of an async upgrade per route. It skips `data:`/`blob:` srcs and unstamped blocks, no-ops offline, and leaves the URL in place when a fetch fails.
  - **Both paths roll back a stored file that nothing ends up referencing** — a rejected insert slice, or a node that moved before the adopt pass could point at it. Nothing else would reclaim it: the persister's cascade needs a block row, and the orphan sweep only removes objects whose row is *gone*. In the adopt case a kept file is worse than a leak, since the image still carries its URL and the next pass would store another copy.

- **Page banner** — `src/lib/notes/banner.ts` + `src/components/notes/page/NotePageBanner.tsx`
  - A wide cover image above the page title. The bytes are an ordinary **page-owned attachment** (`attachFile(file, { pageId })`) and the page's `properties` JSON records which one it is: `banner` (the attachment id) and `bannerAlign` (the vertical crop as a percent, absent when centred). `attachments` has no role column, so this needs no schema change — and because the file is page-owned it syncs, appears in the details rail marked "Banner", cascades on a hard delete and survives a soft one, so a page restored from the Trash keeps its banner.
  - `banner.ts` holds the model: `readPageBanner` / `writePageBanner` (clearing both keys when removed), `attachBannerFile` — which validates with `isAllowed` itself, since `pickImageFiles` validates nothing — `attachBannerFromUrl` (through the same `fetchRemoteImage` proxy as bookmark previews), and `nextAlignFromDrag`, pure so the drag maths is tested without a pointer.
  - Two components, because the two states belong in different places: `NotePageBanner` renders above the title with hover controls (reposition / replace / remove), and `AddBannerChip` sits in the header's chip row — there is nothing to hover over when a page has no banner. `NotesEditorHeader` takes it as a `bannerSlot`, so the header stays unaware of banners.
  - **Replacing** a banner deletes the image it replaced (`bannerImageToDiscard` names the rule, since it decides a deletion) — by id, because a banner is stored against the *page* and clearing the page's attachments would take every file on it, and never when the same picture is chosen again, which the reuse-an-existing-image source makes possible. **Removing** a banner still only clears the property and keeps the file: "Remove banner" reads as taking it off the page, not as deleting a picture, and the file stays listed and labelled in the rail where it can be deleted deliberately. Deleting it from the rail clears the property in the same handler, and a banner whose row is gone renders nothing rather than a broken frame.
  - The gallery card shows it as a cover strip (`NoteCardCover` in `overview-views.tsx`), mounted only for a page that has one so a plain card runs no lookup — the same per-card cost `BookmarkCard` already pays through `useEntityImage`.

- `src/components/notes/NoteBlockEditorExtensions.ts` / `NoteBlockEditorMath.ts` / `NoteBlockEditorSlash.ts` / `NoteBlockEditorCode.ts` / `NoteBlockEditorColor.ts`
  - Shared Tiptap building blocks reused by the single-document schema: reference decorations (`[[page refs]]` + `{date}` tokens) / date auto-format / markdown links / arrow replacement; `LinkOpenControls` (a plugin whose `view` manages one floating toolbar anchored to a link on hover/tap — open, copy, edit URL + text, unlink — since links don't open on click; fixed-positioned so it never reflows text and leaves no inline icons); markdown-typing input rules that create blocks — divider (`---`), image (`![alt](url)`), checkbox (`[]`/`[x]`), and block color (`!blue`/`!none`) — alongside the ones each node ships (headings, quote, code, math); inline (`$...$`) and block (`$$...$$`) math with KaTeX NodeViews; the slash command catalog (+ filter/group helpers, including `/math`, `/todo`, `/date`); the code block toolbar; and per-block background colors.

- `src/lib/notes/editor/block-persister.ts`
  - Debounced per-page persister: decomposes the doc to rows, diffs against the last-known set (churn-minimal ranks, net-zero writes, failure retention), reconciles per-block edges, and merges remote row changes back into the open doc with `addToHistory:false`. `flushAllBlockDocumentPersisters()` flushes on `beforeunload`. An optional `deleteWhenEmpty` deletes the whole page when the doc is emptied (the journal uses it so a cleared day leaves nothing behind).
  - All block content shares one shape — a normalized note document. Query blocks store their config inside a `queryBlock` node's attrs (via `src/lib/notes/query-block-content.ts`), so nothing special-cases query content.

- `src/lib/notes/editor-document-helpers.ts`
  - `getResolvedPageReferenceAtPosition` — resolves the `[[title]]` under a cursor position (backs reference click/hover), plus related document helpers.

- `src/lib/notes/property-helpers.ts`
  - Property definition config parsing, property resolution, and option badge styling.

- `src/components/notes/BlockContextMenu.tsx`
  - `BlockContextMenuContent` — the positioning-free block-menu button row (type conversion, move, indent/outdent, color, delete) rendered by `BlockMenuLayer`.

- `src/components/notes/block-context-menu-options.ts`
  - Context menu option generation logic, providing block-type-aware action lists including block color.

- `src/components/notes/NotesPageBreadcrumb.tsx`
  - Breadcrumb navigation trail rendered in both desktop header and mobile bottom FAB. Shares a single nav stack managed by `src/hooks/use-page-nav-stack.ts` with sessionStorage persistence.

- `src/components/notes/QueryBlockView.tsx` / `QueryBlockFilters.tsx` / `QueryBlockCells.tsx`
  - Inline query block UI: filter builder, column selector, sorting, and cell renderers. Query blocks display filtered views of pages with property columns.
  - Config is encoded/decoded through `src/lib/notes/query-block-content.ts`; the result table sizes columns from shared width constants so rows span the full scrollable width.
  - Inline cell and tag edits are optimistic via `src/hooks/use-optimistic-value.ts`, and tag cells reuse the shared `TagSelector`.

- `src/components/notes/MobileRailDrawer.tsx`
  - Shared mobile drawer shell for the notes rails.

- `src/components/notes/page/NotesPagePeek.tsx`
  - Page peek preview shown on hover (desktop) or long-press (mobile) over page reference links.

Additional notes editor behavior:

- **Sticky headings** — heading blocks stick to the top of the scroll viewport for orientation in long documents.
- **Block colors** — blocks can be assigned a background color via the block (grip) menu. Colors persist per-block.
- **Markdown shortcuts** — every block type can be created by typing its markdown (`#`, `>`, ` ``` `, `---`, `[]`, `![]()`, `!color`, …); `[[` autocompletes page links and `{date}` renders a date token. The full list is in the editor's "Shortcuts" popup.
- **Date tokens** — typing `{May 2, 2025}` or the date slash commands (`/today`, `/tomorrow`, `/date`) inserts an inline date chip, styled as a link-underline in tracker teal (dates read as time, matching the reference-chip link treatment).
- **Hover grip** — a drag/menu handle appears in the left margin on hover; clicking it opens the block menu.
- **Emoji icons** — pages and property definitions use a Fluent Emoji Flat picker for visual identity.

Conventions:

- Keep `src/components/notes/page/NotesWorkspace.tsx` (mounted by `notes/layout.tsx`) as the route orchestrator and state wiring layer; the `[[...slug]]` page/loading files stay empty.
- Move reusable route-local UI and hooks into `src/components/notes/page/` before expanding the route file.
- Keep editor-owned helpers alongside the editor when they are specific to note block behavior.
- Attachments are owned by either a page or a block, never both.
- The whole page is one editor; there is no per-block mounting. Keep block chrome as plain DOM in the NodeView + one shared React overlay, not a React NodeView per block (that regressed perf at 100+ blocks).
- Page navigation triggers an entrance animation; the skeleton shows until the editor's blocks load.

### Custom Page Properties

The notes app supports Notion-style custom properties per page:

- **Schema**: `property_definitions` table holds workspace-wide definitions (name, type, config with optional icon and select options).
- **Per-page values**: Stored in `pages.properties.custom` as `{ [definitionId]: value }`.
- **Supported types**: text, number, date, select, checkbox, url.
- **UI**: `src/components/notes/page/NotePageProperties.tsx` renders a collapsible properties section below the page title with inline editors per type.
- **Management**: `src/components/notes/ManagePropertiesDialog.tsx` provides workspace-wide property definition CRUD with emoji picker, type selector, and select-option editing. Available on desktop via the header and on mobile via the 3-dots menu.
- **Data flow**: `src/lib/notes/properties.ts` handles definition CRUD and value parsing. `src/hooks/use-property-definitions.ts` provides reactive query access.

## Dashboard Structure

The home route (`src/app/page.tsx`) is the welcome dashboard and the app's `start_url`. It is its own scroll container (`absolute inset-0 overflow-y-auto`, positioned so Motion's `useScroll({ container })` can measure it) with `scroll-snap` between the hero and the reveal.

Responsibilities and behavior:

- **Hero collapse (Motion):** `useScroll` + `useTransform` map the container's raw `scrollY` (px) to a fade/scale on the hero and a fade-in of a compact greeting + search icon in the sticky top bar. Driven by raw `scrollY` (not a measured target) to avoid feedback from the hero's own transforms; bidirectional (reverses on scroll up).
- **Reveal:** each section is wrapped in `motion/Reveal` (`whileInView`, once) with the container as `root`; reduced-motion renders them static.
- **Contextual hero action:** `useHeroAction` gathers signals — pending/overdue/due-today tasks (and the most-relevant one), whether time was logged in the last 2h (`recentNaiveWindow`), whether mood was rated today, and whether today's journal page exists — and feeds the pure `chooseHeroAction` picker (`src/lib/dashboard/hero-action.ts`). At night it shows `MoodPicker`; otherwise a single `HeroAction` nudge (most-relevant task → task modal, plan → scroll to `#today-tasks`, track → `/tracker`, journal → scroll to `#journal`).
- **Search:** the hero bar and the collapsed top-bar icon open the global **command palette** (`useCommandPalette()`; also ⌘/Ctrl+K anywhere), which searches all five entities and runs navigation/create/capture commands. Entity hits open in `EntityPopup` (notes deep-link to `/notes/<id>`). See [Cross-App Links & References](#cross-app-links--references) for the shared entity search.
- **Journal:** `DashboardJournal` shows a Mon–Sun day strip over the selected day's inline `DailyJournalEntry` (one page per day; see [Journal](#journal)).
- **Apps:** `AppsFab` is a fixed bottom strip of single-click app links over a blurred scrim; ordered bookmarks/tasks/tracker/notes/quotes and scroll-centered on Tracker so the middle app is reachable on launch.
- **Capture:** a Capture button in the top bar (and ⌘/Ctrl+I) opens `QuickCapture` (see [Universal Capture](#universal-capture)).
- Greeting text comes from `useGreeting` (one seed shared by hero + collapsed bar). There is no route restoration — the app always opens on the dashboard.

## Tasks App Structure

Primary route:

- `src/app/tasks/page.tsx`

Responsibilities:

- Runs the main task list query and tag filter query from local SQLite
- Maintains local UI filter state for task state, priority, tag filters, and pagination
- Reads the list order from `?sort=` (`buildTaskOrderBy` in `src/lib/tasks/tasks.ts`: due date, priority, recently created, title A–Z; each ends in `id ASC` so `LIMIT` paging can't skip or repeat a row). An unknown value falls back to `due`, and changing it resets the paging window with the filters. There is no by-completion order: under the default `pending` filter every row has no `completed_at`, so it would collapse to `id ASC` and look shuffled
- Renders the filter row through `TaskFilterBar` (below): scrolling state/priority/tag pills with **Tags and Sort pinned over the right edge** — a hairline `border-l` divider and an opaque `bg-background` backing, so the pills clip at the boundary instead of running under the controls. The row's own `.pill-scroller` mask fades the pills as they reach the divider, and only when there is more to scroll to: scrollbars are hidden app-wide, so that fade is the only cue the row scrolls. `useScrollAffordance` observes the row's first and last child and sets `more-start` / `more-end`, which drive two registered properties the mask reads. An observer rather than `animation-timeline: scroll()` because a scroll timeline holds its last progress once the row stops overflowing — the band stayed painted on the wrong side until something scrolled it again, which read as a shadow on the left of a row sitting at its start. Both controls are square ringed buttons (`rounded-lg` + `ring-1`) at the same 32px height as the pills, where the pills are round and flat; from `sm` up they also show their label. The tag button is `TagSelector` with `allowCreate={false}` and `maxSelected={3}`, carrying the selected-tag count and tinting when filtering; the sort button shows the active order's own glyph (`SORT_ICONS` in `TaskSortMenu.tsx`), so the state is readable without opening the menu on a phone
- Keeps optimistic draft tasks in memory before they are persisted
- Renders the shared header plus a tasks-specific filter row
- Distinguishes an empty list caused by having no tasks from one caused by the active filters: the first offers the add action and the second offers Clear filters. The count behind that decision includes trashed rows — an account whose tasks are all in the trash is not "empty" — and Clear filters resets the state filter to *all* states, not back to `pending`, or it would land on another empty view whenever nothing is pending
- Uses `TaskCard` for task editing and subtask management
- Lays the cards out in the same CSS multi-column masonry the quote, bookmark, and event lists use (`columns-1 md:columns-2 xl:columns-3`), so cards pack under each other regardless of height. `content-visibility: auto` (with `contain-intrinsic-size: auto 240px`) applies from the seventh card, not the first: on content that is already on screen it delays the first paint instead of helping. Multi-column flows down each column before moving right, which means the due-date sort is read column by column rather than left to right; that is inherent to the layout and was left alone — Tab and screen readers already walk the same column-major order the eye does.
- Draft cards render first, ahead of the sorted rows, so a new task never appears below the fold
- Uses `ManageTagsDialog` for tag CRUD
- Uses `MobileBottomFabs` for the floating add action on mobile

Important child components:

- `src/components/tasks/TaskCard.tsx`
  - Owns inline task editing behavior
  - Handles title, priority, due date, tags, state changes, and subtasks
  - Persists a draft through `createTask()` in `src/lib/tasks/create-task.ts`, the same path capture, `/share`, and event materialisation use — the card keeps no INSERT of its own
  - A failed draft save leaves the draft and its text on screen, reports the error in the draft footer, and returns the button to "Save Task"
  - Uses `debouncedUpdate()` for merged updates
  - Uses optimistic local state for deletes and subtasks

- `src/components/tasks/TaskMetadataEditor.tsx`
  - Shared due-date and tag picker row
  - Used inside both task editing and the `/share` task creation flow

- `src/components/tasks/ManageTagsDialog.tsx`
  - Thin wrapper around the shared named-color CRUD dialog
  - Tags persistence still uses the tags helper in `src/lib/tasks/tags.ts`

- `src/components/tasks/TasksPageSkeleton.tsx`
  - Shared loading primitives for tasks route fallback and in-page loading state

- `src/components/tasks/TaskFilterBar.tsx`
  - The filter row in one place: the scrolling state/priority/tag pills (active first), the pinned tag filter (`TagSelector`, filter mode) and the sort menu. Pure presentation — every filter value and its setter is a prop, so the page owns the state

- `src/components/tasks/TaskSortMenu.tsx`
  - The list's order control: a pinned icon button showing the active order's glyph plus its label from `sm` up, opening a radio menu of `TASK_SORT_OPTIONS` with an icon per order. `SORT_ICONS` is a `Record<TaskSort, LucideIcon>`, so adding an order without an icon fails to compile

Tasks page loading model:

- Route navigation into `/tasks` uses `src/app/tasks/loading.tsx`
- In-page initial query loading uses `TasksFilterRowSkeleton` and `TasksContentSkeleton`
- The header remains real chrome instead of being skeletonized

## Tracker App Structure

Routing (path-based, shell in the layout):

- URLs are path segments: `/tracker/week`, `/tracker/activity`, `/tracker/mood`; `/tracker` redirects to `/tracker/week`. The `[view]` page and `loading.tsx` return `null`.
- The whole tracker UI lives in `src/components/tracker/TrackerWorkspace.tsx`, mounted by `src/app/tracker/layout.tsx`. Because it sits in the **layout**, it persists across view changes and **above the route loading boundary**, so switching views never unmounts the shell or flashes a route skeleton. `TrackerWorkspace` reads the view from `usePathname()` and navigates by pushing the sibling path (a `pendingView` render-time guard keeps the tab switch instant). **Each view is built on its first visit and kept mounted after**, shown and hidden rather than swapped: a year heatmap owns its own queries, so unmounting it threw them away and returning drew a full skeleton over data the app already had — on every switch. That is also why there is no crossfade between views; a native tab bar switches instantly, and the animated tab underline carries the cue. A view that stays mounted has to be told when it is off screen: both year grids portal their floating Insights button to `<body>`, where the panel's `hidden` cannot reach it, so they take an `active` prop that gates the portal and its dialog. A cold load is covered by `AppBootSkeleton` (view-shaped by pathname). This mirrors the notes layout-hoist pattern.

Responsibilities:

- Serves three views: `week`, `activity`, and `mood`
- Renders the toolbar's brush, the week's widgets and the journal strip; the grid's own data and writes come from `useTimeGrid`
- Renders the shared header and a tracker-specific tab strip
- Uses `ManageActivitiesDialog` for activity CRUD

**`src/hooks/use-time-grid.ts`** owns the grid itself — activity types, the day window's `time_logs` and `daily_ratings`, the optimistic overlay for both, and the two writers — for *any* set of days, so the week view and the Day surface paint the same cells through one implementation. It exposes `setCell` as an intent ("this hour becomes that activity, or nothing"); the brush stays with each surface. Optimistic entries are dropped by render-time reconciliation guarded on the source data's identity, so there's no extra render pass.

**The day is keyed two ways, and `src/lib/tracker/day-keys.ts` holds both.** `time_logs.start_timestamp` is UTC-naive — local wall-clock parts stamped into a UTC instant — so its day is the *UTC* date of that instant (`utcDateKey`, `utcDayBounds`), while `daily_ratings.rating_date`, the journal key and every other app's timestamp are the *local* day (`localDateKey`, `localDayBounds`). They coincide for tracker rows only because the write pre-shifts. Nothing should derive a day key outside that module: the UTC-naive storage is a known debt whose eventual migration wants one seam, not a scatter of `getUTCHours()` calls.

**`src/lib/tracker/day-summary.ts`** rolls one day's cells up by activity, busiest first — shared by both year grids' popovers and the Day surface.

### The Day surface

`src/app/day/[date]/page.tsx` — `/day/<yyyy-MM-dd>`, a cross-app destination like `/trash`, carrying its own `AppConfig` (`src/lib/shared/destinations.ts`, shared with its skeleton) rather than borrowing Tracker's. It answers "what happened on this day" across every app, led by the journal — the one thing here you come to write rather than read: mood and hours (`useTimeGrid` + `summarizeDay`), that day's grid column to paint (the same `TimeGrid` and `ActivityToolbar` as the week), tasks due and completed, events logged, what was saved (notes, bookmarks and quotes kept that day), the day's journal entry inline (`DailyJournalEntry`, which materializes its page on the first keystroke — the page passes `hasEntry` from `useJournalEntryDays`, without which a day that has been written on still opens on the empty prompt; that hook tests for *blocks*, not for the page, because linking a day creates its page and a day you have only mentioned should still read as unwritten), and what links to the day (`useBacklinks` on its journal page id, the anchor a `[[day]]` reference resolves against). `src/components/skeletons/DayLoadingSkeleton.tsx` is its boot and route fallback — the page's own shape, not Tracker's seven-row week.

Everything it lists is a row of `src/components/links/EntityRow.tsx` — the kind's icon from `REF_KIND_ICON` in the kind's accent, opening through `dispatchOpenEntity` exactly as an inline `[[ ]]` chip does, so a task opens its popup and a note navigates. Kinds that only navigate pass `href` as well, which keeps the row a real link. Use it on any surface that lists several kinds together rather than choosing icons there: a new kind then reaches every such list at once.

`src/hooks/use-day.ts` holds its reads. Every store it touches timestamps a **real instant**, so they all window on `localDayBounds`; the tracker rows are the exception and go through `useTimeGrid`. **Sections stay separate deliberately** — interleaving UTC-naive blocks with real instants into one chronological feed would order them wrongly by the viewer's UTC offset. That feed is the one thing that needs the UTC-naive migration to land first.

**A day is a linkable entity.** `[[Sep 15, 2026|day:<id>]]` is a reference like any other, so a day carries backlinks and appears in the graph — which is how Tracker, keyed by date rather than by id, joins it at all. The anchor is the journal page that date already owns (a real `pages` row with a deterministic id), so nothing new is stored: `RefKind` gains `day`, `classifyEntityRow` reads a `journal` page as one (it used to fall through and read as a note), and the `[[` picker *recognises* a day rather than searching for one — a query that parses as a date offers it, whether or not anything is written there. Inserting the reference creates that page, since an edge endpoint has to be a real row, and `DailyJournalEntry` stops pruning an empty day that something links to. Opening one routes to `/day/<key>`, read back from the page's `key` (`systemPageKey`) because `systemPageId` is one-way. A `{MMM d, yyyy}` chip links its day too: `reconcileEntityRefs` reads the chips out of the same extracted text as the `[[ ]]` tokens (`parseDateTokensInText`, strict about the canonical form because `new Date` reads `{summary}` as March) and writes a `ref` edge to the journal page's deterministic id — the page needn't exist, since a backlink resolves the *source* and reconcile runs inside transactions where creating one isn't safe. So a date in a note is two-way: the chip opens the day, and the day lists the note. `REF_KIND_ICON` replaces the ``getApp(`${kind}s`)`` lookup wherever a day can appear: a day has no app, and that lookup silently falls back to the first one.

**Days stay out of the search index** (`NOTE_PAGE_FILTER` excludes system pages): a year of mostly-empty journal pages would swamp results. Worth revisiting by indexing only days that have content.

**⌘K recognises a date** — "sep 15", "2026-09-15", "yesterday", "today" — and offers it under *Go to* beside Graph and Trash. That recognition is `parseDayQuery` (`date-tokens.ts`), shared with the `[[` picker so both agree on what a date is: it fills in the current year (`new Date("sep 15")` lands in 2001) and demands a month name or digits around a separator first, because `new Date` otherwise reads "meeting notes 2026" as January. The Day surface's own header is a calendar picker, with a Today reset beside the arrows, and the dashboard's date opens today. A day wears a deeper green than Tracker's teal (`REF_KIND_SHADE` carries the darker shade) — near enough to read as time, far enough not to be mistaken for the tracker.

**The dates already on screen lead here.** A `{date}` chip in a note opens its day (`DateTokenNode` renders through a React NodeView for that, parsing its label back to a date since the attr holds only what it displays); a day in either year heatmap opens it rather than jumping to that day's week; the journal strip's day headings and an occurrence's date are links. Task due chips are deliberately left alone — their click opens the calendar editor, and repointing it would cost the ability to change a due date. The Day header's previous/next arrows use directional React view transitions for the day content only; Today, the date picker, and other routes have no view-transition animation. `next.config.ts` enables Next's view-transition integration, and `src/app/globals.css` disables the default root crossfade and the slides for reduced motion.

Both surfaces that tick a task go through `setTaskState` (`lib/tasks/tasks.ts`), which writes the state and `completed_at` together — the dashboard used to write only the state, so a task finished there never showed on its day. `journalPageTitle` / `dayLabelFromPageTitle` (`system-pages.ts`) are likewise the only place the `Journal · ` prefix is built and taken off, since three readers strip it.

Two stores gained a field for it: `tasks.completed_at` (any edit moves `updated_at`, so it can't answer *when it was finished*) and a quote's `addedAt`, which bookmarks already had. Rows kept before either field existed carry none, so `useDayCaptures` windows on `COALESCE(NULLIF(json_extract(content,'$.addedAt'),''), updated_at)` — a block's `updated_at` is set on insert, so for anything never edited since it *is* the capture time, and the fallback stops applying the moment a row carries a real `addedAt`.

Important child components:

- `src/components/tracker/ActivityToolbar.tsx`
  - Activity selection row for painting the week grid

- `src/components/tracker/TimeGrid.tsx`
  - Main 7-day x 24-hour time grid
  - Clicking a cell writes or clears a time log entry; the Day column's name opens `/day/<key>`, so a row in the week is a way into that whole day
  - Rules run vertically only — hour columns are separated, days are not, so a day reads as one unbroken strip. The sticky Mood and Day columns force `border-separate`, under which borders on a `<tr>` are ignored, so every rule is a border on a cell and only one side of a shared edge draws it (`hourBorder`). Sticky columns sit at `z-20`/`z-30`, above the `z-10` a cell takes on hover, so a hovered cell's ring never paints over the Day column as the grid scrolls under it. `WeekViewSkeleton` mirrors the same rules so the grid doesn't shift when it swaps in
  - The grid is flat by design; its one shadow is `STICKY_EDGE_SHADOW`, cast by the Day column once `scrollLeft > 0` to show the hours passing underneath it

- `src/components/tracker/WeekNavigator.tsx`
  - Desktop header navigator plus mobile FAB navigator

- `src/components/tracker/WeekViewSkeleton.tsx`
  - Shared skeleton for the week view body

- `src/components/tracker/YearActivityGrid.tsx`
  - Year heatmap for tracked activity (a 24h × 365-day canvas, capped ~540px wide). Beside it, an interactive **insights** panel (`ActivityYearInsights`): a total-hours headline with a monthly sparkline, a ranked **activities explorer** (hours · share · bar per activity), and a **sleep-per-night** strip. Clicking any activity or the sleep strip swaps the panel for a drill-down — monthly trend, weekday pattern, cadence stats, and peak/recency — with a back control. On desktop (`lg`) it's a side column centered with the grid; below that a centered floating button opens the same in a dialog. Widgets read from the pure rollups in `src/lib/tracker/year-insights.ts`; loading shape `ActivityYearInsightsSkeleton` is shared by the in-app and cold-boot skeletons.

- `src/components/tracker/YearRatingGrid.tsx`
  - Year calendar heatmap for daily mood ratings. An **"Insights" button** in the header row opens a dialog with the interactive `MoodYearInsights`: an average-mood headline + monthly sparkline (colored by each month's mood), a ranked **mood explorer** (days · share per level), and a **weekly rhythm** strip. Clicking a mood or the rhythm swaps the panel for a drill-down — monthly + weekday charts, cadence, peak/recency (mood) or best/worst day + weekend-vs-weekday (rhythm) — with a back control. Same master→detail pattern as the activity panel; reads from `year-insights.ts`.

- `src/components/tracker/ManageActivitiesDialog.tsx`
  - Thin wrapper around the shared named-color CRUD dialog
  - Each activity carries a `category` (`productive | neutral | rest | sleep`), editable per row, plus inline rename

- `src/components/tracker/widgets/*`
  - Weekly analytics and summaries. Below the full-width grid the Week view is a two-column region on desktop (`lg`): widgets on the left, the journal as a sticky column on the right; it stacks to one column on smaller screens.
  - Widget semantics (productive/passive split, sleep stats) are driven by each activity's `category`, threaded from the page as a name→category map — never inferred from the activity name

- `src/components/journal/WeekJournalDiary.tsx`
  - The Week view's journal, in the right-hand column beside the widgets: the week's days-so-far threaded on a timeline, each a `DailyJournalEntry` (future days and entirely-future weeks are hidden). See [Journal](#journal).

Tracker loading model:

- `src/app/tracker/loading.tsx` returns `null` (the workspace lives above the boundary and shows its own view-scoped skeletons); cold loads use `AppBootSkeleton`.
- Within the workspace, `loadingActivities || loadingLogs` shows `WeekViewSkeleton` for the week view body.
- The shared header remains real chrome during loading.

The surface also carries **Highlights** — the day's waypoints, with the flag beside the day navigation that marks one (see [Highlights](#highlights)).

## Journal

One journal per day, shared by the dashboard and the tracker Week view.

- **Storage:** each day is one notes system page (`kind:"journal"`, key = the `yyyy-MM-dd` day (`journalDayKey`), id via `systemPageId`), edited with `SingleBlockEditor`. Journal pages are hidden from `/notes` and the graph (the `kind IS NULL` filter).
- **Lazy, self-cleaning:** `ensurePage` materializes the page on the first keystroke and `deleteWhenEmpty` deletes it again if the day is cleared, so browsing or emptying days persists nothing.
- **Two editor profiles:** `NOTE_EDITOR_EXTENSIONS` (`src/lib/notes/editor/extensions.ts`) and `JOURNAL_EDITOR_EXTENSIONS` (`extensions-journal.ts`) share one list (`extensions-shared.ts`) and differ in the code block: the notes editor highlights syntax with `lowlight`, a journal renders it plain. That keeps the highlighter (~86KB gzip) out of the tracker route, where a week can mount seven entries at once — and it is why the list is a prop of `SingleBlockEditor` rather than an import. Both constants are built once, not per editor.
- **The journal profile keeps the whole schema**, refs and `{date}` chips included: a journal block can hold a pasted table, an image or `$math$`, and a node type missing from the schema would make that stored content unparseable.
- **Deferred until near the viewport:** the tracker's diary waits for an `IntersectionObserver` (`rootMargin: 900px`) before rendering rows, so a phone does not build editors below the grid and four widgets. Until then it shows placeholders sized to the real rows.
- **One query for inbound links:** `useLinkedTargets(pageIds)` answers "is this day linked?" for a whole week in one query; the entry takes `isLinked` as a prop instead of counting `edges` per day.
- **`DailyJournalEntry`** — one day's inline editor. The caller passes `hasEntry` from a single batched `useJournalEntryDays` query for the whole week, so a day with content mounts straight to the editor (over a compact loader) and an empty day shows a quiet prompt until opened — no per-entry query and no placeholder→skeleton→content flip. The entrance animation is off here because day-switching remounts the editor constantly.
- **Surfaces:** `DashboardJournal` (a Mon–Sun day strip over the selected day) and `WeekJournalDiary` (the tracker's week-of-days diary). Both live in `src/components/journal/`; `src/hooks/use-journal.ts` holds `journalDayKey` and `useJournalEntryDays`.

## Highlights

One-off waypoints in a year — the handful of days worth remembering, kept out of the daily log. Named "highlight" rather than "event" precisely because it is not the Events app (that tracks recurring things with an occurrence history) and not a second journal: a highlight is a single dated line.

- **Storage:** one notes system page (key `"year"`, via `systemPageId`), one block per highlight, `content = { at, title, note, emoji }`. Page, block and tag rows are all stored under `HIGHLIGHT_STORED_KIND` (`"highlight"`), one constant the page writer, block writer and tag writer read. `at` is a local calendar day (`yyyy-MM-dd`) — the same key `localDateKey`/`journalDayKey` use, so a highlight lands on the day the Day surface shows and "18 Apr" stays 18 Apr wherever it is read. `emoji` is a Fluent Emoji sprite name or a raw emoji (`SpriteIcon` renders both). **Tags are the highlight's only classification, and its only colour:** membership lives in `entity_tags` with `entity_kind = "highlight"` (the same table tasks, bookmarks, events and notes use), written through `setEntityTags` and dropped with `deleteEntityTags`. **Two at most** (`MAX_HIGHLIGHT_TAGS`): the picker stops there and the write path clamps and dedupes, so the limit holds for the stored data rather than only in the dialog. No schema change, and no table: the collection is deliberately small (tens a year), so a cached load of the whole registry is a few hundred rows even after a decade. If it ever grows past roughly a thousand highlights, the escalation is a `highlights` table indexed on `(user_id, at)` — the read path would not change.
- **Read path:** `useHighlights` runs one cached query for the registry (`useSystemPageBlocks`) plus one batched `useEntityTags` over the same ids, so every highlight carries its `tagIds`; `useHighlightsByYear` / `useHighlightDays(year)` / `useDayHighlights(dateKey)` derive from it in JS. Grouping and the day lookup (`byDay`, a `Map` the year grids `get` per cell) are in-memory over that small list — there is no `json_extract` predicate and no per-view query.
- **Marking:** a single flag sits at the head of the Day surface's date navigation, beside the previous/next arrows (rose-tinted with a count badge once the day has highlights) and opens `HighlightDialog` — one compact panel in the Events popover's language: a big borderless title, hairline rows for Day / Icon / **Tags** (`TagSelector`, with the chosen tags as coloured pills under it), a note row, one accent on the primary button. There is no colour control: a highlight has no colour of its own. `DailyJournalEntry` carries no mark action of its own; the day owns the flag. The day's **Highlights** section only renders when the day has one. The same dialog edits a highlight — including from a pin in the tracker's year views — and deleting is an undo toast, not a confirm. Each row in the day's section opens that editor directly: the section lists the day it is already on, so the row is the edit affordance and only the remove button stands beside it.
- **In the week and the journals:** a day that is a highlight wears the same squircle — beside the day's name in the week activity grid's Day column (`TimeGrid`, centred on the name's line), under the date in the tracker's week journal (`WeekJournalDiary`), and next to the entry dot in the dashboard's date strip (`DashboardJournal`). All three read the week's events through `useHighlightsForDays(dayKeys)`, so one query serves the whole strip.
- **Header:** `/year` carries the same **Manage Tags** entry as the other apps — the `ManageTagsDialog` trigger in the desktop header actions, and a "Manage Tags" item in the mobile overflow menu opening a trigger-less instance — because a highlight's language is its tags.
- **Reading:** `/year` is a timeline — newest year first, one card per event on a rail (dot aligned to the card's title line, date in a fixed right-hand column), and a card opens *that event's editor* (this page is where the year is read and corrected; the day is one click from the day surface). The year rail (desktop) and the year `Select` (mobile) jump between years, `?year=` deep-links one, and **Mark today** opens the dialog in place rather than navigating away. Both day popovers list the day's events.
- **Year views:** a date shows nothing until asked — no dot, no inline label. The flag that reveals the pins carries only its count (`YearPinsToggle`; the count is the year's events, so a day with two of them reads as two): in the mood view it sits beside **Insights** in the header, in the activity view inside the insights panel's "This year" header, because that panel *is* the activity view's insights. Mobile gets both in one floating group (`YearViewControls`). Toggling the flag lays a map-style callout over each marked day: a bubble with a leader drawn from the date it belongs to (`YearHighlightPins`). Placement runs in two passes, both before the browser paints — the bubbles render, their **measured** width and height go to `placePins`, and the returned positions commit. An estimate would either nudge a bubble that fitted (a one-line label is 30px tall) or let two overlap. `placePins` (`src/lib/highlights/pin-layout.ts`) keeps each pin on the axis it was told not to move on, pulls every result inside the container, and prefers an overlap over a pin that wanders to a different date. The mood grid lays each **month card out in lanes, in date order**: a month with four or more highlights splits into two columns (each pin given its lane's width, the lanes spanning the card's full width including its padding), and pins alternate columns, stacking downward inside each — so reading left to right, top to bottom follows the calendar, and no pin climbs out of its own month. Months with fewer keep one column, where the bubble keeps its natural width and its label stays whole. No pin starts above its card's header — the month keeps its own name — and a stack taller than its card's days reserves the difference as a spacer at the card's foot (`onLayout` reports the overhang per group), so the last pin can't land on the next month's header either. The spacer is measured against the day block, which adding it doesn't move, so growing a card can't feed back into the measurement — and it is rendered only while the pins are shown, so hiding them returns every card to its normal height. The activity grid nudges along the day's row, right and left alternately. In the mood grid a leader runs from the anchor to the nearest edge of the bubble, so it is right whichever way the bubble moved and can never point at a neighbouring date — it starts at the one it belongs to (a bubble that covers its anchor exactly draws no line). The activity grid has no leader: that bubble already sits beside its row, so its point is a small diamond on its own left edge. The bubble's width comes from its label (`w-max`, clamped at 13rem and two lines), never from the room left beside its anchor. Pointing at a pin thickens its leader and its diamond — written straight onto the SVG nodes, so the other pins don't re-render. Clicking a pin opens that highlight's editor. In the activity grid the anchor is the day's row's centreline at the grid's left edge (rows *are* days on that canvas, so it is row arithmetic), and the bubble sits ten pixels to its right, level with it, wearing its point on its left edge. Rows outside the visible window keep their own position instead of being pulled into it. In the rating grid the anchor is **measured** from the day's cell, and re-measured by a `ResizeObserver`; not deferred to `requestAnimationFrame`, because a background tab never runs one, so the pins would not exist until the tab was looked at.
- **Shared with the other feature collections:** `nextSortRank` (append rank) and `ensureSystemPage` come from `src/lib/notes/notes.ts` — the four block collections (bookmarks, quotes, events, highlights) each used to carry their own copy of the rank query. A day's highlights are summarised for a pin by `summarizeDayHighlights` (titles joined, first highlight's icon and colours), so both year grids build the same bubble; `PIN_BOX` in `pin-layout.ts` is the footprint they both place with. Day keys become Dates through `localDayFromKey` (`src/lib/tracker/day-keys.ts`), never `new Date("yyyy-MM-dd")`, which would parse as UTC.
- **Files:** `src/lib/highlights/highlights.ts` (parse/group/summary helpers + block CRUD), `src/hooks/use-highlights.ts`, `src/components/day/HighlightDialog.tsx`, `src/app/year/page.tsx`. `DaySurface`, `YearRatingGrid`, `YearActivityGrid`, `DayPopover`, `TimeGrid`, `WeekJournalDiary` and `DashboardJournal` consume them; `yearApp` in `destinations.ts` gives the route its header identity, and `AppSwitcher` and `CommandPaletteProvider` each link to it.

## Shared Named-Color CRUD Pattern

The tag, activity, and mood management dialogs share one reusable primitive:

- `src/components/ManageNamedColorItemsDialog.tsx`

This component owns:

- dialog open behavior
- create input and color picker UI
- optimistic create overlays
- optimistic color updates
- optional inline rename (opt-in via `onRename` — used by moods and activities; tags omit it)
- optional per-row category dropdown (opt-in via `categoryOptions`/`onUpdateCategory` — used by activities)
- delete confirmation dialog before removing items
- reconciliation between optimistic and persisted rows

It is wrapped by:

- `src/components/tasks/ManageTagsDialog.tsx`
- `src/components/tracker/ManageActivitiesDialog.tsx`
- `src/components/tracker/ManageMoodsDialog.tsx`

The shared tag selection UI lives separately in:

- `src/components/tags/TagSelector.tsx`
- `src/components/tags/TagPillStrip.tsx`

Tasks and notes both resolve against the same `public.tags` rows, so changes to tag names or colors should be reflected consistently across both apps.

If one of these dialogs breaks, start with the shared component first.

## Universal Capture

Two entry points, one triage component:

- **PWA share target** — `src/app/share/page.tsx`. The manifest (`public/manifest.json`) declares a GET `share_target` at `/share`; on an installed Android PWA a shared link/text lands here. (iOS Safari doesn't support Web Share Target — deferred.)
- **In-app quick capture** — `src/components/capture/QuickCapture.tsx`, opened from the dashboard Capture button or ⌘/Ctrl+I; seeds the triage from the clipboard.

Both render `src/components/capture/CaptureTriage.tsx`, which:

- classifies the payload with `classifyShare` (`src/lib/shared/capture.ts`) → a smart default target (URL → Bookmark with platform detected, short text → Quote, prose → Note)
- holds one shared field model (title / text / url / author / due date / tags), so fetched metadata and edits persist when the user switches the target chip; a URL auto-fetches its title/description via `/api/bookmark-metadata` into the active fields
- maps those fields to the chosen target with `buildCaptureInput` (`src/lib/shared/capture-actions.ts`) — the one url is a bookmark's address, a task's link, and a quote's source link. It's a pure function so the mapping is covered by tests: a field the user filled going missing for one target is invisible otherwise
- saves through `saveCapture` (same module) → `createBookmark` / `createQuote` / `createTask` / `createNoteFromText`, then shows an inline "Saved to X" state (no toast system)

All writes are local (offline-safe). The proxy (`src/proxy.ts`) preserves `/share?...` across a login round-trip via `sanitizeNextPath`.

## Cross-App Links & References

Any entity can reference any other (task→bookmark, quote→note, event→note, note→anything, …) via inline `[[ ]]` chips. Everything is stored in the generic `edges` table (the same table that backs notes' `[[wikilinks]]`), so there are no new tables.

- **Token grammar** — `src/lib/links/tokens.ts`. `[[label|kind:id]]` is an id-bound link to any entity (what new inserts produce); a bare `[[label]]` resolves by page title. `stripRefs(text)` returns the label-only text for any surface that shows the raw string without an editor (command palette, dashboard, lists, graph labels). `parseRefSegments` splits a string into text runs + id-bound chips for the editor.
- **Edges** — `source_block_id → target_id`, both an entity id that may be a block id, a task id, or a page id (all uuids, globally unique). `type` is `page_ref` (note wikilink) or `ref` (id-bound); reference-consuming queries match `type IN ('ref','page_ref')`. `source_block_id` has no foreign key (a source may be a task, not only a block), so edge cleanup on entity delete is handled in app code (`deleteEntityEdges`, the block persister, `deleteNotePage`). Indexes on `edges(source_block_id)`, `edges(target_id)`, and `blocks(page_id, type)` keep linking and backlinks flat.
- **Reconcile (single writer)** — `reconcileEntityRefs(sourceId, texts)` in `src/lib/links/links.ts` extracts tokens from the text a source owns and diff-writes its edge rows to match (deterministic uuidv5 ids; **serialized per source id** to avoid concurrent-insert races). Every source has exactly one reconcile call site, so nothing clobbers. **Tasks roll up to the root task**: a subtask's references attach to the parent task's id, as the deduped union of the root title + all subtask titles — a task + its subtasks is one graph node.
- **Authoring** — `src/components/links/`. `EntityRefNode` is a shared inline atomic Tiptap node rendered as a chip (Lucide kind-icon + accent link-underlined label; click dispatches an open event). `RefField` wraps a plain card field as a one-line rich editor hosting those chips — string in / string out, so the card keeps its own (debounced) column persistence; supports `singleLine`, `clearOnCommit`, `maxLength`, `readOnly`. Used by the notes editor and the four block-app cards (task title + subtasks + the add-subtask composer, bookmark note, quote text, event title). The `[[` picker is `RefMenuLayer` backed by `useEntitySearch`.
- **Backlinks** — `src/hooks/use-links.ts` + `src/lib/links/resolve.ts`. `useBacklinks(id)` resolves every inbound edge to `{kind,id,label}` (deduped; note sources collapse block→page). `LinkedFrom` (the four cards) is a compact "N linked" popover with the local Connections graph + the linking-items list; `Backlinks` (notes rail) shows cross-app inbound chips inline while the rail's rich list keeps note→note. A reference chip anywhere dispatches an open event that `CommandPaletteProvider` handles (notes navigate; the four open in `EntityPopup`). Because that popup renders the real cards, `ToastProvider` wraps `CommandPaletteProvider` in `layout.tsx` — a card's delete needs the undo toast, and a provider only reaches its own subtree.
- **Graph** — the notes graph is a universal one-node-per-item graph over these edges; see the notes graph module above.
- **Tags** — a second synced association table, `entity_tags(entity_id, entity_kind, tag_id)`, is the single source of truth for tag membership across all four tagged apps (the `tags` table holds only definitions). `src/lib/tags/entity-tags.ts` mirrors the edges writer: `setEntityTags(entityId, kind, tagIds)` diff-writes membership (deterministic uuidv5 ids, serialized per entity) and bumps the owning row's `updated_at` so a tag change rides the search reconciler's watermark; `deleteEntityTags`/`deleteTagLinks` clean up on entity/tag delete. `useAllTags()` (`src/hooks/use-tags.ts`) is the one read of the definitions — every surface that resolves a tag id to a name and colour takes it from there, over a cached query, rather than writing the `SELECT` out again; `useEntityTags(ids)` (batched) reads membership for display; `useEntitiesByTag(tagId)` backs the ⌘K `tag:` view. Filters are indexed joins (`… id IN (SELECT entity_id FROM entity_tags WHERE tag_id = ?)`); FTS aux carries resolved tag **names**. Tags live only here — no task, bookmark, event, or note row carries a tag field of its own.

## Search

Full-text search over every app is backed by **SQLite FTS5**, run in the same browser-local database. The whole layer lives in `src/lib/search/` with the React binding in `src/hooks/use-search-index.ts`.

**The index is a local-only, disposable cache.** It is never synced (not part of `AppSchema`), and `resetLocalDatabase` or a browser eviction wipes it. Every path tolerates it being empty or missing and rebuilds — so eviction, a schema bump, and a reset are all non-events. Three local tables:

- `search_index` (fts5) — one row per navigable entity: `kind, entity_id` (UNINDEXED) + `title, body, aux`. Covers note pages, top-level tasks, and bookmark/quote/event blocks. bm25 weights title ≫ body > aux.
- `occurrence_index` (fts5) — one row per logged occurrence: `occ_id, thing_id, thing_kind, at` (UNINDEXED) + `action, place, note`. Feeds the events Timeline only — occurrences stay out of ⌘K.
- `search_meta` — `schema_version`, `watermark`, `backfill_done`, `backfill_cursor`.

**One reconciler is the sole maintainer.** `search-index.ts` registers a single `db.onChangeWithCallback({tables:['pages','blocks','tasks']})` watcher; there are no per-write or per-delete hooks. It fires for both local edits and synced remote writes, so a watermark-based pass (upsert rows whose `updated_at` moved past the stored watermark, then prune orphans by anti-join against the live source rows) covers inserts, updates, and deletes from any source. Note bodies can't be extracted in SQL (nested ProseMirror JSON), so `derive-text.ts` derives them in JS via `extractNoteText`; every note edit bumps the owning page's `updated_at` (`touchNotePage` / the persister's `onPersisted`), so a page-level watermark catches block adds/edits/deletes. Writes are serialized through one promise chain.

**Lifecycle** (`src/lib/powersync/db.ts`): `initLocal` calls `ensureSearchIndex()` (probe FTS5, create tables, read build state; on a `schema_version` mismatch it clears and forces a rebuild) then `primeSearchIndexLocal()` — which starts the reconciler and **builds immediately on local open** (a returning user's data is already local from prior syncs, so a wiped or version-bumped index rebuilds on the next launch with no manual reset). A first-ever user starts empty; the reconciler indexes rows as the first sync streams them in, and `buildSearchIndexAfterSync()` is the backstop. The backfill is batched, resumable (a persisted cursor), and reports progress through a small external store — surfaced as `SearchIndexProgressBar` on the header and a line in the sync popover.

**Query API** (`query.ts` + the pure `match-query.ts`): `searchEntities(query, {kinds?, limit?, perKind?, excludeId?})` parses the input into a `kind:` filter, `"exact phrases"`, and free terms (`parseSearchQuery`), builds an FTS MATCH (`buildMatch` — phrases locked to adjacency, terms prefix-matched), ranks by bm25, and returns hits with `highlight()`/`snippet()` markers. A 1-char query falls back to `LIKE`; when exact/prefix finds nothing, a bounded edit-distance pass (`fuzzyMatchTitle`) recovers typos. Highlight markers are private-use sentinels that surfaces split with `toHighlightSegments` (or strip with `stripHighlight`). Everything in `match-query.ts` is pure and unit-tested (`tests/search/`). `occurrences.ts` mirrors this for the timeline (`searchOccurrences`), matching text via FTS and subject-name matches via ids the caller resolves.

**Surfaces & fallback:** ⌘K (`CommandPaletteProvider`) and the `[[` picker (`useEntitySearch`) both call `searchEntities`; the events Timeline calls `searchOccurrences`. Each keeps its prior in-JS substring match as a live fallback and switches to FTS once `isSearchIndexReady()` (exposed to React as `useSearchIndexReady()`) — so search always works, including before the first build and if FTS5 were unavailable.

## Quotes App Structure

Route: `src/app/quotes/page.tsx`. Quotes are `type:"quote"` blocks on one hidden system page (`kind:"quote"`, key `"library"`) — no schema change; `content` is `{ text, author, link, favorite }`. `src/lib/quotes/quotes.ts` is the CRUD layer (`updateQuote` takes a partial patch), `src/hooks/use-quotes.ts` the live query, `QuoteCard` the editable card (masonry list), and `DashboardQuote` the favorites-weighted daily "quote of the day" (dashboard tile + `variant="hero"` atop `/quotes`). The optional source `link` renders as a `TaskLink` chip at the end of the attribution line (reused from Tasks), links out from the daily quote's `Attribution`, is searchable via the quote's aux (url + host), and is prefilled from a captured URL.

## Bookmarks App Structure

Route: `src/app/bookmarks/page.tsx`. Bookmarks are `type:"bookmark"` blocks on one hidden system page (`kind:"bookmark"`, key `"library"`). `src/lib/bookmarks/bookmarks.ts` is the CRUD layer (content JSON holds `url/title/note/favorite/unread/addedAt`; tag membership lives in the shared `entity_tags` table), `src/hooks/use-bookmarks.ts` the live query, `BookmarkCard` the editable card (favicon, title, note, tags, read/unread, star, per-card refresh), and `DashboardBookmarks` the unread-weighted daily "revisit". Titles are fetched server-side via `/api/bookmark-metadata` (auth-gated + SSRF-guarded); a single omni-field on the page does both search and paste-to-add. Filtering by tag is one `TagFilterButton` inside that field's own chrome — a filter is part of searching rather than a control beside it, and it steps aside while a pasted link turns the field into an add action — listing the tags bookmarks actually use, painted in the first selected tag's colour and reading `<first> +N`; it filters the browse query in SQL and the FTS results in JS, AND across tags.

## Events App Structure

Routes: `src/app/events/page.tsx` (the grid) + `src/app/events/[id]/page.tsx` (single-subject detail). The detail page's left column is a `@container` (Tailwind v4, no plugin): crossing `lg` turns it from the full `max-w-2xl` into a ~500px grid cell, so it gets *narrower* as the viewport grows and a viewport breakpoint reads backwards. Anything inside that has to choose a layout — the schedule strip, which sits its description beside two buttons only when there is room — measures that column with `@xl:` instead. The Events app is an **occurrence log** — a dated history of things that happen — that also schedules tasks. An occurrence can attach to *any* entity, not just an event.

Two block types on one hidden system page (`kind:"event"`, key `"log"`, title "Events") — no schema change:

- **Event** (`type:"event"`) — a tracked "thing". Content JSON: `title/link/priority` (tags live in `entity_tags`), an optional `schedule` (`null` = log-only, no task materialization), a `daysBefore` lead time, `defaultPlace`, an optional external subject (`subjectKind`/`subjectId`), `active`, and materialization bookkeeping (`lastMaterializedKey`/`lastTaskId`/`lastLoggedKey`).
- **Occurrence** (`type:"occurrence"`) — one dated record ("Serviced · Jul 25"). Content JSON: `at` (ISO instant), `action` (the free "what happened" string), `place`, `note`, `source` (`manual`/`task`/`schedule`), and its subject (`subjectId` + a denormalized `subjectKind`).

**Occurrences attach to any subject.** The subject id lives in `content.subjectId` (queried via the `OCCURRENCE_SUBJECT_SQL` expression), NOT `parent_block_id` — a subject may be a note page id or task id that the `blocks.parent_block_id` FK would reject, so occurrence rows keep `parent_block_id` NULL. An event with no `subjectId` is its own subject; set one (the "About…" picker) and the event's logs land on that other thing's timeline. Occurrences never write to the `edges` table and `RefKind` has no `occurrence`, so they stay out of backlinks, the graph, and the global ⌘K palette. They are searchable only in the events **Timeline**, through a dedicated local `occurrence_index` (see [Search](#search)).

Files:

- `src/lib/events/events.ts` — event + occurrence CRUD. `createEvent` (blank, log-only; accepts a caller-supplied `id` so navigation can beat the write and no empty card flashes first), `logOccurrence`/`updateOccurrence`/`deleteOccurrence`, `deleteEvent` (cascades the event's own occurrences), and `deleteSubjectOccurrences(subjectId)` — called from each app's delete path so a deleted note/bookmark/quote/task leaves no orphan logs (there is no shared cross-app delete chokepoint). Pure stats helpers (`computeThingStats`/`statsFromAggregate`/`formatDays`) derive last-done, average gap, expected cadence, overdue, and next-due.
- `src/lib/events/schedule.ts` — the pure, DB-free recurrence engine (like `capture.ts`, so tests don't load PowerSync): the `EventSchedule` union (`once`/`weekly`/`monthly`/`yearly`/`interval`), `nextOccurrenceOnOrAfter` (local-calendar, month-length clamping; `interval` is anchored to the last occurrence so "every N days" self-corrects to when the thing actually happened), `formatSchedule`/`describeSchedule`, and the `dueOccurrence` lead-window decision.
- `src/lib/events/actions.ts` — pure, DB-free helpers that keep the free-text `action` from fragmenting: `caseKey` (case/whitespace key → silent-snap + dedup), `stemKey` (inflection key → suggestions only), `editDistance`, `buildActionVocabulary`, and `rankActionMatches` (→ `exact`/`reuse`/`didYouMean` buckets). Stemming and fuzzy matching only *suggest*; the stored surface form is never rewritten, so a bad stem degrades a hint, never corrupts data.
- `src/lib/events/materialize.ts` — `materializeDueEvents()`, the client-side reconciler (no server cron; fired fire-and-forget from `useEventMaterializer` on the dashboard + `/events`; idempotent, StrictMode-safe). Two jobs: **complete → log** (a materialized task now `completed` records an occurrence at its completion time, closing the doing→record loop so cadence stays accurate and an `interval` advances) and **due → materialize** (turn a due schedule into a Task via a **deterministic** `uuidv5(eventId:occurrenceKey)` id, gated by `lastMaterializedKey` + a **pending-gate**). Both log to the *effective subject* = `subjectId ?? eventId`. Also `generateTaskForEvent(eventId)` — the user-fired counterpart: spawn a one-off task from an event on demand (works for log-only events too). It copies title/link/tags/priority (due today) and points the same complete→log slot at the task via a `manual:<taskId>` key, so completing it logs an occurrence of source `"task"` (vs `"schedule"`); the prefix leaves scheduled dedup untouched and never retires a `once` event. Both create paths read tags from `entity_tags`.
- `src/hooks/use-events.ts` — live queries: `useEvents`/`useEvent`, `useOccurrences` (all, or one subject's), `useThingAggregates` (per-subject count/first/last computed in SQLite so the grid never materializes rows in JS), `useActionVocabulary`, `useSubjectLabels` (resolve subject ids → labels per kind for the cross-kind feed), `useAllOccurrenceSubjects` (every distinct subject + kind, so the Timeline resolves labels across all history for name matching), and `useEventMaterializer`.

The card views filter by tag through the same `TagFilterButton`, rendered `inline` inside the tab control after a self-stretching divider — tagging narrows the same list, so it belongs to that control rather than a second toolbar, and it takes the control's inner height rather than standing proud of it. It is painted by its tag like the bookmarks one, not in the app's violet; it is hidden on the Timeline tab, which lists occurrences rather than cards. Every card's `entity_tags` rows are read up front (events and non-event subjects alike) because the filter runs before the render window — a card off screen still has to be judged. The filter resets the window on change and the heading count follows it.

The **Timeline** view (`src/app/events/page.tsx`) searches the full occurrence history via `searchOccurrences` (`src/lib/search/occurrences.ts`): FTS over action/place/note plus every occurrence of a subject whose name matched, ranked and highlighted. Before the index is ready it falls back to an in-JS substring filter over the loaded window.

Components (`src/components/events/`): `EventCard` (grid card) and `SubjectCard` (a non-event subject in the feed); `OccurrenceLog` (the timeline); `EventLogNow` (the "Log" Compose — opens as a Popover only on a desktop card, a Dialog everywhere else; hosts `ActionInput`); `ActionInput` (typeahead/dedup/fuzzy over the vocabulary — rendered as a positioned `div`, not a popover, so it can nest inside the Compose popover); `EventScheduleDialog` (schedule + lead time + priority + the optional "About…" subject picker); and `EventHeatmap`.

**Logging from other apps:** a "Log an event" affordance lives on the notes details rail (`NotesDetailsRail`) and editor header, and on the bookmark/quote cards and task card — each passes its own `{subjectKind, subjectId}` to `EventLogNow`. The corresponding deletes wire `deleteSubjectOccurrences` into `bookmarks.ts`, `quotes.ts`, and `TaskCard`'s permanent-delete branch.

`createTask` (`src/lib/tasks/create-task.ts`) takes an optional deterministic `id`, used by the materializer.

## Using Events

Every occurrence is one dated record — *what happened, when* — belonging to one subject; from that history Dash derives cadence, next-due, and overdue, and a schedule (if any) turns the same event into a task generator. The generic shapes:

- **Pure log (no schedule).** Make an event "Call Mom" and hit Log each time with the action "Called". Dash shows how often you call and when you last did; no tasks are created (`schedule = null`).
- **Self-correcting chore (`interval`).** "Service the car — every 6 months", lead 7 days. Seven days before it's due a task appears in Tasks; completing it logs a "Serviced" occurrence and the 6-month clock restarts from that date, not from the calendar.
- **Calendar reminder.** "Pay rent — monthly on the 1st", lead 3 days → a task each month on the 28th.
- **Log onto another thing.** On a note (or bookmark/quote/task), hit "Log an event" and type an action → the note grows its own timeline, and the entry also appears in the Events feed under the note's name (subject resolved by `useSubjectLabels`).
- **Scheduled event *about* another thing.** Give an event an "About…" subject (say, the Car note): its reminder tasks still fire, but each completion logs onto the Car note's timeline instead of the event's own (effective subject = `subjectId ?? eventId`).
- **Generate a task on demand.** "Generate task" (event card ⋯ menu, or the detail schedule strip) spawns a one-off task from any event right now — no schedule needed. Completing it logs an occurrence just like a scheduled task, so it doubles as a manual redo when a log or task was lost.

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
- `tasks`, `pages`, and `blocks` are currently treated as having `updated_at`

## Auth And User Context

- `src/lib/shared/auth.ts` exposes `getCurrentUserId()`
- Many create flows fetch the user id before local writes
- `src/components/AppHeader.tsx` handles logout through Supabase client auth

## App Registry And Visual Identity

- `src/lib/shared/apps.ts` is the central registry for each app's route, name, icon, and accent (`iconBg`/`iconText`/`hoverText`) — currently tasks/tracker/notes/quotes/bookmarks/events
- It also exports the shared top-bar button primitives `HEADER_ACTION_BASE` / `HEADER_ACTION_NEUTRAL`. Convention: each app header spends its accent on **one** primary action (the "New \<item\>" create button, via `app.accent.hoverText`); every other top-bar button uses `HEADER_ACTION_NEUTRAL` so headers stay calm and consistent across apps
- The header, switcher, and mobile FAB shell all rely on this registry; adding an entry surfaces the app in `AppSwitcher` and `AppsFab` automatically (the dashboard bar order lives in `AppsFab`'s `DASHBOARD_ORDER`)
- If a new app is added, start there first
- **Stacking order**, so a layer added later doesn't land under one it should cover: dialog and drawer at 50, alert dialog at 60/61, the editor's `[[` menu at 80, and **toasts at 90** — a toast reports what just happened, so nothing that can raise one may hide it. An undo offered from inside a dialog and rendered behind it is worse than no undo, since the delete still went through
- **Every route has a face.** A `layout.tsx` per route sets the tab title (`"<Name> | Dash."`) and a `public/icon-<name>.svg` favicon, so a pinned tab says which app it is. The three cross-app destinations — a day, the graph, the trash — are no different: `src/lib/shared/destinations.ts` holds their `AppConfig`s. None is an app, so none belongs in the registry above or the switcher's app list, but each needs the identity the shared shell renders — and each is shared with its loading skeleton, so a route and its skeleton wear the same face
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

Data pages are deliberately not precached — one URL per note or per day is unbounded and would still miss the next one. They fall back to their section's shell (`fallbacks` in `sw.ts`): `/notes/<id>` → `/notes`, `/day/<date>` → `/day`, `/events/<id>` → `/events/_`. That works because none of those pages renders anything server-side — the notes route returns `null`, and the day and event surfaces read their date/id from `usePathname` rather than `useParams`, which would come from the shell's own payload and pin every URL to whatever the shell was built for — so the shell hydrates, the router sees the real URL, and the right thing renders from SQLite. `/events/[id]` prerenders the single id `_` as that stand-in; it resolves to no event and shows the not-found state, which is the honest answer for a URL nobody should land on directly.

A route's page must be a plain wrapper, not `export { X as default } from …`: Next cannot read segment config through a re-export, which silently cost `/events/[id]` its `generateStaticParams` until the wrapper was written out.

**Landing edits when the app goes away.** Writes are debounced before they reach SQLite (a second for a field, longer for a note body), so the newest keystrokes live only in a pending timer. `src/components/FlushOnHide.tsx`, mounted below PowerSync, flushes both queues on `visibilitychange → hidden` and `pagehide`. **Not `beforeunload`** — that fires when a *tab* closes, which is not how an installed app ends: a phone backgrounds it and the OS reclaims it later with no unload at all, and iOS standalone barely fires it. Anything relying on it loses whatever was mid-debounce, which surfaces as "my offline edits vanished" even though the loss happened on the way out, not on the way back. The per-page `beforeunload` handlers stay as a desktop backstop, where that event still fires first on a tab close.

**Picking up a deployment.** An installed app has no reload gesture — and `overscroll-behavior: none` removed the pull-to-refresh that was standing in for one — so a new version has to be applied deliberately. `src/app/sw.ts` sets `skipWaiting: false`, which makes Serwist listen for a `SKIP_WAITING` message and, more importantly, stops a new worker activating under a running page and leaving it asking for JS chunks the new deployment no longer has. `src/lib/shared/app-update.ts` is the client half and the single place a reload happens, so the flush of pending writes before it can't be skipped by one path and not another. Three ways in: `AppUpdateWatcher` (mounted in the layout, inside the toast provider) offers a toast when an update lands mid-use and applies one silently when you return after `AWAY_BEFORE_SILENT_UPDATE_MS` — never over unsaved work, since writes are debounced and a reload would drop an edit the user believes is saved; and Settings has a "Check for updates" that applies one or says you're current.

Not yet done: `viewport-fit=cover` for an edge-to-edge layout under the notch. It needs `env(safe-area-inset-*)` applied across the header and side gutters, and verifying on a real device, so it is its own piece of work.

## Motion System

Animation is standardized on the [Motion](https://motion.dev) library (`motion/react`) with one shared vocabulary so the whole app feels consistent (calm and subtle: short durations, one house easing curve, small offsets).

**Tokens (single source of truth):** `src/lib/shared/motion.ts` exports `DURATION` (`fast` 0.12 / `base` 0.2 / `slow` 0.4s), `EASE` (`standard` = the house curve `[0.2, 0.9, 0.2, 1]`, `exit`), `SPRING_SOFT` (micro-interactions), `STAGGER_STEP`, and reusable variants (`fadeSlideUp`, `staggerContainer`/`staggerItem`, `popoverPresence`). It is pure (no `motion/react` import) so it is unit-tested in the node project. The same values are mirrored as CSS custom properties (`--motion-duration-*`, `--motion-ease-*`, `--motion-stagger-step`) in `globals.css`, which the CSS animation utilities (`.animate-fade-slide-in`, `.animate-stagger`, `.transition-smooth`, …) consume.

**Primitives (`src/components/motion/`):** `Reveal` (scroll-triggered `whileInView`), `FadeIn` (mount entrance — the Motion replacement for `.animate-fade-slide-in`), `AnimatedList` + `MotionListItem` (staggered enter/exit lists, replaces `.animate-stagger`; pass `layout={false}` inside CSS `columns` containers where FLIP is unreliable), and `Presence` (enter/exit for hand-rolled popovers). Prefer these over new bespoke animation code.

**Reduced motion:** every primitive gates on `useReducedMotion()` and renders a static element when reduced motion is preferred. `globals.css` also has a global `@media (prefers-reduced-motion: reduce)` block that neutralizes all CSS animations/transitions, so both mechanisms are covered.

**Where it's applied:** dashboard hero (scroll collapse + reveal), task list add/remove/complete (`AnimatePresence` on the tasks masonry + `TaskCard` exit — the DB delete is immediate and the card animates out as it unmounts), subtask and complete-toggle/mood micro-interactions, custom popover exits (`PagePeekPopover`, `DayPopover`), the tracker view tabs (a `layoutId` underline + content crossfade), and skeleton→content fade-in. The Base UI / vaul / cmdk overlays keep their existing CSS `data-open`/`data-closed` enter/exit (converting them would fight the libraries' own mount control), and the notes overview↔editor swap keeps its purpose-built crossfade (an `AnimatePresence` there would remount the Tiptap editor).

**Testing:** DOM tests set `MotionGlobalConfig.skipAnimations = true` and stub `window.matchMedia` in `tests/setup/dom.ts` (wired via `setupFiles` in `vitest.dom.config.ts`) so `AnimatePresence` exits resolve synchronously and `useReducedMotion()` works under jsdom.

## Typography and Display Font

The type system has four roles, all wired through Tailwind v4 tokens in `src/app/globals.css` and loaded via `next/font` in `src/app/layout.tsx`:

- **Body** — Inter (`font-sans`), the global default.
- **Display / heading** — user-selectable (`font-heading` → `--font-heading`): Fraunces (default), Hanken Grotesk, Lora, or Bricolage Grotesque. Applied to wordmarks, page titles, section headers, dialog titles, tracker tabs, and tasks filter pills.
- **Soft / reflective** — Lora (`font-serif`): the journal, plus greetings/mottos and a few empty states.
- **Mono** — Geist Mono (`font-mono`): notes code/query blocks, math inputs, log viewer.

Tracker numerals additionally use `tabular-nums` so digits align in columns.

Display-font switching:

- Each candidate exposes its own next/font CSS var (`--font-fraunces`, `--font-hanken`, `--font-serif` for Lora, `--font-bricolage`), applied to `<body>`.
- `--font-heading` is defined on `body` (not `:root`) and overridden by `body[data-display-font="…"]` rules. It must be on `body` because custom properties resolve `var()` against the declaring element, and the per-font vars live on `<body>`.
- `src/hooks/use-display-font.ts` (`useSyncExternalStore` + `localStorage`) writes the choice; a pre-paint inline script in the layout applies it before first paint to avoid a flash. Default (Fraunces) uses no attribute.
- Config and the `isDisplayFont` guard live in `src/lib/shared/display-font.ts`; the picker UI is the Display font section of `SettingsDialog`.

## PowerSync

- `src/components/powersync-provider.tsx` intentionally waits only for local init before rendering the app (and requests persistent storage via `navigator.storage.persist()` so the local DB + search index resist eviction)
- Cloud sync happens after the app is already usable
- `src/lib/powersync/db.ts` exposes `initLocal()`, `connectCloud()`, `reconnectCloud()`, and `resetLocalDatabase()`; `initLocal` also opens the local search index and builds it if needed (see [Search](#search))

This is one of the most important architectural choices in the codebase:

- local DB ready == UI may render
- cloud connected != required for first paint

## Debugging Entry Points

If you are debugging behavior in this repo, start from the narrowest owning surface:

- navigation or app shell issues: `AppHeader`, `AppSwitcher`, `MobileBottomFabs`, route `loading.tsx`
- tasks editing issues: `TaskCard.tsx`, `TaskMetadataEditor.tsx`, `debounced-update.ts`
- tag/activity dialog issues: `ManageNamedColorItemsDialog.tsx` first, then the wrapper dialog file
- tracker week grid behavior: `TrackerWorkspace.tsx`, `TimeGrid.tsx`, `ActivityToolbar.tsx`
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
- `tests/shared/` — reusable fixtures, builders, and assertions shared across app groups

Primary commands:

- `bun run test` runs both layers: the node-based suites, then the jsdom-backed integration suites.
- `bun run test:node` runs only the node-based suites.
- `bun run test:dom` runs only the jsdom-backed integration suites.

Both layers are Vitest suites. `bun test` starts Bun's built-in runner instead, which does not support the `vi.mock` hoisting or the jsdom setup these files rely on; `bunfig.toml` stops it with that message before it reports false failures.

See [tests/README.md](../tests/README.md) for the current suite map.

### Project Organization

- `src/app/` — App Router routes for launcher, tasks, tracker, notes, quotes, bookmarks, events, login, share-target, and the metadata API route
- `src/components/` — shared shell UI plus app-specific task, tracker, notes, quotes, bookmarks, events, and capture components
- `src/lib/shared/`, `src/lib/tasks/`, `src/lib/tracker/`, `src/lib/notes/`, `src/lib/quotes/`, `src/lib/bookmarks/`, `src/lib/events/` — helpers grouped by responsibility
- `src/lib/powersync/` — local SQLite schema, database bootstrap, and sync connector
- `tests/` — Vitest suites grouped by app plus shared test helpers

Feature entry points:

- `src/app/tasks/page.tsx` + `src/components/tasks/`
- `src/app/tracker/layout.tsx` + `src/app/tracker/[view]/` + `src/components/tracker/`
- `src/app/notes/layout.tsx` + `src/app/notes/[[...slug]]/` + `src/components/notes/page/` + `src/components/notes/editor/`
- `src/app/quotes/page.tsx` + `src/components/quotes/` + `src/lib/quotes/`
- `src/app/bookmarks/page.tsx` + `src/components/bookmarks/` + `src/lib/bookmarks/`
- `src/app/events/` + `src/components/events/` + `src/lib/events/`
- Capture: `src/app/share/page.tsx` + `src/components/capture/` + `src/lib/shared/capture*.ts`

## When To Update This Document

Update this guide when any of the following changes:

- a route gets a major structural rewrite
- shared shell behavior changes
- data flow or sync behavior changes
- a reusable component becomes the main owner of a workflow
- optimistic update or loading-state patterns change