/** One thing to know: a few words, then what to do. */
interface GuideTip {
  name: string;
  text: string;
}

interface GuideSection {
  /** An app or a place, by its id. */
  id: string;
  title: string;
  about: string;
  /** How things get in, what to do with them, and what they work with, in that order. */
  tips: readonly GuideTip[];
}

/**
 * How Dash works, for the person using it. It is in the app, so it can be read with
 * no connection. When a feature here changes, change its words too.
 */
export const GUIDE: readonly GuideSection[] = [
  {
    id: "home",
    title: "Dash",
    about: "Where each day starts. The ring is today’s 24 hours, filled with what you logged.",
    tips: [
      { name: "Put anything in", text: "Press + and type or paste. A link becomes a bookmark, a line a quote, and anything longer a note, unless you pick another place." },
      { name: "Find anything", text: "Search looks in every task, note, bookmark, quote, event and journal entry. Type a date, such as “yesterday”, to open that day." },
      { name: "Shortcuts", text: "Ctrl K (⌘K) opens search and Ctrl I (⌘I) opens Capture, on any screen." },
      { name: "Scroll down", text: "Under the ring are a quote, a bookmark to revisit, today’s tasks, your hours and this week’s journal." },
    ],
  },
  {
    id: "tasks",
    title: "Tasks",
    about: "What you have to do, grouped by when it is due.",
    tips: [
      { name: "Add one", text: "Press New task. Give it a date, a priority, tags or subtasks if they help." },
      { name: "Finish it", text: "Press its circle, or swipe it right on a phone. Undo brings it back." },
      { name: "Use it elsewhere", text: "Type /task in a note to show a task there. An event can add one before it is due." },
    ],
  },
  {
    id: "tracker",
    title: "Tracker",
    about: "Where your hours go, and how your days feel.",
    tips: [
      { name: "Log your hours", text: "Pick an activity, then drag across the hours. Pick the eraser to clear some." },
      { name: "Rate a day", text: "Press a mood dot on Dash, on a day’s page or in the week." },
      { name: "Make it yours", text: "Add, rename and recolor activities and moods from the menu. Settings, under Data, has a ready-made set." },
      { name: "Look back", text: "Activity and Mood show a whole year on one page. Press a day to open it." },
    ],
  },
  {
    id: "notes",
    title: "Notes",
    about: "Anything longer than a line, from a shopping list to a trip plan.",
    tips: [
      { name: "Write one", text: "Press New note. Type / for checklists, tables, pictures, callouts and more." },
      { name: "Link things", text: "Type [[ to link a task, a bookmark, a day or another note. Both sides show the link, and Graph draws them all." },
      { name: "Keep order", text: "Use folders for where a note belongs, and tags for what it is about. In All folders, press Select to move or delete several at once." },
      { name: "Lock one", text: "A password encrypts a note’s text and pictures. Nobody can recover a forgotten password." },
      { name: "Bring your notes", text: "Coming from Logseq? Settings, under Data, imports your pages and journal, and can undo it." },
    ],
  },
  {
    id: "bookmarks",
    title: "Bookmarks",
    about: "Links to come back to. One you haven’t read returns each day.",
    tips: [
      { name: "Save a link", text: "Press New bookmark and paste it. The title and picture fill in by themselves." },
      { name: "Read it here", text: "Dash keeps the page’s text, to read and search with no connection." },
      { name: "Clear a long list", text: "Press Sort to go one at a time: right to keep, left to drop." },
      { name: "Use it elsewhere", text: "Select a line in an article to save it as a quote. Type /embed in a note to show a bookmark there." },
    ],
  },
  {
    id: "quotes",
    title: "Quotes",
    about: "Lines worth remembering. One returns each day.",
    tips: [
      { name: "Keep a line", text: "Press New quote, or save one from an article you are reading." },
      { name: "See it daily", text: "The quote of the day shows on Dash and at the top of Quotes." },
    ],
  },
  {
    id: "events",
    title: "Events",
    about: "Things that happen again and again: a haircut, a filter, a call home.",
    tips: [
      { name: "Log it", text: "Make an event once, then press Log each time it happens. Dash works out how often it does." },
      { name: "Give it a schedule", text: "Dash then adds a task before each one is due, with the reminders you choose, and logs the event when you finish the task." },
      { name: "Measure it", text: "Give it a unit, such as ₹ or km, and each entry can hold an amount. You see the total and the average." },
      { name: "See what is next", text: "Upcoming lists them by date. Skip a round when you don’t need it." },
    ],
  },
  {
    id: "day",
    title: "Days and the year",
    about: "Every date is a page, with what you did, wrote and saved that day.",
    tips: [
      { name: "Open a day", text: "Press the date on Dash for today, or any day in Tracker." },
      { name: "Write a journal", text: "Each day has an entry. It also shows on Dash and under your week in Tracker." },
      { name: "Mark a highlight", text: "Flag a day worth remembering. Year lists them all, month by month." },
      { name: "Look back", text: "A day also shows the same date in earlier years." },
    ],
  },
  {
    id: "tags",
    title: "Tags",
    about: "One set of tags for tasks, notes, bookmarks, events and days.",
    tips: [
      { name: "Add one", text: "Press the tag icon on any item, then pick a tag or type a new one." },
      { name: "See it all together", text: "Open a tag to see everything that has it. Add a second to narrow the list." },
    ],
  },
  {
    id: "graph",
    title: "Graph",
    about: "A map of everything you have linked.",
    tips: [
      { name: "Make a link", text: "Type [[ in a note, a task or any other item, and pick what it goes with. Both sides show it." },
      { name: "Look around", text: "Press an item to see what it is linked to, and open it from its card." },
    ],
  },
  {
    id: "trash",
    title: "Keeping it safe",
    about: "Deleting asks nothing, because you can take it back.",
    tips: [
      { name: "Remove the examples", text: "Settings, under Data, deletes everything the starter set added, in one go." },
      { name: "Undo", text: "A deleted item waits in the Trash until you restore it or delete it for good." },
      { name: "On every device", text: "Dash works with no connection and syncs when it has one." },
    ],
  },
];
