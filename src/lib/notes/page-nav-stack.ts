export interface PageNavEntry {
  pageId: string;
  title: string;
}

const MAX_STACK_DEPTH = 20;

export function pushEntry(stack: PageNavEntry[], entry: PageNavEntry): PageNavEntry[] {
  // Don't push duplicates of the same page at the top
  if (stack.length > 0 && stack[stack.length - 1].pageId === entry.pageId) return stack;
  return [...stack, entry].slice(-MAX_STACK_DEPTH);
}

export function popToEntry(stack: PageNavEntry[], pageId: string): { stack: PageNavEntry[]; target: PageNavEntry | undefined } {
  const idx = stack.findLastIndex((e) => e.pageId === pageId);
  if (idx === -1) return { stack, target: undefined };
  return { stack: stack.slice(0, idx), target: stack[idx] };
}

/**
 * The trail after going from one page to another. A page already on the trail is
 * a step back to it, so the path shortens instead of naming the page twice.
 */
export function stepTo(stack: PageNavEntry[], from: PageNavEntry | null, toId: string): PageNavEntry[] {
  const back = popToEntry(stack, toId);
  if (back.target) return back.stack;
  return from ? pushEntry(stack, from) : [];
}
