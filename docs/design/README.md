# Design reference

The boards Dash's look is built from: 22 phone screens, 7 desktop screens, 4 in light mode, and two sheets that apply to all of them. Open any file in a browser. They need no build and no server, only a connection for the fonts.

Everything in them is made up. The boards are still pictures in HTML: links between boards work, buttons do not.

## What wins

1. **The code, and [the project guide](../PROJECT_GUIDE.md#building-a-screen-that-fits).** The app is ahead of the boards in places, listed below.
2. **[Scheme](screens/Scheme.html) and [Parts](screens/Parts.html).** Colors, type, sizes, motion, and what each shared part is for.
3. **The board of the screen itself.**

Take the look from a board, never its data or its behavior. If a board leaves out a feature, a setting, a shortcut or an empty state the app has, keep it and style it to match.

## Boards

Phone boards are 390×844 and desktop boards 1440×900. Set the browser to that size to see one as drawn.

| Screen | Phone | Desktop | Light | Code |
| --- | --- | --- | --- | --- |
| Dash | [Main](screens/Main.html) | [DeskMain](screens/DeskMain.html) | [LightMain](screens/LightMain.html) | `src/components/dashboard/` |
| Tasks | [Tasks](screens/Tasks.html) | [DeskTasks](screens/DeskTasks.html) | [LightTasks](screens/LightTasks.html) | `src/components/tasks/` |
| Tracker, week | [Tracker](screens/Tracker.html) | [DeskTracker](screens/DeskTracker.html) | [LightTracker](screens/LightTracker.html) | `src/components/tracker/` |
| Tracker, activity | [TrackerActivity](screens/TrackerActivity.html) | | | `src/components/tracker/` |
| Tracker, mood | [TrackerMood](screens/TrackerMood.html) | | | `src/components/tracker/` |
| Notes list | [Notes](screens/Notes.html) | [DeskNotes](screens/DeskNotes.html) | | `src/components/notes/` |
| A note | [Note](screens/Note.html), [its end](screens/NoteEnd.html), [pages open](screens/NotePages.html) | [DeskNote](screens/DeskNote.html) | [LightNote](screens/LightNote.html) | `src/components/notes/page/` |
| Quotes | [Quotes](screens/Quotes.html) | [DeskQuotes](screens/DeskQuotes.html) | | `src/components/quotes/` |
| Bookmarks | [Bookmarks](screens/Bookmarks.html) | | | `src/components/bookmarks/` |
| Events | [Events](screens/Events.html) | | | `src/components/events/` |
| An event | [Event](screens/Event.html) | | | `src/components/events/` |
| Day | [Day](screens/Day.html) | | | `src/components/day/` |
| Year | [Year](screens/Year.html) | | | `src/app/year/page.tsx` |
| Tags | [Tags](screens/Tags.html) | | | `src/components/tags/` |
| A tag | [Tag](screens/Tag.html) | [DeskTag](screens/DeskTag.html) | | `src/components/tags/` |
| Graph | [Graph](screens/Graph.html) | | | `src/components/notes/graph/` |
| Search | [Search](screens/Search.html) | | | `src/components/command/` |
| Settings | [Settings](screens/Settings.html) | | | `src/components/SettingsDialog.tsx` |
| Trash | [Trash](screens/Trash.html) | | | `src/app/trash/page.tsx` |
| Toasts | [Toasts](screens/Toasts.html) | | | `src/components/toast/` |

A screen with no desktop board follows the phone-to-desktop table in [Parts](screens/Parts.html).

## Where the app differs

- **Dash on a desktop** is one page that scrolls, like the phone. Its cards are plain, and none shows until you scroll. The board has two panes and filled cards.
- **Dash's ring** leaves empty hours plain grey. Hatching marks missing data everywhere else.
- **Bookmarks** can show as cards, a list or tiles.
- **Journal** entries are yellow wherever they are written.
- **The desktop search field** becomes an icon when the header is tight.
- **Accents** are more saturated than the boards. `src/app/globals.css` holds the values in use.
- **Labels** are sentence case, with no letter spacing and no rule beside them.
- **Add forms** open on the item's color with its icon behind. No board shows them; see `FormHead` in `src/components/shell/`.

## Building a new screen

1. Read [Scheme](screens/Scheme.html), then the guide's [Building a screen that fits](../PROJECT_GUIDE.md#building-a-screen-that-fits).
2. Open the board nearest in kind: a list (Tasks, Events), a reading page (Note, Day), a hero over a collection (Quotes, Bookmarks), or a grid (Tracker, Year).
3. Build it from the shared parts. Read sizes and spacing off the board's inline styles, but take every color from a token.
4. Check it at 390, 768, 1024 and 1440 wide, in dark and light, with no data, with a lot, and while loading.
5. Compare it with the board side by side, and with the app's other screens in [`docs/screenshots/`](../screenshots/).

## Changing or adding a board

Edit the HTML by hand: each file stands alone, with inline styles and no script. For a new board, copy the nearest one, keep its size, use invented data only, and add it to the table above. When the app moves away from a board on purpose, add a line to "Where the app differs" instead of redrawing it.
