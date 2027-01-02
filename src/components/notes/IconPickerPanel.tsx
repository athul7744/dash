"use client";

import { useCallback, useMemo, useReducer, useState, useRef, useEffect } from "react";
import { Search, X } from "lucide-react";

import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/shared/utils";
import { SpriteIcon, isEmoji } from "./SpriteIcon";

import iconMetadata from "@/lib/notes/icon-metadata.json";

type IconEntry = { n: string; t: string[]; c: string; tone?: number };

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "faces", label: "Faces" },
  { id: "people", label: "People" },
  { id: "animals", label: "Animals" },
  { id: "food", label: "Food" },
  { id: "nature", label: "Nature" },
  { id: "plants", label: "Plants" },
  { id: "activities", label: "Activities" },
  { id: "travel", label: "Travel" },
  { id: "places", label: "Places" },
  { id: "objects", label: "Objects" },
  { id: "symbols", label: "Symbols" },
  { id: "flags", label: "Flags" },
] as const;

const GAP = 4;
/** The grid beside its button on a desktop. */
const DESKTOP = { cols: 8, cell: 32, height: 208 };
/** On a phone the grid fills the sheet, with as many of these as fit across. */
const PHONE_CELL = 44;
const OVERSCAN = 3; // extra rows above/below viewport
const LOAD_AHEAD = 12; // rows below those, whose pictures load before they are reached

/** Skin tones show only when asked for by name. */
const TONE_WORDS = ["light", "medium", "dark"];

/** Fluent Emoji has no country flags; the device draws these. */
const COUNTRIES =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET EU FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW";
const countryName = new Intl.DisplayNames(["en"], { type: "region" });
const flags = COUNTRIES.split(" ").map((code) => ({
  n: String.fromCodePoint(...[...code].map((letter) => 0x1f1a5 + letter.charCodeAt(0))),
  t: ["flag", countryName.of(code) ?? code],
  c: "flags",
}));

const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const wordsOf = (text: string) => text.toLowerCase().split(/[\s-]+/);

const index = [...(iconMetadata as IconEntry[]), ...(flags as IconEntry[])].map((icon) => ({
  ...icon,
  label: isEmoji(icon.n) ? icon.t[1] : icon.n.replace(/-/g, " "),
  name: wordsOf(isEmoji(icon.n) ? icon.t[1] : icon.n),
  words: wordsOf([icon.n, ...icon.t].join(" ")),
  // The file in /icons/emoji/sets that has its picture. Skin tones are in none, and the device draws an emoji character.
  set: isEmoji(icon.n) || icon.tone ? null : icon.c,
}));

/** Each set's pictures by name, once loaded. A set that failed is empty, so its icons load one by one. */
const sets = new Map<string, Record<string, string>>();
const loading = new Map<string, Promise<void>>();

function loadSet(set: string) {
  const load = loading.get(set) ?? fetch(`/icons/emoji/sets/${set}.json`)
    .then((answer) => (answer.ok ? answer.json() : Promise.reject()))
    .then((pictures) => void sets.set(set, pictures))
    .catch(() => void sets.set(set, {}));
  loading.set(set, load);
  return load;
}

/** What matches by its own name comes before what matches by a word about it. */
export function findIcons(search: string, category = "all") {
  const text = search.trim();
  // An emoji typed or pasted is itself the answer.
  if (EMOJI.test(text)) return [{ n: text, label: text, set: null }];
  const asked = text ? wordsOf(text) : [];
  const matches = (words: string[]) => asked.every((word) => words.some((one) => one.startsWith(word)));
  const wantsTone = asked.length > 1 && asked.some((word) => TONE_WORDS.includes(word));
  const found = index.filter((icon) => (category === "all" || icon.c === category) && (wantsTone || !icon.tone) && matches(icon.words));
  return asked.length === 0 ? found : [...found.filter((icon) => matches(icon.name)), ...found.filter((icon) => !matches(icon.name))];
}

