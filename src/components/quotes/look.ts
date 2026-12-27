import { stripRefs } from "@/lib/links/tokens";

/** A short line is set large and a long passage small, so each fills its card. */
export function quoteTextClass(text: string): string {
  const length = stripRefs(text).length;
  if (length <= 70) return "font-heading text-[29px] leading-[1.18] font-bold tracking-tight";
  if (length <= 160) return "font-serif text-[22px] leading-[1.38]";
  return "font-serif text-[17px] leading-[1.55]";
}
