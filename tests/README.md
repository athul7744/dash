# Test Suites

This folder holds the project's Vitest suites and lightweight test helpers.

## Layout

- `tests/notes/` — notes-specific logic and write-path tests.
- `tests/notes/folders.test.ts`, `folder-screens.dom.test.tsx` — the folder tree and its writes, and the folder screens over a real SQLite.
- `tests/encryption/*` — the encryption, keys, encrypted rows and open session, with nothing about notes.
- `tests/notes/locked/*` — locked notes: no plain text left anywhere after locking, two devices saving at once, text from an older Dash, files, and the screens.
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
- `tests/dashboard/` — the dashboard's hero, ring, sections, and next-action picker.
- `tests/day/` — the day page.
- `tests/highlights/` — the highlights registry, the year page, and pin placement.
- `tests/shell/` — the app bar, menus, sheets, toasts, keyboard inset, and sign-in page.
- `tests/tags/` — tag membership, tag edits, the tag pages, and the tag picker. `sqlite.helpers.ts` opens an in-memory SQLite with the tables of `AppSchema` (Node's own `node:sqlite`), so any suite whose point is its SQL can run that SQL for real.
- `tests/setup/` — the jsdom setup and the guard that stops `bun test`.
- `tests/shared/` — reusable fixtures, builders, and assertions shared across app groups (incl. the universal-capture classifier).
- `tests/shared/item-colors.test.ts` — checks that tags, activities, and moods offer the same 32 colors, with complete badge, swatch, grid-cell, and chart styles, a neutral fallback, and one opaque cell fill per color that its text can be read on, the same as its swatch and in both themes.
- `tests/powersync/` — the upload connector's pure helpers (`upload-helpers.test.ts`): collapsing a CRUD batch to one net op per row, recognising a foreign-key violation, and the table order a batch must be uploaded in — a parent table before anything referencing it, and the reverse for deletes. An unlisted table sorts last, so every table that others reference has to be listed. Also the fatal-versus-retryable split (`isFatalResponseCode`) and `UploadError` keeping the server's SQLSTATE through a rethrow — without it a permanently rejected row retries forever and the queue never drains. `upload-data.test.ts` drives the connector itself against a fake Supabase client and CRUD batch, covering the wiring the pure helpers cannot: collapse-before-group, parent→child upserts and child→parent deletes, JSON columns leaving as JSONB, orphan recovery after a bulk foreign-key failure, setting aside only the refused row, a subtask retried after its parent, nothing sent while signed out, and a retryable error keeping the batch. `rejected-uploads.test.ts` puts a refused change back on a real SQLite: a row the download removed, an edit, a delete, and one discarded.

## Current Notes Suites

- `tests/notes/note-export.test.ts`
  Covers a copied note as Markdown and as text: marks, links as their label, nested lines as list items, checkboxes, code, and a pasted list coming back out the same. Also how sharp its image is.

- `tests/notes/note-image.dom.test.ts`
  Covers what a note copied as a picture leaves out: its controls, the selection, its entrance and the editor's empty images.

- `tests/notes/notes-content.test.ts`
  Covers note document normalization, legacy text fallback, serialization, plain-text extraction, merge edge cases, and markdown serialization (inline/block math, and single-block `taskLine` checkboxes).

- `tests/notes/notes-tree.test.ts`
  Covers nested block tree construction plus visible-order neighbor lookups used by block ordering.

- `tests/notes/note-page-utils.test.ts`
  Covers note page metadata helpers for stored tag id parsing and shared tag resolution from the shared tags table.

- `tests/notes/block-context-menu-options.test.ts`
  The block menu's four moves keep their places, and the ones that can't be made are greyed.

- `tests/notes/icon-picker.test.ts`
  What the icon picker finds: names first, a gesture once, flags, a typed emoji; every icon has its file; and a change of screen never waits for one.

- `tests/shell/focus-rings.dom.test.tsx`
  Focus rings show for the Tab key alone. A press leaves the mark that a phone's keyboard is up, so the add button stays hidden.

- `tests/notes/query-block-cells.dom.test.tsx`
  A query table's cells: an empty one pressed and left saves nothing, typing is saved when the table goes away, and text that is no date shows as it is.

- `tests/notes/block-menu.dom.test.tsx`
  The block menu names its actions and turns a line into another kind; a query's filter holds several options and can be removed.

- `tests/notes/note-page-shell.dom.test.tsx`
  Runs jsdom-backed integration coverage for the (store-free) NotePageShell: with mocked data hooks it mounts the editor with the outline beside it and the foot under it, counts each thing that links here once, holds the foot back until the text is there, waits for the files a banner comes from, shows the skeleton only while loading, says when the page isn't on this device, and runs the phone's tools at the note's end until the caret has been in the text. A change of font or size shows at once and is saved.

- `tests/notes/slash-commands.test.ts`
  Covers slash command filtering, grouping, and query matching (a word that starts with the query first) used by the editor's slash-command palette.

- `tests/notes/date-tokens.test.ts`
  Covers date token formatting and relative date resolution for inline date slash commands, plus the label → date → day-key round trip a date chip needs to open the right day (it stores only what it displays), and `parseDayQuery` — the shared recognition behind the ⌘K and `[[` date entries: a missing year meaning this year, the relative words, and the refusals ("12", "meeting notes") that stop `new Date` inventing a date out of prose.

- `tests/notes/page-nav-stack.test.ts`
  Covers the trail of pages (`pushEntry`, `popToEntry`, `stepTo`): the page you left joins it, going to a page already on it shortens it instead of naming it twice, and no page to come from starts a new one.

- `tests/notes/notes-write.test.ts`
  Covers a new page and its first block being written at once, with nothing left waiting to be saved.

- `tests/notes/properties.test.ts`
  Covers property definition config parsing (parseJsonColumns) and custom property value extraction (parseCustomPropertyValues) including malformed JSON and empty inputs.

- `tests/notes/query-block-sql.test.ts`
  What each filter and sort of a query finds, run on a real SQLite: numbers, days, lists, `%` and `_`, the trash, and older notes.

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

- `tests/notes/page/note-bars.dom.test.tsx`
  Covers the bars around an open note: the path and going back along it, the phone's buttons, the edited time and favorite star, every page action in both menus, and the phone's tools running their commands without taking the caret out of the text.

- `tests/notes/page/note-head.dom.test.tsx`
  Covers the title (one line, saved on Enter, its error), the summary, and the tags as links to their pages.

- `tests/notes/page/note-outline.dom.test.tsx`
  Covers which heading the margin's outline marks as you scroll, over the elements the real editor draws.

- `tests/notes/mentions.test.ts`, `link-mention.test.ts`
  Cover finding a note's title in plain text, turning it into a link without disturbing the words or colors around it, and undoing that only if the block hasn't changed.

- `tests/notes/graph-labels.test.ts`
  Covers the names on a note's small graph staying clear of each other.

- `tests/notes/word-count.test.ts`
  Covers counting words across styles, chips, lines, cells and languages without spaces, and the reading time.

- `tests/notes/page/note-section-bar.dom.test.tsx`
  Covers the heading pinned over the text: which one, when the next pushes it out, and that it goes past the end of the note.

- `tests/notes/page/note-foot.dom.test.tsx`
  Covers what stands under a note: notes that link here with the words around the link, items from other apps, a long list folded, the graph read only when close to view, files added, opened and deleted (the banner goes with its file; an image in the text is left to the text), and the log.

- `tests/notes/page/notes-list.dom.test.tsx`
  Covers the list of notes: the tag strip with true counts, narrowing to a tag and letting go, and the layout switch being remembered and sitting on the first group's heading. Neither group is drawn until both are read, and then without an entrance of its own.
- `tests/notes/page/note-page-properties.dom.test.tsx`
  Covers the properties on a note: how each kind reads, typing in place, an emptied number, removing with Undo, adding from the Properties dialog, and a read-only note.
- `tests/notes/manage-properties.dom.test.tsx`
  Covers the Properties sheet: how many notes have each one (the real SQL), adding, a name that is taken, renaming, options, and what the delete question says.

- `tests/notes/page/page-search-popup.dom.test.tsx`
  Covers the popup that finds a note or starts one: the matches first when finding, creating first when asked for a new note, and starting without a title.

- `tests/notes/page-properties.test.ts`
  Covers edits to a page's properties, which share one JSON column: quick edits all kept, a change from another device kept, and only the named key removed.

- `tests/notes/page/notes-layout.dom.test.tsx`
  Covers the pages panel staying hidden once hidden, and a broken stored setting reading as shown.

- `tests/notes/page/notes-workspace.dom.test.tsx`
  Covers deleting an open note: the question deletes the note it was asked about, and is dropped when another note opens behind it.

- `tests/notes/page/edge-swipe.dom.test.tsx`
  Covers a swipe from the screen's edge being answered on the page, but not on a graph or inside a sheet.

- `tests/notes/page/graph-canvas.dom.test.tsx`
  Covers the graph under a finger and a mouse: a tap near a node, what lights up, pan, pinch, drag, opening a cluster, going to a found item, coming back to the same view, and a small graph letting go when the page scrolls.

- `tests/notes/page/graph-view.dom.test.tsx`
  Covers the graph screen: the card and its Open, finding items in clusters too, hiding an app, and the empty texts.

- `tests/notes/graph-picture.test.ts`
  Covers fitting the graph to the screen, which names are drawn, and the order of finds.

- `tests/notes/page/notes-navigation.dom.test.tsx`
  Covers `useNotesNavigation`: the trail growing page by page, stepping back along it, following the browser's back button, and lasting through a reload but not into another visit.

- `tests/notes/page/menu-position.dom.test.ts`
  Covers `placeMenu` and `menuBounds`: an editor menu opens under the caret when it fits, over it when a bar or keyboard is in the way, on the roomier side with its height cut when neither fits, and always between the screen's edges; `AnchoredMenu` keeps to its height limit.

- `tests/notes/page/graph-controls.dom.test.tsx`
  Covers the graph's controls on a desktop's row and in a phone's sheet, and the way back out of an open cluster.

- `tests/notes/graph.test.ts`
  Covers the pure graph helpers (`src/lib/notes/graph.ts`) behind the universal one-node-per-item graph view: `buildGraph` building an undirected, deduped, weighted node graph from resolved entity→entity edges (self-links and edges to unknown nodes dropped; degree computed; `kind` carried onto nodes), `neighborhood` BFS to a depth, and `isOrphan`.

## Current Links Suites

- `tests/links/resolve.test.ts`
  Covers turning an edge endpoint back into the thing it points at (`classifyEntityRow`): a block on a note page collapsing to the note, a journal page reading as a **day** rather than a note (the mislabelling that kept Tracker out of the graph), tasks, and a soft-deleted row resolving to nothing so trashed things leave backlinks while their edges survive.

- `tests/links/tokens.test.ts`
  Covers the cross-app reference token grammar (`src/lib/links/tokens.ts`): parsing bare `[[Title]]` and id-bound `[[label|kind:id]]` tokens (including `day`, whose kind had to reach the regex's kind list and not just the type), `stripRefs` reducing tokens to labels, and `formatRefToken`/`normalizeRefLabel` round-tripping (including stripping grammar characters from labels).

- `tests/links/entity-ref-chip.dom.test.tsx`
  Covers the inline chip opening on a click and on Enter, and on no other key.

- `tests/links/entity-popup.dom.test.tsx`
  Covers `EntityPopup`: it closes when its item is deleted or the route changes, stays open while loading or when one item is swapped for another, names what it shows, and closes from its own button.

- `tests/links/entity-row.dom.test.tsx`
  Covers `EntityRow` (opening like a chip, or as a link when the kind has a page; the kind's own icon; finished items struck through) and `EntityList` holding rows in one card, each in its own app's accent.

## Single-Document Editor Suites (`tests/notes/editor/`)

- `block-document.test.ts` — assemble rows → one doc / decompose doc → rows round-trips (ids, order, nesting), query round-trip, and legacy `taskList` → task-block migration (flat + nested).
- `block-schema.dom.test.ts` / `extensions.dom.test.ts` — the `block` schema + regrouped content nodes form a valid schema and round-trip content in a live editor.
- `block-id-plugin.test.ts` — stable block-id assignment + duplicate-id dedup on split/paste.
- `block-diff.test.ts` — churn-minimal rank/write diff (net-zero when nothing changed).
- `block-persister.test.ts` / `block-persister.dom.test.ts` — hydrate/flush/decompose + remote reconcile.
- `ink.dom.test.ts` — colored words, highlights and callouts: to a row and back unchanged, read by a schema that knows neither, made and changed from the menus, in and out as Markdown, and every color readable in both themes.
- `block-style-menu.dom.test.tsx` — the Style entry: shows what the block has, a color and a callout replace each other, None clears either, and a to-do gets the colors only.
- `link-menu.dom.test.tsx` — the bar by a link (edit, unlink, only open and copy when locked), a link card's menu, and that a finger on a card never brings up the keyboard.
- `block-commands.dom.test.ts` — native Enter/Backspace/Delete/Tab/indent/outdent/move across every block type (paragraph, heading, task, quote, code, divider, multi-item), incl. undo, typing under a selected block, and chips never being selectable.
- `block-normalize.dom.test.ts` — the one-content-node-per-block invariant (splits accidental "frankenblocks").
- `slash-single.dom.test.ts` — slash detection (a line's start or after a space, never in a path or code) + apply: conversions that keep the line's words, dates inside it, and tables and dividers below it.
- `task-shortcut.dom.test.ts` — the `[]`/`[x]` markdown checkbox input rule converts a paragraph into a task block.
- `markdown-block-shortcuts.dom.test.ts` — the divider (`---`), image (`![]()`), and block-color (`!blue`/`!none`) input rules, driven through a live editor.
- `paste.dom.test.ts` — external multi-paragraph paste becomes well-formed blocks; copied blocks get fresh ids.
- `note-tools.dom.test.ts` — the phone's tools: add block, link, and checklist each put the document in the state their menu watches for, at the caret or at the note's end when there never was one, and leave code alone.
- `note-view.dom.test.ts` — what the note page adds: the kind each block is spaced by, folding (what a heading and a parent hide, nothing saved, opening for the caret), find (case, accents, styled words, chips, going round), the lock refusing edits but not another device's, and how a task in a note is stored.
- `task-embed.dom.test.tsx` — a task shown in a note: its card gets the subtasks and tags, one that is gone, and choosing or making the task.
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
- `tag-mapping.test.ts` — case collapsing (`#Notion`/`#notion`), a value that is also a page defaulting to tag *and* link, new names hyphenated, and `#hashtags` becoming tags from two notes on.
- `title-allocator.test.ts` — basename titles (a Logseq link targets the basename), `___` → `/`, percent-decoding, and collisions against both existing pages and earlier files in the same batch.
- `scan-import.test.ts` — every per-file status, journal files known by their day, Logseq's own copies left out, and each `banner::` resolved up front.
- `undo-import.test.ts` — rebuilding the last import from what each page stores.
- `run-import.test.ts` — the invariants that fail silently: files written in groups, and again one by one when a group fails, one batch id across every page in a run, a bad file not taking the others down, real block ids, document order and nesting, `properties.kind` staying absent, images stored against their own block (from the folder, or downloaded through the proxy when asked — with the hotlink kept when a download fails), stored images discarded when the page write fails, and banners arriving as banners — stored against the page with their crop in `properties`, downloaded only when remote downloading is on, and never recorded when the vault no longer holds the file.
- `round-trip.test.ts` — a vault in and out over real SQL: links, the journal, stopping, importing twice, undo.
- `unzip.test.ts` — zips from different tools giving the paths a folder pick does, and plain errors.
- `import-summary.test.ts` — what the import says before it starts.
- `import-dialog.dom.test.tsx` — the steps, leaving files out, going back, undo.

## Current Shared Suites

- `tests/shared/ranked-order.test.ts`
  Covers LexoRank ordering helpers for between-rank insertion, start/end ranks, and edge cases.

- `tests/notes/notes-list-ahead.dom.test.tsx`
  Covers the first visit to the list of notes: every query it draws from is among those read ahead, and nothing is kept while there are no notes.

- `tests/shared/use-cached-query.dom.test.tsx`
  Covers the remembered-results cache behind screen-level lists: a first visit has nothing to show, what was read ahead shows on the first frame, a
  second paints the previous rows before the query returns, a real result always wins over a
  remembered one, cached rows are ready even while the live query is fetching, a settled empty result is remembered as empty, and rows never cross between
  queries or between different parameters.

- `tests/shared/debounced-update.test.ts`
  Covers debounced field updates and execute batching, including per-`table:id` keying, flush ordering, and JSON edits still saved when the fields beside them fail.

- `tests/shared/precache-guard.test.ts`
  Covers what the service worker may keep and what the sign-in check sees: the precache plugin keeps an ordinary response and refuses one that arrived by redirect (or an error, or nothing), and the proxy matcher lets every static file through without a session while still checking every page and API route.

- `tests/shared/trash.test.ts`
  Covers the shared soft-delete layer: the marker each kind flips (and the `updated_at` bump the search reconciler needs), the occurrence cascade both ways, `purgeEntity` delegating to each app's hard delete plus a task's subtask fan-out, and the bulk `purgeEntities`/`restoreEntities` the Trash page's Delete all / selection actions run.

- `tests/shared/trash-page.dom.test.tsx`
  Covers the Trash page: items grouped by age in their app's color, restoring one at once, asking before deleting one, the selection or everything, acting on only the ticked ones, and a delete taking only what its question counted, once.

- `tests/shared/offline-shells.test.ts`
  Covers `offlineShellFor`: which precached page stands in for a note, day, event or tag never opened on this device, which paths have none, and every stand-in being in the precache list.

- `tests/shared/app-update-watcher.dom.test.tsx`
  Covers the "new version" toast: up for twenty seconds, asked again later, never two at once, and reloading when told to.

- `tests/shared/logs-section.dom.test.tsx`
  Covers Logs in Settings: nothing kept until it is on, the choice remembered, only the newest held, and all of it dropped when switched off.

- `tests/shared/settings-dialog.dom.test.tsx`
  Covers every Settings group: the moving background, theme and font, notifications (and why they can't be turned on), the update check, undoing an import only when there was one, adding the starter set, listing refused changes only when there are some, the reset asking first, signing out, and Settings closing before it opens the importer or the trash.

- `tests/shared/new-item-param.dom.test.tsx`
  Covers `?new=1` opening a new item once for each arrival, also when the page stays open, and leaving the address.

- `tests/shared/quick-capture.dom.test.tsx`
  Covers one-step capture: the type is guessed until you pick one, words can't be saved as a link, Ctrl+Enter saves, "Add details" carries the text and type over, changing the type there moves the words to its main field, a failed save says so, opening the saved item closes the sheet, and text left when the app ended is there again.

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
  Covers the universal-capture classifier (`src/lib/shared/capture.ts`): `detectPlatform` host recognition (YouTube/Instagram/X/Reddit/GitHub, null otherwise), `looksLikeQuote`, and `classifyShare` picking the smart default target (URL → bookmark + platform, short text → quote, prose → note, empty → note; URL-in-text extraction). Also `captureFields` / `fitCaptureFields` (the words around a link become its note, a task gets its title from the text, a link is never titled with its own address) and the one field each target needs before it can be saved.

- `tests/shared/share-out.test.ts`
  Covers what a shared quote and bookmark read like.

- `tests/shared/capture-flow.test.ts`
  Covers the capture write path below the UI (`src/lib/shared/capture-actions.ts`): a share payload read from search params, classified, projected onto each target by `buildCaptureInput` (and the fields each target drops), persisted by `saveCapture` with that app's spelling — a URL is a bookmark's address, a quote's source, a task's link, and a line of a note — the bookmark metadata refetch choosing `setTitle` from whether a title was given, and the deep link each result returns.

- `tests/shared/capture-input.test.ts`
  Pins which fields each target keeps (`buildCaptureInput`). The triage backs every target with one field set, so this is where a value the user filled gets silently dropped — the one url has to reach a bookmark as its address, a task as its link, a quote as its source, and a note as a line of its text.

- `tests/shared/flush-on-hide.dom.test.tsx`
  Covers unsaved work when the app goes away: saved when it is put in the background, and saved with the browser asking first when a tab closes, for fields and note text alike. A phone also commits the title being typed; a desktop keeps its caret.

- `tests/shared/capture-tags.dom.test.tsx`
  Covers a picked tag in the capture form showing as plain text, since following it would lose the capture.

- `tests/shared/accent-contrast.test.ts`
  Reads each `data-app` accent out of `globals.css` and checks that it has a light and a dark form, each with at least 4.5:1 contrast on its tint and under a button's label.

- `tests/shared/alert-dialog.dom.test.tsx`
  Covers a question taking one answer: a second press while it fades out does nothing.

## Current Quotes Suites

- `tests/quotes/daily.test.ts`
  Covers `pickDailyQuote` (`src/lib/quotes/daily.ts`): empty → null, single-quote stability, determinism within a local day, advancing across days, favorites-weighted bias, and the no-favorites fallback.

- `tests/quotes/quotes.test.ts`
  Covers `parseQuoteContent` (`src/lib/quotes/quotes.ts`): full round-trip, per-field defaults, quotes stored before the `link` field existed, non-string link rejection, malformed JSON, and `addedAt` surviving a read — the writers pass the parsed content straight back, so a field dropped here is erased by the next edit.

- `tests/quotes/collections-ui.dom.test.tsx`
  Covers the Quotes and Bookmarks pages: the panel at the top with the daily pick and the phone's title row in it, "Show another", the title in the bar when there is nothing saved, and the bookmarks field searching as you type and turning into an add field for a link. Also the add dialogs writing nothing until saved, a quote's text size by its length, a bookmark's note showing only when it has one, and the list and tile views: remembered, opening the page, and editing from the menu, with an edit kept when its card closes before it saves.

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

- `tests/events/materialize.test.ts`
  Covers a finished scheduled task being logged at the time it was completed, or last edited when that is unknown.

- `tests/events/recall.test.ts`
  Covers `src/lib/events/recall.ts`: `describeGap` choosing days, weeks, months or years, `dueStatus` putting late ahead of any date, and `countByMonth` across a year's end, keeping things apart and using each entry's own local month.

- `tests/events/events-ui.dom.test.tsx`
  Covers the Events screens: the filters and timeline, a card logging onto the thing its event tracks, making a task, pausing, the detail page for an event and for another app's item, Undo on a deleted entry, a new event made only once it is named, with how it repeats, its place and its link, the year's heatmap, Undo on a removed schedule, and an entry with no date staying without one until one is picked.

## Current Search Suites

- `tests/search/derive-text.test.ts`
  Covers the per-kind text derivation (`src/lib/search/derive-text.ts`): task ref-stripping + tags/link aux, note-page title + aggregated body, bookmark host fallback + url/host/tags aux, quote text/author, event title/tags, and occurrence subject + action/place/note extraction.

- `tests/search/match-query.test.ts`
  Covers the pure query layer (`src/lib/search/match-query.ts`): `toMatchQuery` prefixing + operator stripping, `escapeLike`, the highlight marker helpers (`toHighlightSegments`/`stripHighlight`/`markLike`), `parseSearchQuery` (`kind:` filters incl. aliases, `"exact phrases"`, unknown-kind passthrough), `buildMatch` (phrase adjacency + term prefixing), and the fuzzy matcher (`levenshtein`, `fuzzyThreshold`, `fuzzyMatchTitle` with prefix-as-exact and threshold rejection).

- `tests/search/reconcile.test.ts`
  A row changed while the index catches up is indexed the next time.

- `tests/search/tag-rename.test.ts`
  Covers a tag rename reaching the index: the items that carry the tag are read again, and no others.

- `tests/search/journal-search.test.ts`
  Covers journal entries in the index, on real SQLite: found by their words and not by weekday, named by their date, the `kind:journal` filter, no row for an empty day, and an emptied entry leaving.

- `tests/search/palette.dom.test.tsx`
  Covers the search screen: a journal entry opening its day, going to every place, a pill browsing one app, the pill and a typed `kind:` token being the same filter, tag completion, tasks opening over the page and notes as their page, capture, and the arrow and Enter keys.

## Current Tags Suites

- `tests/tags/entity-tags.test.ts`
  Covers `setEntityTags` and `deleteEntityTags`: rows added and removed to match the new set, stable ids, and the owning row touched once per change so search reads it again.

- `tests/tags/manage-tags.test.ts`
  Covers renaming, recoloring and deleting a tag on a real SQLite, and `restoreDeletedTag` putting the tag and every link back under the same ids.

- `tests/tags/create-tag.test.ts`
  Covers `createTag` having written the row by the time it returns its id.

- `tests/tags/tagged-items.test.ts`
  Covers the SQL behind the tag pages on a real SQLite: counts by kind, what the trash or a missing item hides, narrowing to several tags and the tags on offer next, group limits and order, and each row's line of detail.

- `tests/tags/tags-surface.dom.test.tsx`
  Covers `/tags` and `/tags/<id>` over a real SQLite: the index, the groups, the kind and narrowing held in the address, tags that are gone, and the edit sheet (saving on blur and on Escape, a second tag with the same name, delete and Undo, and no step in the history for the tag that is gone).

- `tests/tags/tag-selector.dom.test.tsx`
  Covers the tag picker: counts, finding by name only, adding a new tag once, the limit, and being a popover on a desktop and a sheet on a phone.

- `tests/tags/selected-tag-pills.dom.test.tsx`
  Covers the pills, and where each leads: its tag's page, unless it sits in a compact row or inside another control.

## Current Tracker Suites

- `tests/tracker/day-keys.test.ts`
  Covers the tracker date-key helpers: `utcDateKey`/`localDateKey`/`utcDayBounds` formats, `recentNaiveWindow` (2-hour UTC-naive span, midnight crossing), `hourCellKey`, and `localDayBounds` — the real-instant window every non-tracker store uses, including the assertion that it differs from the tracker's by exactly the UTC offset (the off-by-a-day this split exists to prevent).

- `tests/tracker/day-summary.test.ts`
  Covers the per-day activity rollup shared by both year-grid popovers and the Day surface: one hour per filled cell, busiest activity first with name-order ties, colours carried through, an untracked day reading as empty, and a lookup spanning other days counting nothing.

- `tests/tracker/moods.test.ts`
  Covers the configurable mood-scale helpers (`src/lib/tracker/moods.ts`): `moodRange` (bounds + midpoint, empty fallback), `moodTier` (good/bad/neutral classified relative to the scale's range, for any scale length), and `moodByValue`.

- `tests/tracker/year-activity-grid.dom.test.tsx`
  Covers the year's Activity grid numbering every day, and every hour or every other one by the room it has.

- `tests/tracker/year-view-controls.dom.test.tsx`
  Covers the year views' controls: the flag's count and name, and Insights opening from both sizes' buttons.

- `tests/tracker/year-insights.test.ts`
  Covers the pure year rollups (`src/lib/tracker/year-insights.ts`): activity ranking + per-activity breakdown (monthly trend, weekday average, cadence, streak, peak month, recency) and the sleep-per-night rollup (by-month/weekday, avg, best/worst), UTC future-exclusion; mood average + coverage, monthly/weekday averages, per-mood-level breakdown (counts, streak, peak, recency), weekly-rhythm summary, local-date future-exclusion; empty/future-year cases.

- `tests/tracker/activity-categories.test.ts`
  Covers `categoryToProductivityBucket` (`src/lib/tracker/activities.ts`): productive→productive, rest/sleep→passive, neutral/unknown/missing→other; and that `DEFAULT_ACTIVITIES` have valid categories.

- `tests/tracker/starters.dom.test.tsx`
  Covers the ready-made activities and moods: nothing offered before the first sync, added only when asked, names and values in use skipped, and the offer staying away once declined.

- `tests/tracker/time-grid.dom.test.tsx`
  Covers `TimeGrid`: each day's name linking to that local day, painting by drag, tap and key (no skipped hours, the eraser, no brush leaving the page to scroll), the phone's week with one open day and every hour numbered, a swipe kept off the hours being painted, and the phone's single day at six hours to a row.

- `tests/tracker/week-swipe.dom.test.tsx`
  Covers a swipe on the week going on or back by one, and a scroll, a short drag, the brushes, a painted day, text being edited and a second finger being left alone.

- `tests/tracker/week-widgets.dom.test.tsx`
  Covers what is picked in the cards under the week: it follows the data, moves from day to day, closes on a press, and never leaves a card dimmed with nothing picked.

- `tests/tracker/hour-runs.test.ts`
  Covers `src/lib/tracker/hour-runs.ts`: joining neighbouring hours into blocks, the hours a fast drag skipped, whether a stroke fills or clears, and which hour is under a point.

- `tests/tracker/use-time-grid.dom.test.tsx`
  Covers what painting writes: every hour of a drag reaches the database, and a write is dropped only when a later one for the same hour overtook it. The saved row is read from the database, whatever the screen has loaded, so an hour or a day never gets two rows and a deleted one is added afresh. An hour undone on another day stays gone while that day loads.

- `tests/tracker/grid-history.dom.test.tsx`
  Covers undo and redo: a stroke is one step, moods and steps made elsewhere count, and the keys leave text fields alone.

- `tests/tracker/fill-year.test.ts`
  Fills a year on a real SQLite: the right days and hours, only empty ones, all or none, and undo taking back only what was added.

- `tests/tracker/pill-rows.test.ts`
  Covers `splitPillRows`: order kept, two rows balanced by width, a few items left on one row.

- `tests/tracker/week-navigator.dom.test.tsx`
  Covers stepping a week either way, and the week's dates across months and years.

- `tests/tracker/time-grid-skeleton.dom.test.tsx`
  Covers the phone week's skeleton: today's column is the wide one in the browser, and prerendered HTML picks none, so hydration moves nothing.

- `tests/tracker/productivity-ratio.dom.test.tsx`
  Covers the week's hours and productive share staying in the legend in the by-day view.

- `tests/tracker/manage-items-dialog.dom.test.tsx`
  Covers the activities and moods sheet: adding in the picked color, renaming in place, recoloring from the dot, and asking before a delete.

- `tests/tracker/highlight-pins.dom.test.tsx`
  Covers `YearHighlightPins`: each pin's point and leader, two lanes in a busy month, staying inside the card, and the height it asks the card to grow by.

## Current Dashboard Suites

- `tests/dashboard/day-ring.test.ts`
  Covers the ring's geometry (`src/lib/dashboard/day-ring.ts`): hours joined into arcs, noon on top and midnight at the bottom, a full-day arc, where "now" sits, and the ring's description in words.

- `tests/dashboard/hero-return.dom.test.tsx`
  Covers coming back to Dash later in the hour: the mood and nudge are known on the first render.

- `tests/dashboard/dash.dom.test.tsx`
  Covers the ring, hero, tracking and tasks sections: empty hours plain, and not called empty until they are known, the mood row asking about yesterday late at night and not repeating the nudge, what is due today listed and not counted as upcoming, and adding a task.

- `tests/dashboard/home.dom.test.tsx`
  Covers the dashboard page: its sections in order, the arrow that scrolls to them, one Settings dialog, capture from the phone's header, and `AppBootSkeleton` picking each route's skeleton.

- `tests/tracker/week-journal.dom.test.tsx`
  Covers the tracker's week journal: only days that have happened, each date a link to its day, the dot that marks a written one, and its editors built one at a time, before it is in view.

- `tests/motion/flourish.dom.test.ts`
  Covers the small movements that answer an action: a mark drawn around what was pressed, following it and cleared after, a different one for a tick, a star, a mood and an event, none for what is taken back, and none under reduced motion.

- `tests/motion/screen-transition.dom.test.tsx`
  Covers which screens fade and which come in from the right.

- `tests/dashboard/journal.dom.test.tsx`
  Covers the journal's week: open on today, days ahead shut, dots on written days, and highlights named.

- `tests/dashboard/hero-action.test.ts`
  Covers `chooseHeroAction`, the hero's next-best-action picker: time-of-day + data-driven selection across task/plan/track/journal/mood, eligibility gates, and the plan fallback.

## Current Highlights Suites

- `tests/highlights/year-page.dom.test.tsx`
  Covers `/year`: highlights under their months with a count, opening one to edit, stepping between years that have some, and offering the first one when there are none.

- `tests/highlights/pin-layout.test.ts`
  Covers `placePins` (`src/lib/highlights/pin-layout.ts`), the placement behind the year views' highlight pins: pins that already clear each other are left alone, a colliding pin moves by its own size plus a gap (down by default, up with `direction: -1`, alternately right and left with `axis: "x"`) and never on the other axis, every pin stays inside the container's width, pins are taken in vertical order so a later target can't displace an earlier one, a pin that can't clear within `maxSteps` overlaps rather than leaving its date, and each box's own fields come back with it.

- `tests/highlights/highlights.test.ts`
  Covers the registry's DB-free half (the suite stubs `@/lib/powersync/db`, `ensureSystemPage` and the auth helper, the same way the quotes suite does, so it runs without PowerSync): `parseHighlightContent` (every field, defaults for a row saved before a field existed, malformed JSON, a stored `color` field ignored, a blank emoji reading as none, a date-prefixed string taken at face value rather than shifted through the viewer's offset), `highlightDayKey` (a `Date` landing on the local day, a calendar day passing through, nothing usable returning empty), and `groupByYear` (newest year first, oldest day first inside a year, ties by title, undated rows dropped rather than invented into a year), `groupHighlightsForDays` (only the requested days, one bucket each, empty days absent), and `summarizeDayHighlights` (titles joined, the first highlight's icon and tags). Also the tag writes: stored on create under the highlight kind and skipped when there are none, replaced on update only when given, deduped and clamped to two, and dropped on delete.

## Current Day Suites

- `tests/day/day-surface.dom.test.tsx`
  Covers the day page: the arrows and calendar, each section in its own app's accent, highlight banners and their Undo, the hours' total and shares, due labels turning red only when late, a finished task shown once, painting hours, and the same date in earlier years.

- `tests/day/on-this-day.dom.test.ts`
  Covers what "On this day" finds, on real SQLite: journal, mood and highlights of the date in earlier years only, with empty years left out.

## Current Shell Suites

- `tests/shell/app-bar.dom.test.tsx`
  Covers the app links (only the current one named), the phone's bar swapping them for a screen's tools while keeping the way home, what hides for the keyboard, and the More menu's places and, at both sizes, Settings.

- `tests/shell/app-links.dom.test.tsx`
  Covers the app links: Dash is drawn like the other apps, an icon that gains its name once open.

- `tests/shell/sheet.dom.test.tsx`
  Covers a dialog as a bottom sheet: the handle closes it on a tap or a long drag, and a popup that anchors itself has none.

- `tests/shell/toast.dom.test.tsx`
  Covers toasts: the kind each reads as, the action running once, three at most, how long each stays, and the main button lifting clear.

- `tests/shell/system-bar-color.dom.test.tsx`
  Covers the status bar's colour: the page's, a panel's while it is on screen, and both following Dash's theme.

- `tests/shell/keyboard-inset.dom.test.tsx`
  Covers `KeyboardInset` measuring what the keyboard covers and ignoring a zoomed page; and, whether the page is covered or made shorter, saying a keyboard is up, scrolling the field above it, lending a short page the room, keeping the caret above a note's tools, and not taking a browser's own bar for one.

- `tests/shared/system-page-order.dom.test.tsx`
  Covers quotes and bookmarks being listed newest first, in the query that applies the limit.

- `tests/shell/sync-indicator.dom.test.tsx`
  Covers the word the sync status reads in a header for each state, and its name where only the dot fits.

- `tests/shell/login.dom.test.tsx`
  Covers signing in and going where you were headed, and a refusal being announced.

## Current Tasks Suites

- `tests/tasks/task-groups.test.ts`
  Covers the grouped list's query (`src/lib/tasks/task-groups.ts`) on a real SQLite, for each order that has headings and turned around: the local day as the boundary, empty groups left out, each group paged on its own with its full count, and the filters.

- `tests/tasks/due-date-info.test.ts`
  Covers `getDueDateInfo`: whole days whatever the hour, `when` for code to compare, and red only for what is late.

- `tests/tasks/undo-state.test.ts`
  Covers taking back a completed task (`src/lib/tasks/undo-state.ts`) on a real SQLite: the old rows return even over a write still waiting, the event log that completing added is removed, and so is the next task the scheduler made, unless it has been used.

- `tests/tasks/swipe-action.dom.test.tsx`
  Covers `useSwipeAction`: springing back when let go early, settling though another touch came first, no spring under reduced motion, no press on what lies under the finger, starting on a button but not a field, giving up on a second finger, and starting from a title only while it is not being edited.

- `tests/tasks/tasks-ui.dom.test.tsx`
  Covers the Tasks page and card: complete and Undo from the card, from the dashboard and by swipe, the trash toast, folded subtasks, the due-date groups, and a new task's draft, of which there is only ever one.

- `tests/tasks/task-sort.test.ts`
  Covers `buildTaskOrderBy` (`src/lib/tasks/tasks.ts`), the ORDER BY behind the list's order control: undated rows last when sorting by date, priority compared as a rank rather than text, newest-first for created, case-insensitive titles, each order turned around, and `id ASC` as the tail of every fragment — the list pages with `LIMIT`, so a non-total order would let "load more" skip or repeat a row. The priority rank is asserted value by value because it is derived from `PRIORITY_LEVELS` (the same list the dots render from), so a new level has to reach the CASE. Also `isTaskSort`, which keeps a stale or hostile `?sort=` value out of the SQL.

- `tests/tasks/create-task.test.ts`
  Covers `createTask` (`src/lib/tasks/create-task.ts`), the one create path behind the draft card, `/share`, universal capture, and event materialisation: the default row (`medium`, `pending`, NULL link and due date, equal created/updated), a caller-supplied id for idempotent reminders, priority/link/ISO-due-date passthrough, a whitespace link stored as NULL, and tag membership written only when tags were given.

- `tests/shared/calendar-presets.dom.test.tsx`
  Covers the quick-pick row baked into the shared `Calendar` (`src/components/ui/calendar.tsx`), which eight call sites get without asking: the three defaults on a single-date calendar, each label handing back the day it promises, `presets={false}` hiding the row, a caller's own list replacing the defaults, and Clear appearing only with `clearable` plus a selected date (and calling `onSelect(undefined)`).

## Usage

- `bun run test` — one-shot run of both layers: the node-based suites, then the jsdom integration suites.
- `bun run test:node` — only the node-based suites.
- `bun run test:dom` — only the jsdom-backed integration run. Uses `tests/setup/dom.ts` (via `setupFiles`) to stub `window.matchMedia`, `ResizeObserver`, `IntersectionObserver`, and `PointerEvent` (without it a fired pointer event loses its coordinates and every drag measures NaN), to stand in for React's `ViewTransition`, and to set `MotionGlobalConfig.skipAnimations` so Motion components mount and `AnimatePresence` exits resolve synchronously under jsdom.
- `bun run test:watch` — watch mode while developing.
- `bunx vitest run tests/notes` — focused node-based notes test run when working on notes behavior.
- `bunx vitest run --config vitest.dom.config.ts tests/notes/editor/block-commands.dom.test.ts` — focused DOM integration run for editor block-command behavior.

`bun test` is not that command. It starts Bun's built-in runner, which does not support the `vi.mock` hoisting or the jsdom environment these suites rely on, so it reports failures that do not happen under Vitest. `bunfig.toml` preloads `tests/setup/bun-runner-guard.ts` for `bun test` only, which stops it and prints the commands above; `bun run test` spawns Vitest and is unaffected.

Keep new tests close to the app area they protect, and move reusable builders or assertions into `tests/shared/` once they are used by more than one suite.