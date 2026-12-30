/**
 * `cell` is a fill with a label on it, so it is dark enough for white text; `day` is
 * a year calendar's circle, which has none.
 */
export const ITEM_COLOR_PALETTE = {
  amber: {
    dot: "bg-[#fbbf24]", hex: "#fbbf24",
    tag: "bg-amber-100 text-amber-700 dark:bg-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-700",
    cell: "bg-[#fbbf24] text-[#0c0c0f]",
  },
  orange: {
    dot: "bg-[#fb923c]", hex: "#fb923c",
    tag: "bg-orange-100 text-orange-700 dark:bg-orange-800 dark:text-orange-200 border border-orange-200 dark:border-orange-700",
    cell: "bg-[#fb923c] text-[#0c0c0f]",
  },
  peach: {
    dot: "bg-[#fed7aa]", hex: "#fed7aa",
    tag: "bg-orange-50 text-orange-700 dark:bg-orange-900 dark:text-orange-200 border border-orange-200 dark:border-orange-700",
    cell: "bg-[#fed7aa] text-[#0c0c0f]",
  },
  rust: {
    dot: "bg-[#c2410c]", hex: "#c2410c",
    tag: "bg-orange-200 text-orange-900 dark:bg-orange-950 dark:text-orange-200 border border-orange-300 dark:border-orange-800",
    cell: "bg-[#c2410c] text-white",
  },
  brown: {
    dot: "bg-[#92400e]", hex: "#92400e",
    tag: "bg-amber-200 text-amber-900 dark:bg-amber-950 dark:text-amber-200 border border-amber-300 dark:border-amber-800",
    cell: "bg-[#92400e] text-white",
  },
  yellow: {
    dot: "bg-[#facc15]", hex: "#facc15",
    tag: "bg-yellow-100 text-yellow-700 dark:bg-yellow-800 dark:text-yellow-200 border border-yellow-200 dark:border-yellow-700",
    cell: "bg-[#facc15] text-[#0c0c0f]",
  },
  mustard: {
    dot: "bg-[#a16207]", hex: "#a16207",
    tag: "bg-yellow-200 text-yellow-900 dark:bg-yellow-950 dark:text-yellow-200 border border-yellow-300 dark:border-yellow-800",
    cell: "bg-[#a16207] text-white",
  },
  lime: {
    dot: "bg-[#a3e635]", hex: "#a3e635",
    tag: "bg-lime-100 text-lime-700 dark:bg-lime-800 dark:text-lime-200 border border-lime-200 dark:border-lime-700",
    cell: "bg-[#a3e635] text-[#0c0c0f]",
  },
  olive: {
    dot: "bg-[#15803d]", hex: "#15803d",
    tag: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 border border-green-300 dark:border-green-700",
    cell: "bg-[#15803d] text-white",
  },
  green: {
    dot: "bg-[#4ade80]", hex: "#4ade80",
    tag: "bg-green-100 text-green-700 dark:bg-green-800 dark:text-green-200 border border-green-200 dark:border-green-700",
    cell: "bg-[#4ade80] text-[#0c0c0f]",
  },
  emerald: {
    dot: "bg-[#34d399]", hex: "#34d399",
    tag: "bg-emerald-100 text-emerald-700 dark:bg-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700",
    cell: "bg-[#34d399] text-[#0c0c0f]",
  },
  mint: {
    dot: "bg-[#a7f3d0]", hex: "#a7f3d0",
    tag: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-700",
    cell: "bg-[#a7f3d0] text-[#0c0c0f]",
  },
  teal: {
    dot: "bg-[#2dd4bf]", hex: "#2dd4bf",
    tag: "bg-teal-100 text-teal-700 dark:bg-teal-800 dark:text-teal-200 border border-teal-200 dark:border-teal-700",
    cell: "bg-[#2dd4bf] text-[#0c0c0f]",
  },
  cyan: {
    dot: "bg-[#22d3ee]", hex: "#22d3ee",
    tag: "bg-cyan-100 text-cyan-700 dark:bg-cyan-800 dark:text-cyan-200 border border-cyan-200 dark:border-cyan-700",
    cell: "bg-[#22d3ee] text-[#0c0c0f]",
  },
  sky: {
    dot: "bg-[#38bdf8]", hex: "#38bdf8",
    tag: "bg-sky-100 text-sky-700 dark:bg-sky-800 dark:text-sky-200 border border-sky-200 dark:border-sky-700",
    cell: "bg-[#38bdf8] text-[#0c0c0f]",
  },
  blue: {
    dot: "bg-[#3b82f6]", hex: "#3b82f6",
    tag: "bg-blue-100 text-blue-700 dark:bg-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-700",
    cell: "bg-[#3b82f6] text-[#0c0c0f]",
  },
  cobalt: {
    dot: "bg-[#1d4ed8]", hex: "#1d4ed8",
    tag: "bg-blue-200 text-blue-900 dark:bg-blue-950 dark:text-blue-200 border border-blue-300 dark:border-blue-800",
    cell: "bg-[#1d4ed8] text-white",
  },
  indigo: {
    dot: "bg-[#818cf8]", hex: "#818cf8",
    tag: "bg-indigo-100 text-indigo-700 dark:bg-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700",
    cell: "bg-[#818cf8] text-[#0c0c0f]",
  },
  violet: {
    dot: "bg-[#a78bfa]", hex: "#a78bfa",
    tag: "bg-violet-100 text-violet-700 dark:bg-violet-800 dark:text-violet-200 border border-violet-200 dark:border-violet-700",
    cell: "bg-[#a78bfa] text-[#0c0c0f]",
  },
  lavender: {
    dot: "bg-[#ddd6fe]", hex: "#ddd6fe",
    tag: "bg-violet-50 text-violet-700 dark:bg-violet-900 dark:text-violet-200 border border-violet-200 dark:border-violet-700",
    cell: "bg-[#ddd6fe] text-[#0c0c0f]",
  },
  purple: {
    dot: "bg-[#7c3aed]", hex: "#7c3aed",
    tag: "bg-purple-100 text-purple-700 dark:bg-purple-800 dark:text-purple-200 border border-purple-200 dark:border-purple-700",
    cell: "bg-[#7c3aed] text-white",
  },
  fuchsia: {
    dot: "bg-[#e879f9]", hex: "#e879f9",
    tag: "bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-800 dark:text-fuchsia-200 border border-fuchsia-200 dark:border-fuchsia-700",
    cell: "bg-[#e879f9] text-[#0c0c0f]",
  },
  plum: {
    dot: "bg-[#a21caf]", hex: "#a21caf",
    tag: "bg-fuchsia-200 text-fuchsia-900 dark:bg-fuchsia-950 dark:text-fuchsia-200 border border-fuchsia-300 dark:border-fuchsia-800",
    cell: "bg-[#a21caf] text-white",
  },
  pink: {
    dot: "bg-[#f472b6]", hex: "#f472b6",
    tag: "bg-pink-100 text-pink-700 dark:bg-pink-800 dark:text-pink-200 border border-pink-200 dark:border-pink-700",
    cell: "bg-[#f472b6] text-[#0c0c0f]",
  },
  blush: {
    dot: "bg-[#fbcfe8]", hex: "#fbcfe8",
    tag: "bg-pink-50 text-pink-700 dark:bg-pink-900 dark:text-pink-200 border border-pink-200 dark:border-pink-700",
    cell: "bg-[#fbcfe8] text-[#0c0c0f]",
  },
  rose: {
    dot: "bg-[#fb7185]", hex: "#fb7185",
    tag: "bg-rose-100 text-rose-700 dark:bg-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-700",
    cell: "bg-[#fb7185] text-[#0c0c0f]",
  },
  crimson: {
    dot: "bg-[#be123c]", hex: "#be123c",
    tag: "bg-rose-200 text-rose-900 dark:bg-rose-950 dark:text-rose-200 border border-rose-300 dark:border-rose-800",
    cell: "bg-[#be123c] text-white",
  },
  red: {
    dot: "bg-[#ef4444]", hex: "#ef4444",
    tag: "bg-red-100 text-red-700 dark:bg-red-800 dark:text-red-200 border border-red-200 dark:border-red-700",
    cell: "bg-[#ef4444] text-[#0c0c0f]",
  },
  slate: {
    dot: "bg-[#475569]", hex: "#475569",
    tag: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700",
    cell: "bg-[#475569] text-white",
  },
  zinc: {
    dot: "bg-[#71717a]", hex: "#71717a",
    tag: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700",
    cell: "bg-[#71717a] text-white",
  },
  stone: {
    dot: "bg-[#78716c]", hex: "#78716c",
    tag: "bg-stone-100 text-stone-700 dark:bg-stone-800 dark:text-stone-200 border border-stone-200 dark:border-stone-700",
    cell: "bg-[#78716c] text-white",
  },
  gray: {
    dot: "bg-[#6b7280]", hex: "#6b7280",
    tag: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-700",
    cell: "bg-[#6b7280] text-white",
  },
} as const;

export type ItemColor = keyof typeof ITEM_COLOR_PALETTE;
export const ITEM_COLORS = Object.keys(ITEM_COLOR_PALETTE) as ItemColor[];

export function itemColor(color: string | null | undefined) {
  return color && Object.hasOwn(ITEM_COLOR_PALETTE, color)
    ? ITEM_COLOR_PALETTE[color as ItemColor]
    : ITEM_COLOR_PALETTE.slate;
}
