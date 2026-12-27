/**
 * `cell` is a fill with a label on it, so it is dark enough for white text; `day` is
 * a year calendar's circle, which has none.
 */
export const ITEM_COLOR_PALETTE = {
  amber: {
    dot: "bg-amber-400", hex: "#fbbf24",
    tag: "bg-amber-100 text-amber-700 dark:bg-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700",
    cell: "bg-amber-700 text-white",
    day: "bg-amber-400/80 dark:bg-amber-600/70",
  },
  orange: {
    dot: "bg-orange-400", hex: "#fb923c",
    tag: "bg-orange-100 text-orange-700 dark:bg-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-700",
    cell: "bg-orange-700 text-white",
    day: "bg-orange-400/80 dark:bg-orange-600/70",
  },
  yellow: {
    dot: "bg-yellow-400", hex: "#facc15",
    tag: "bg-yellow-100 text-yellow-700 dark:bg-yellow-800 dark:text-yellow-200 border border-yellow-200 dark:border-yellow-700",
    cell: "bg-yellow-700 text-white",
    day: "bg-yellow-300/80 dark:bg-yellow-700/70",
  },
  lime: {
    dot: "bg-lime-400", hex: "#a3e635",
    tag: "bg-lime-100 text-lime-700 dark:bg-lime-800 dark:text-lime-200 border border-lime-200 dark:border-lime-700",
    cell: "bg-lime-700 text-white",
    day: "bg-lime-200/80 dark:bg-lime-400/50",
  },
  olive: {
    dot: "bg-green-700", hex: "#15803d",
    tag: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border border-green-300 dark:border-green-700",
    cell: "bg-green-800 text-white",
    day: "bg-green-700 dark:bg-green-800/70",
  },
  green: {
    dot: "bg-green-400", hex: "#4ade80",
    tag: "bg-green-100 text-green-700 dark:bg-green-800 dark:text-green-200 border border-green-200 dark:border-green-700",
    cell: "bg-green-700 text-white",
    day: "bg-green-300/80 dark:bg-green-700/70",
  },
  emerald: {
    dot: "bg-emerald-400", hex: "#34d399",
    tag: "bg-emerald-100 text-emerald-700 dark:bg-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700",
    cell: "bg-emerald-700 text-white",
    day: "bg-emerald-500/80 dark:bg-emerald-600/70",
  },
  teal: {
    dot: "bg-teal-400", hex: "#2dd4bf",
    tag: "bg-teal-100 text-teal-700 dark:bg-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-700",
    cell: "bg-teal-700 text-white",
    day: "bg-teal-400/80 dark:bg-teal-600/70",
  },
  cyan: {
    dot: "bg-cyan-400", hex: "#22d3ee",
    tag: "bg-cyan-100 text-cyan-700 dark:bg-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-700",
    cell: "bg-cyan-700 text-white",
    day: "bg-cyan-300/80 dark:bg-cyan-700/70",
  },
  sky: {
    dot: "bg-sky-400", hex: "#38bdf8",
    tag: "bg-sky-100 text-sky-700 dark:bg-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-700",
    cell: "bg-sky-700 text-white",
    day: "bg-sky-400/80 dark:bg-sky-600/70",
  },
  blue: {
    dot: "bg-blue-500", hex: "#3b82f6",
    tag: "bg-blue-100 text-blue-700 dark:bg-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-700",
    cell: "bg-blue-700 text-white",
    day: "bg-blue-500/80 dark:bg-blue-600/70",
  },
  indigo: {
    dot: "bg-indigo-400", hex: "#818cf8",
    tag: "bg-indigo-100 text-indigo-700 dark:bg-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700",
    cell: "bg-indigo-600 text-white",
    day: "bg-indigo-400/80 dark:bg-indigo-600/70",
  },
  violet: {
    dot: "bg-violet-400", hex: "#a78bfa",
    tag: "bg-violet-100 text-violet-700 dark:bg-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-700",
    cell: "bg-violet-700 text-white",
    day: "bg-violet-300/80 dark:bg-violet-500/70",
  },
  purple: {
    dot: "bg-purple-600", hex: "#7c3aed",
    tag: "bg-purple-100 text-purple-700 dark:bg-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-700",
    cell: "bg-purple-700 text-white",
    day: "bg-purple-600 dark:bg-purple-700/70",
  },
  fuchsia: {
    dot: "bg-fuchsia-400", hex: "#e879f9",
    tag: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-800 dark:text-fuchsia-200 border border-fuchsia-200 dark:border-fuchsia-700",
    cell: "bg-fuchsia-700 text-white",
    day: "bg-fuchsia-400/80 dark:bg-fuchsia-600/70",
  },
  pink: {
    dot: "bg-pink-400", hex: "#f472b6",
    tag: "bg-pink-100 text-pink-700 dark:bg-pink-800 dark:text-pink-200 border border-pink-200 dark:border-pink-700",
    cell: "bg-pink-700 text-white",
    day: "bg-pink-400/80 dark:bg-pink-500/70",
  },
  blush: {
    dot: "bg-pink-200", hex: "#fbcfe8",
    tag: "bg-pink-50 text-pink-700 dark:bg-pink-900 dark:text-pink-200 border border-pink-200 dark:border-pink-700",
    cell: "bg-[#9d4661] text-white",
    day: "bg-pink-200/80 dark:bg-pink-300/50",
  },
  rose: {
    dot: "bg-rose-400", hex: "#fb7185",
    tag: "bg-rose-100 text-rose-700 dark:bg-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-700",
    cell: "bg-rose-700 text-white",
    day: "bg-rose-400/80 dark:bg-rose-600/70",
  },
  red: {
    dot: "bg-red-500", hex: "#ef4444",
    tag: "bg-red-100 text-red-700 dark:bg-red-800 dark:text-red-200 border border-red-200 dark:border-red-700",
    cell: "bg-red-700 text-white",
    day: "bg-red-400/80 dark:bg-red-600/70",
  },
  slate: {
    dot: "bg-slate-600", hex: "#475569",
    tag: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
    cell: "bg-slate-600 text-white",
    day: "bg-slate-600 dark:bg-slate-700/70",
  },
  zinc: {
    dot: "bg-zinc-500", hex: "#71717a",
    tag: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700",
    cell: "bg-zinc-600 text-white",
    day: "bg-zinc-700 dark:bg-zinc-700/70",
  },
  stone: {
    dot: "bg-stone-500", hex: "#78716c",
    tag: "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700",
    cell: "bg-stone-600 text-white",
    day: "bg-stone-700 dark:bg-stone-700/70",
  },
  gray: {
    dot: "bg-gray-500", hex: "#6b7280",
    tag: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700",
    cell: "bg-gray-600 text-white",
    day: "bg-gray-700 dark:bg-gray-700/70",
  },
} as const;

export type ItemColor = keyof typeof ITEM_COLOR_PALETTE;
export const ITEM_COLORS = Object.keys(ITEM_COLOR_PALETTE) as ItemColor[];

export function itemColor(color: string | null | undefined) {
  return color && Object.hasOwn(ITEM_COLOR_PALETTE, color)
    ? ITEM_COLOR_PALETTE[color as ItemColor]
    : ITEM_COLOR_PALETTE.slate;
}

/** The same fill as `cell`, as a CSS colour, for shapes a background class can't reach (SVG). */
export function itemFill(color: string | null | undefined): string {
  const fill = itemColor(color).cell.split(" ")[0].slice("bg-".length);
  return fill.startsWith("[") ? fill.slice(1, -1) : `var(--color-${fill})`;
}
