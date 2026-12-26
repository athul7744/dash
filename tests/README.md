# Test Suites

This folder holds the project's Vitest suites and lightweight test helpers.

## Layout

- `tests/notes/` — notes-specific logic and write-path tests.
- `tests/notes/import/` — the Logseq/markdown importer (normalizer, property and tag mapping, title allocation, the scan, the writes).
- `tests/notes/page/` — note-page surfaces rendered in jsdom.
- `tests/tasks/` — task-specific test entry points and notes about where task suites belong.
- `tests/tracker/` — tracker-specific logic: the two day-key conventions and the per-day activity rollup.
- `tests/quotes/` — quotes-specific logic tests.
- `tests/bookmarks/` — bookmarks-specific logic tests.
- `tests/events/` — events recurrence-engine, action-vocabulary, and event/occurrence parse tests.
- `tests/links/` — cross-app reference tests (the `[[label|kind:id]]` token grammar).
- `tests/search/` — search text derivation and the pure query grammar / fuzzy / highlight helpers.
- `tests/storage/` — the file-attachment layer's pure helpers (path layout, type/size validation, orphan diffing), the remote-image proxy client (`remote-image.test.ts`: request shape, and every failure reading as "no image"), and the session preview cache (`blob-preview.test.ts`: one *stable* url per id — a changed src re-decodes on every editor document rebuild — reference counting so a dropped url outlives its last holder, a release-then-re-acquire remount surviving, eviction on the entry and byte budgets, and bytes reclaimed on drop).
- `tests/shared/` — reusable fixtures, builders, and assertions shared across app groups (incl. the universal-capture classifier).
- `tests/shared/item-colors.test.ts` — checks that tags, activities, and moods offer the same 23 colors, with complete badge, swatch, grid-cell, and chart styles, a neutral fallback, and legible light-on-dark cell fills.
- `tests/powersync/` — the upload connector's pure helpers (`upload-helpers.test.ts`): collapsing a CRUD batch to one net op per row, recognising a foreign-key violation, and the table order a batch must be uploaded in — a parent table before anything referencing it, and the reverse for deletes. An unlisted table sorts last, which is how `entity_tags` once overtook `tags` and lost every tag an import created. Also the fatal-versus-retryable split (`isFatalResponseCode`) and `UploadError` keeping the server's SQLSTATE through a rethrow — without it a permanently rejected row retries forever and the queue never drains. `upload-data.test.ts` drives the connector itself against a fake Supabase client and CRUD batch, covering the wiring the pure helpers cannot: collapse-before-group, parent→child upserts and child→parent deletes, JSON columns leaving as JSONB, orphan recovery after a bulk foreign-key failure, and the fatal (discard) versus retryable (rethrow, keep the batch) split.

## Current Notes Suites

- `tests/notes/notes-content.test.ts`
  Covers note document normalization, legacy text fallback, serialization, plain-text extraction, merge edge cases, and markdown serialization (inline/block math, and single-block `taskLine` checkboxes).

- `tests/notes/notes-tree.test.ts`
  Covers nested block tree construction plus visible-order neighbor lookups used by block ordering.

- `tests/notes/note-page-utils.test.ts`
  Covers note page metadata helpers for stored tag id parsing and shared tag resolution from the shared tags table.

- `tests/notes/block-context-menu-options.test.ts`
  Covers context menu action generation for block types, including default actions and fallback behavior.

- `tests/notes/note-page-shell.dom.test.tsx`
  Runs jsdom-backed integration coverage for the (store-free) NotePageShell: with mocked data hooks it derives rank+nesting-ordered blocks, builds the heading outline, mounts the editor, and shows the skeleton only while loading.

- `tests/notes/slash-commands.test.ts`
  Covers slash command filtering, grouping, and query matching logic used by the editor's slash-command palette.

- `tests/notes/date-tokens.test.ts`
  Covers date token formatting and relative date resolution for inline date slash commands, plus the label → date → day-key round trip a date chip needs to open the right day (it stores only what it displays), and `parseDayQuery` — the shared recognition behind the ⌘K and `[[` date entries: a missing year meaning this year, the relative words, and the refusals ("12", "meeting notes") that stop `new Date` inventing a date out of prose.

- `tests/notes/page-nav-stack.test.ts`
  Covers pure push/pop/popTo logic for the page breadcrumb navigation stack.

- `tests/notes/notes-write.test.ts`
  Covers immediate starter-page creation write behavior.

