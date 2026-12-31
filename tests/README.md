# Tests

Vitest suites and their helpers. Test names are written as sentences, so open a file to see what it covers. This page says how to run them and where things are.

## Running them

| Command | Runs |
| --- | --- |
| `bun run test` | Everything: the node suites, then the DOM suites |
| `bun run test:node` | Node suites only (`*.test.ts`) |
| `bun run test:dom` | DOM suites only (`*.dom.test.ts` and `*.dom.test.tsx`, in jsdom) |
| `bun run test:watch` | Node suites, again on each change |
| `bunx vitest run tests/tags` | One folder or file of the node suites |
| `bunx vitest run --config vitest.dom.config.ts tests/shell` | One folder or file of the DOM suites |

Don't run `bun test`. It starts Bun's own runner, which has neither the `vi.mock` hoisting nor the jsdom setup these suites need, so it would report failures that aren't real. `bunfig.toml` loads `tests/setup/bun-runner-guard.ts` to stop it.

## Where to look

| Folder | Covers |
| --- | --- |
| `bookmarks/` | Link details fetched from a site, the read state, the saved link's shape |
| `dashboard/` | The day ring, the sections, the suggestion for what to do next |
| `day/` | The Day page and earlier years on the same date |
| `encryption/` | Encryption, keys and the open session, with nothing about notes |
| `events/` | Schedules, logging, tasks made ahead of an event, the event screens |
| `highlights/` | Highlights, the Year page, pin placement |
| `links/` | `[[ ]]` references, backlinks, shared rows, the graph's data |
| `motion/` | The change of screen and the small marks drawn when something is done |
| `notes/` | The rest of notes: content, folders, properties, pictures, the note screen |
| `notes/editor/` | The block editor: typing, pasting, blocks, menus, saving |
| `notes/import/` | The Logseq import, from reading files to undoing it |
| `notes/locked/` | Notes locked with a password, and what is left of their text |
| `notes/page/` | The notes list, the parts of an open note, the graph's screen |
| `powersync/` | Uploads: their order, what the server refuses, tables it lacks |
| `quotes/` | Quotes, and the parts Quotes and Bookmarks share |
| `search/` | What is indexed, how a search is read, filters, history search |
| `shared/` | Code every app uses: capture, settings, trash, dates, colors, saving |
| `shell/` | App bar, menus, sheets, toasts, the keyboard, sign-in |
| `storage/` | Files: paths, sizes, previews, pictures from other sites, and what the sweep may delete |
| `tags/` | Tag membership, editing tags, the tag pages |
| `tasks/` | The list, cards, sorting, swiping, creating, undo |
| `tracker/` | The hour grid, week and year views, moods, activities, date keys |
| `web-fetch/` | Reading other sites: whole pages, and the server route that passes them on |
| `setup/` | What runs before the suites. No tests |

## Helpers

- `tags/sqlite.helpers.ts` opens a real SQLite in memory with every table in `AppSchema`. Use it for any suite about SQL.
- `notes/locked/locked.helpers.ts` holds a device's database and files, and can stand in for a second device.
- `shared/ranked-order.helpers.ts` and `shared/tree.helpers.ts` check sort ranks and block trees.
- `setup/dom.ts` gives jsdom what it lacks: `matchMedia`, the observers and `PointerEvent`. It also turns animations off, so an element that leaves is gone at once.

## Adding one

- Put it in the folder of the code it protects. Name it `*.dom.test.tsx` if it needs a page.
- See it fail first. A test that passes with the code broken proves nothing.
- Import fixtures come from a real vault, because real files hold the shapes that break a parser. Keep new ones like that, with private text taken out.
- Uploads send a table no list names last. When a new table is one that others point at, add it to the order in `src/lib/powersync/upload-helpers.ts`.