export function IconPickerPanel({
  value,
  onSelect,
  onClear,
}: {
  value?: string | null;
  onSelect: (icon: string) => void;
  onClear?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("all");
  const [scrollTop, setScrollTop] = useState(0);
  const isPhone = useMediaQuery("(max-width: 639px)");
  const [phoneGrid, setPhoneGrid] = useState({ cols: 7, cell: PHONE_CELL, height: 400 });
  const { cols, cell, height } = isPhone ? phoneGrid : DESKTOP;
  const rowHeight = cell + GAP;
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // On a touch screen this would bring up the keyboard over the icons.
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const grid = scrollRef.current;
    if (!isPhone || !grid || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      setPhoneGrid({ cols: Math.max(1, Math.floor((grid.clientWidth + GAP) / (PHONE_CELL + GAP))), cell: PHONE_CELL, height: grid.clientHeight }),
    );
    observer.observe(grid);
    return () => observer.disconnect();
  }, [isPhone]);

  // Reset scroll when filter changes
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [query, category]);

  const filtered = useMemo(() => findIcons(query, category), [query, category]);

  const totalRows = Math.ceil(filtered.length / cols);
  const totalHeight = totalRows * rowHeight;

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Calculate visible row range
  const startRow = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const endRow = Math.min(totalRows, Math.ceil((scrollTop + height) / rowHeight) + OVERSCAN);
  const visibleIcons = filtered.slice(startRow * cols, endRow * cols);

  const [, showLoaded] = useReducer((count: number) => count + 1, 0);
  const wanted = [...new Set(filtered.slice(startRow * cols, (endRow + LOAD_AHEAD) * cols).map((icon) => icon.set))].join();
  useEffect(() => {
    let open = true;
    for (const set of wanted.split(",")) if (set && !sets.has(set)) void loadSet(set).then(() => open && showLoaded());
    return () => {
      open = false;
    };
  }, [wanted]);

  return (
    <div className="flex w-72 flex-col gap-1.5 max-sm:w-full max-sm:min-w-0">
      {/* Search */}
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          placeholder="Search, or type an emoji"
          aria-label="Search icons"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 w-full rounded-full border border-input bg-field pl-8 pr-9 text-sm outline-none placeholder:text-muted-foreground focus:border-ring max-sm:h-11 max-sm:text-base"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear"
            className="absolute right-3 after:absolute after:-inset-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Category tabs */}
      <div className="flex gap-1 overflow-x-auto pb-0.5 [&::-webkit-scrollbar]:hidden">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs max-sm:px-3.5 max-sm:py-2.5 max-sm:text-sm font-medium transition-colors",
              category === cat.id
                ? "bg-accent text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
            onClick={() => setCategory(cat.id)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Icon grid (virtualized) */}
      <div className="px-1 pb-0.5 text-xs font-medium text-muted-foreground">
        {query ? `${filtered.length} result${filtered.length !== 1 ? "s" : ""}` : category === "all" ? `${filtered.length} icons` : CATEGORIES.find((c) => c.id === category)?.label}
      </div>
      <div
        ref={scrollRef}
        className="max-h-52 overflow-y-auto overscroll-contain rounded-md max-sm:h-[45dvh] max-sm:max-h-none"
        onScroll={handleScroll}
      >
        {filtered.length > 0 ? (
          <div style={{ height: totalHeight, position: "relative" }}>
            <div
              className="grid gap-1"
              style={{
                position: "absolute",
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                top: startRow * rowHeight,
                left: 0,
                right: 0,
              }}
            >
              {visibleIcons.map((icon) => (
                <button
                  key={icon.n}
                  type="button"
                  title={icon.label}
                  aria-label={icon.label}
                  className={cn(
                    "flex size-8 items-center justify-center rounded-[10px] max-sm:h-11 max-sm:w-full transition-colors hover:bg-muted",
                    value === icon.n ? "bg-accent" : ""
                  )}
                  onClick={() => onSelect(icon.n)}
                >
                  {icon.set && !sets.has(icon.set) ? (
                    <span className="size-5 rounded-full bg-muted max-sm:size-[30px]" />
                  ) : (
                    <SpriteIcon name={icon.n} picture={icon.set ? sets.get(icon.set)?.[icon.n] : undefined} size={isPhone ? 30 : 20} />
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="py-4 text-center text-xs text-muted-foreground">No icons found</div>
        )}
      </div>

      {/* Clear button */}
      {onClear && value ? (
        <button
          type="button"
          className="flex h-8 items-center justify-center rounded-full px-3 text-xs max-sm:h-11 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={onClear}
        >
          Remove icon
        </button>
      ) : null}
    </div>
  );
}