- `tests/notes/properties.test.ts`
  Covers property definition config parsing (parseJsonColumns) and custom property value extraction (parseCustomPropertyValues) including malformed JSON and empty inputs.

- `tests/notes/query-block-content.test.ts`
  Covers the query-block content codec: encoding a config into a `queryBlock` note document, round-tripping, decoding JSON strings and legacy raw-config forms, and default values.

- `tests/notes/use-optimistic-value.dom.test.ts`
  Covers the useOptimisticValue hook: immediate optimistic display, clearing once upstream catches up, surviving reference-only upstream changes (no flicker), and adopting genuine upstream changes.

- `tests/notes/reconcile-note-edges.test.ts`
  Covers diff-based, deterministic note edge reconciliation.

- `tests/notes/system-pages.test.ts`
  Covers `systemPageId`: deterministic ids per `(userId, kind, key)`, matching an explicit uuidv5 over the documented name scheme, and v5 uuid format.

- `tests/notes/banner.test.ts`
  Covers a page's banner image (`src/lib/notes/banner.ts`): reading it out of the page's properties (a wrong type reading as "no banner", a missing crop centring, an out-of-range one clamped), writing it back without disturbing the page's other properties and storing a crop only when it isn't the default, clearing both keys on removal, the size/type check the picker doesn't do, the remote-URL path reporting a failed fetch, and the drag-to-crop maths.

- `tests/notes/page/note-page-banner.dom.test.tsx`
  Covers the banner surface: the stored crop being what's shown, nothing rendered when the file is gone, removal keeping the rest of the page, and a reposition landing only when saved (cancel puts the crop back). The write path is real — only the page update is mocked — so a wrong property shape fails here.

- `tests/notes/graph.test.ts`
  Covers the pure graph helpers (`src/lib/notes/graph.ts`) behind the universal one-node-per-item graph view: `buildGraph` building an undirected, deduped, weighted node graph from resolved entity→entity edges (self-links and edges to unknown nodes dropped; degree computed; `kind` carried onto nodes), `neighborhood` BFS to a depth, and `isOrphan`.

## Current Links Suites

- `tests/links/resolve.test.ts`
  Covers turning an edge endpoint back into the thing it points at (`classifyEntityRow`): a block on a note page collapsing to the note, a journal page reading as a **day** rather than a note (the mislabelling that kept Tracker out of the graph), tasks, and a soft-deleted row resolving to nothing so trashed things leave backlinks while their edges survive.

