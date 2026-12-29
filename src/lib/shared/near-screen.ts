/**
 * Observer options for "within `px` of being seen". `rootMargin` alone counts for
 * nothing when the page scrolls inside an element, which most screens here do.
 */
export function nearScreen(px: number): IntersectionObserverInit & { scrollMargin: string } {
  return { rootMargin: `${px}px 0px`, scrollMargin: `${px}px 0px` };
}