- `tests/links/tokens.test.ts`
  Covers the cross-app reference token grammar (`src/lib/links/tokens.ts`): parsing bare `[[Title]]` and id-bound `[[label|kind:id]]` tokens (including `day`, whose kind had to reach the regex's kind list and not just the type), `stripRefs` reducing tokens to labels, and `formatRefToken`/`normalizeRefLabel` round-tripping (including stripping grammar characters from labels).

## Single-Document Editor Suites (`tests/notes/editor/`)

- `block-document.test.ts` — assemble rows → one doc / decompose doc → rows round-trips (ids, order, nesting), query round-trip, and legacy `taskList` → task-block migration (flat + nested).
- `block-schema.dom.test.ts` / `extensions.dom.test.ts` — the `block` schema + regrouped content nodes form a valid schema and round-trip content in a live editor.
- `block-id-plugin.test.ts` — stable block-id assignment + duplicate-id dedup on split/paste.
- `block-diff.test.ts` — churn-minimal rank/write diff (net-zero when nothing changed).
- `block-persister.test.ts` / `block-persister.dom.test.ts` — hydrate/flush/decompose + remote reconcile.
- `block-commands.dom.test.ts` — native Enter/Backspace/indent/outdent/move across every block type (paragraph, heading, task, quote, code, divider, multi-item), incl. undo.
- `block-normalize.dom.test.ts` — the one-content-node-per-block invariant (splits accidental "frankenblocks").
- `slash-single.dom.test.ts` — slash detection + apply (heading/quote/color/query/task conversions).
- `task-shortcut.dom.test.ts` — the `[]`/`[x]` markdown checkbox input rule converts a paragraph into a task block.
- `markdown-block-shortcuts.dom.test.ts` — the divider (`---`), image (`![]()`), and block-color (`!blue`/`!none`) input rules, driven through a live editor.
- `paste.dom.test.ts` — external multi-paragraph paste becomes well-formed blocks; copied blocks get fresh ids.
- `markdown-paste.test.ts` — `markdownToBlockNodes` maps every markdown construct (headings, paragraphs, bullet/ordered/task lists incl. nesting, blockquotes, fenced code, thematic breaks, GFM tables, inline marks, hard breaks) to the right block/`taskLine` shape; `looksLikeMarkdown` + `clipboardMarkdown` detection/routing (prose left alone, structured HTML deferred to native paste); `isBareUrl` single-URL detection.
- `markdown-paste.dom.test.ts` — parsed markdown inserts into a live editor as schema-valid nodes with zero frankenblocks, one content node per block, and freshly-stamped ids; the single inline-formatted paragraph merges into the current line; `pasteUrlAsLink` links a pasted bare URL (inserts linked text, normalizes bare domains, wraps a selection, and leaves no stored mark).
- `image-insert.dom.test.ts` — inserting image files: the block id is minted before the file is stored and the inserted block carries both ids, the blocks rows are flushed straight away so deletes can cascade, one block lands per file in order, and a rejected or failed file leaves no node behind (reported through `onError` instead). A failed insert discards the files it had already stored — nothing else reclaims a file with no block. Also which clipboard/drag payloads count as images: a text-bearing paste keeps text handling.
- `image-adopt.test.ts` — which images the adopt pass picks up (remote `http(s)` srcs only, never one already backed by a file, `data:`/`blob:`/unstamped blocks skipped, a nested image attributed to its own block rather than its parent) and `adoptImage`'s rollback when the node can't be pointed at the stored file, which otherwise stores another copy on every pass.
- `reference-resolver.dom.test.ts` — `getResolvedPageReferenceAtPosition` resolves the `[[title]]` under the cursor.
- `read-only-block-renderer.dom.test.tsx` — `ReadOnlyBlockRenderer` renders heading/paragraph/task blocks non-editably through the single-doc schema.

## Current Import Suites

`tests/notes/import/` covers the Logseq importer. Fixtures are lifted from a real vault, because the shapes that break a parser — a property value holding a comma, a bullet carrying several paragraphs, a filename with `%3A` in it — aren't the ones you invent.

- `logseq-normalize.test.ts` — each syntax rewrite (page properties split off, block bookkeeping stripped, embeds to links, `TODO`/`DONE` to checkboxes); a property-shaped line inside a code fence left alone; structure passed through untouched so the markdown parser still owns it; untranslatable constructs kept *and* counted.
- `page-properties.test.ts` — unwrapping `#[[Yet To Read]]`-style values, splitting a list without breaking on a comma inside a reference, Logseq's ordinal dates (`Aug 26th, 2020`), and `date` deliberately **not** mapping to `created_at`.
- `property-mapping.test.ts` — one row per key across spellings, mapping onto an existing definition instead of a twin, select-vs-text inference at the real value distribution, and Logseq's own bookkeeping keys staying ignored however often they recur.
- `tag-mapping.test.ts` — case collapsing (`#Notion`/`#notion`), a value that is also a page defaulting to tag *and* link, the `tag:` search-prefix warning and its suggestion, inline hashtags staying opt-in, and the two names that block the import (`tagDecisionProblem`): cleared, which would create no tag and drop the value silently, and spaced, which creates one the `tag:` prefix can never find.
- `title-allocator.test.ts` — basename titles (a Logseq link targets the basename), `___` → `/`, percent-decoding, and collisions against both existing pages and earlier files in the same batch.
- `scan-import.test.ts` — every per-file status the picker shows, a non-markdown file still being indexed as a resolvable asset, and each `banner::` ref resolved up front (local, remote, or missing).
- `undo-import.test.ts` — rebuilding the last import from what's stored on each page (so the undo outlives the dialog), soft-deleting only that batch's live pages, and a fully-undone batch dropping out of the query rather than showing a stale count.
- `run-import.test.ts` — the invariants that fail silently: one transaction per file, one batch id across every page in a run, a bad file not taking the others down, real block ids, document order and nesting, `properties.kind` staying absent, images stored against their own block (from the folder, or downloaded through the proxy when asked — with the hotlink kept when a download fails), stored images discarded when the page write fails, and banners arriving as banners — stored against the page with their crop in `properties`, downloaded only when remote downloading is on, and never recorded when the vault no longer holds the file.

## Current Shared Suites

- `tests/shared/ranked-order.test.ts`
  Covers LexoRank ordering helpers for between-rank insertion, start/end ranks, and edge cases.

- `tests/shared/use-cached-query.dom.test.tsx`
  Covers the remembered-results cache behind screen-level lists: a first visit has nothing to show, a
  second paints the previous rows before the query returns, a real result always wins over a
  remembered one, cached rows are ready even while the live query is fetching, a settled empty result is remembered as empty, and rows never cross between
  queries or between different parameters.

- `tests/shared/debounced-update.test.ts`
  Covers debounced field updates and execute batching, including per-`table:id` keying and flush ordering.

- `tests/shared/precache-guard.test.ts`
  Covers what the service worker may keep and what the sign-in check sees: the precache plugin keeps an ordinary response and refuses one that arrived by redirect (or an error, or nothing), and the proxy matcher lets every static file through without a session while still checking every page and API route.

- `tests/shared/trash.test.ts`
  Covers the shared soft-delete layer: the marker each kind flips (and the `updated_at` bump the search reconciler needs), the occurrence cascade both ways, `purgeEntity` delegating to each app's hard delete plus a task's subtask fan-out, and the bulk `purgeEntities`/`restoreEntities` the Trash page's Delete all / selection actions run.

- `tests/shared/share.test.ts`
  Covers incoming share payload parsing, safe next-path sanitization, and task title generation.

- `tests/shared/display-font.test.ts`
  Covers the display-font config: the offered faces and order, the default being an offered face, the `isDisplayFont` guard, and each option mapping to a CSS-var font-family.

- `tests/shared/use-display-font.dom.test.ts`
  Covers the useDisplayFont hook: defaulting to Fraunces, reading a stored font, ignoring invalid stored values, persisting a non-default choice to `<body data-display-font>` + localStorage, and clearing the attribute when the default is re-selected.

- `tests/shared/greeting.test.ts`
  Covers the greeting helpers: `timeOfDayForHour` boundaries, deterministic `greetingForHour`/`sublineForIndex` selection, index wrapping, and non-empty variants.

- `tests/shared/motion.test.ts`
  Covers the shared Motion token vocabulary (`src/lib/shared/motion.ts`): duration ordering, easing tuples, the soft spring, stagger step, and the entrance/stagger/popover variants.

- `tests/shared/capture.test.ts`
  Covers the universal-capture classifier (`src/lib/shared/capture.ts`): `detectPlatform` host recognition (YouTube/Instagram/X/Reddit/GitHub, null otherwise), `looksLikeQuote`, and `classifyShare` picking the smart default target (URL → bookmark + platform, short text → quote, prose → note, empty → note; URL-in-text extraction).

- `tests/shared/capture-flow.test.ts`
  Covers the capture write path below the UI (`src/lib/shared/capture-actions.ts`): a share payload read from search params, classified, projected onto each target by `buildCaptureInput` (and the fields each target drops), persisted by `saveCapture` with that app's spelling — a URL is a bookmark's address, a quote's source, and a task's link — the bookmark metadata refetch choosing `setTitle` from whether a title was given, and the deep link each result returns.

- `tests/shared/capture-input.test.ts`
  Pins which fields each target keeps (`buildCaptureInput`). The triage backs every target with one field set, so this is where a value the user filled gets silently dropped — the one url has to reach a bookmark as its address, a task as its link, and a quote as its source.

## Current Quotes Suites

- `tests/quotes/daily.test.ts`
  Covers `pickDailyQuote` (`src/lib/quotes/daily.ts`): empty → null, single-quote stability, determinism within a local day, advancing across days, favorites-weighted bias, and the no-favorites fallback.

- `tests/quotes/quotes.test.ts`
  Covers `parseQuoteContent` (`src/lib/quotes/quotes.ts`): full round-trip, per-field defaults, quotes stored before the `link` field existed, non-string link rejection, malformed JSON, and `addedAt` surviving a read — the writers pass the parsed content straight back, so a field dropped here is erased by the next edit.

## Current Bookmarks Suites

- `tests/bookmarks/daily.test.ts`
  Covers `pickDailyBookmark` (`src/lib/bookmarks/daily.ts`): empty → null, determinism within a day, advancing across days, unread-weighted bias, and the no-unread fallback.

- `tests/bookmarks/metadata.test.ts`
  Covers `parseMetadataHtml` (`src/lib/bookmarks/metadata.ts`): preferring `og:title` over `<title>`, entity decoding, description/image extraction in either attribute order, the `description` meta fallback, and empty output for missing tags / malformed HTML.

## Current Events Suites

- `tests/events/schedule.test.ts`
  Covers the pure recurrence engine (`src/lib/events/schedule.ts`): `nextOccurrenceOnOrAfter` for once/weekly/monthly/yearly incl. month-length clamping (day 31 → Feb 28, Feb 29 → Feb 28 in a non-leap year), past-`once` → null, and the `interval` anchor (relative to the last occurrence, or now when never done); `formatSchedule` summaries; and `dueOccurrence` (lead-window boundary, `lastMaterializedKey` suppression, advancing to the next occurrence, interval gap elapsing).

- `tests/events/actions.test.ts`
  Covers the pure action-vocabulary helpers (`src/lib/events/actions.ts`): `caseKey` normalization, `stemKey` inflection-collapsing with `-ss`/short-token guards, `editDistance`, `buildActionVocabulary` (dedupe by case-key, most-used surface form, stem-siblings kept separate), and `rankActionMatches` (exact / reuse / didYouMean buckets).

- `tests/events/events.test.ts`
  Covers `parseEventContent` (log-only default shape, valid vs malformed `interval` schedule), `parseOccurrenceContent` (fields + `subjectKind` default to `event`), and `computeThingStats` (empty stats, derived average gap / next-due, overdue against an explicit cadence).

## Current Search Suites

- `tests/search/derive-text.test.ts`
  Covers the per-kind text derivation (`src/lib/search/derive-text.ts`): task ref-stripping + tags/link aux, note-page title + aggregated body, bookmark host fallback + url/host/tags aux, quote text/author, event title/tags, and occurrence subject + action/place/note extraction.

- `tests/search/match-query.test.ts`
  Covers the pure query layer (`src/lib/search/match-query.ts`): `toMatchQuery` prefixing + operator stripping, `escapeLike`, the highlight marker helpers (`toHighlightSegments`/`stripHighlight`/`markLike`), `parseSearchQuery` (`kind:` filters incl. aliases, `"exact phrases"`, unknown-kind passthrough), `buildMatch` (phrase adjacency + term prefixing), and the fuzzy matcher (`levenshtein`, `fuzzyThreshold`, `fuzzyMatchTitle` with prefix-as-exact and threshold rejection).

## Current Tracker Suites

- `tests/tracker/day-keys.test.ts`
  Covers the tracker date-key helpers: `utcDateKey`/`localDateKey`/`utcDayBounds` formats, `recentNaiveWindow` (2-hour UTC-naive span, midnight crossing), `hourCellKey`, and `localDayBounds` — the real-instant window every non-tracker store uses, including the assertion that it differs from the tracker's by exactly the UTC offset (the off-by-a-day this split exists to prevent).

- `tests/tracker/day-summary.test.ts`
  Covers the per-day activity rollup shared by both year-grid popovers and the Day surface: one hour per filled cell, busiest activity first with name-order ties, colours carried through, an untracked day reading as empty, and a lookup spanning other days counting nothing.

- `tests/tracker/moods.test.ts`
  Covers the configurable mood-scale helpers (`src/lib/tracker/moods.ts`): `moodRange` (bounds + midpoint, empty fallback), `moodTier` (good/bad/neutral classified relative to the scale's range, for any scale length), and `moodByValue`.

- `tests/tracker/year-insights.test.ts`
  Covers the pure year rollups (`src/lib/tracker/year-insights.ts`): activity ranking + per-activity breakdown (monthly trend, weekday average, cadence, streak, peak month, recency) and the sleep-per-night rollup (by-month/weekday, avg, best/worst), UTC future-exclusion; mood average + coverage, monthly/weekday averages, per-mood-level breakdown (counts, streak, peak, recency), weekly-rhythm summary, local-date future-exclusion; empty/future-year cases.

- `tests/tracker/activity-categories.test.ts`
  Covers `categoryToProductivityBucket` (`src/lib/tracker/activities.ts`): productive→productive, rest/sleep→passive, neutral/unknown/missing→other; and that `DEFAULT_ACTIVITIES` seed with valid categories.

## Current Dashboard Suites

- `tests/dashboard/hero-action.test.ts`
  Covers `chooseHeroAction`, the hero's next-best-action picker: time-of-day + data-driven selection across task/plan/track/journal/mood, eligibility gates, and the plan fallback.

## Current Highlights Suites

- `tests/highlights/pin-layout.test.ts`
  Covers `placePins` (`src/lib/highlights/pin-layout.ts`), the placement behind the year views' highlight pins: pins that already clear each other are left alone, a colliding pin moves by its own size plus a gap (down by default, up with `direction: -1`, alternately right and left with `axis: "x"`) and never on the other axis, every pin stays inside the container's width, pins are taken in vertical order so a later target can't displace an earlier one, a pin that can't clear within `maxSteps` overlaps rather than leaving its date, and each box's own fields come back with it.

- `tests/highlights/highlights.test.ts`
  Covers the registry's DB-free half (the suite stubs `@/lib/powersync/db`, `ensureSystemPage` and the auth helper, the same way the quotes suite does, so it runs without PowerSync): `parseHighlightContent` (every field, defaults for a row saved before a field existed, malformed JSON, a stored `color` field ignored, a blank emoji reading as none, a date-prefixed string taken at face value rather than shifted through the viewer's offset), `highlightDayKey` (a `Date` landing on the local day, a calendar day passing through, nothing usable returning empty), and `groupByYear` (newest year first, oldest day first inside a year, ties by title, undated rows dropped rather than invented into a year), `groupHighlightsForDays` (only the requested days, one bucket each, empty days absent), and `summarizeDayHighlights` (titles joined, the first highlight's icon and tags). Also the tag writes: stored on create under the highlight kind and skipped when there are none, replaced on update only when given, deduped and clamped to two, and dropped on delete.

## Current Tasks Suites

- `tests/tasks/task-sort.test.ts`
  Covers `buildTaskOrderBy` (`src/lib/tasks/tasks.ts`), the ORDER BY behind the list's order control: undated rows last when sorting by date, priority compared as a rank rather than text, newest-first for created, case-insensitive titles, and `id ASC` as the tail of every fragment — the list pages with `LIMIT`, so a non-total order would let "load more" skip or repeat a row. The priority rank is asserted value by value because it is derived from `PRIORITY_LEVELS` (the same list the dots render from), so a new level has to reach the CASE. Also `isTaskSort`, which keeps a stale or hostile `?sort=` value out of the SQL.

- `tests/tasks/create-task.test.ts`
  Covers `createTask` (`src/lib/tasks/create-task.ts`), the one create path behind the draft card, `/share`, universal capture, and event materialisation: the default row (`medium`, `pending`, NULL link and due date, equal created/updated), a caller-supplied id for idempotent reminders, priority/link/ISO-due-date passthrough, a whitespace link stored as NULL, and tag membership written only when tags were given. The card carried its own INSERT until it was collapsed onto this one; the row shape is what the two had drifted apart on.

- `tests/shared/calendar-presets.dom.test.tsx`
  Covers the quick-pick row baked into the shared `Calendar` (`src/components/ui/calendar.tsx`), which eight call sites get without asking: the three defaults on a single-date calendar, each label handing back the day it promises, `presets={false}` hiding the row, a caller's own list replacing the defaults, and Clear appearing only with `clearable` plus a selected date (and calling `onSelect(undefined)`).

## Usage

- `bun run test` — one-shot run of both layers: the node-based suites, then the jsdom integration suites.
- `bun run test:node` — only the node-based suites.
- `bun run test:dom` — only the jsdom-backed integration run. Uses `tests/setup/dom.ts` (via `setupFiles`) to stub `window.matchMedia` and set `MotionGlobalConfig.skipAnimations` so Motion components mount and `AnimatePresence` exits resolve synchronously under jsdom.
- `bun run test:watch` — watch mode while developing.
- `bunx vitest run tests/notes` — focused node-based notes test run when working on notes behavior.
- `bunx vitest run --config vitest.dom.config.ts tests/notes/editor/block-commands.dom.test.ts` — focused DOM integration run for editor block-command behavior.

`bun test` is not that command. It starts Bun's built-in runner, which does not support the `vi.mock` hoisting or the jsdom environment these suites rely on, so it reports failures that do not happen under Vitest. `bunfig.toml` preloads `tests/setup/bun-runner-guard.ts` for `bun test` only, which stops it and prints the commands above; `bun run test` spawns Vitest and is unaffected.

Keep new tests close to the app area they protect, and move reusable builders or assertions into `tests/shared/` once they are used by more than one suite.