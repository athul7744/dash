/**
 * A callout is a quote with a `callout` kind, so a copy of Dash that doesn't know
 * callouts shows it as a quote. Markdown writes it the way GitHub does.
 */
export const CALLOUTS = {
  note: { label: "Note", description: "Something worth knowing." },
  tip: { label: "Tip", description: "A helpful idea." },
  important: { label: "Important", description: "What not to miss." },
  warning: { label: "Warning", description: "Something to watch out for." },
} as const;

export type CalloutKind = keyof typeof CALLOUTS;
export const CALLOUT_KINDS = Object.keys(CALLOUTS) as CalloutKind[];

export const calloutKind = (value: unknown): CalloutKind | null => (CALLOUT_KINDS.includes(value as CalloutKind) ? (value as CalloutKind) : null);

const MARKER = /^\[!(note|tip|important|warning|caution)\][^\S\n]*(?:\n|$)/i;

/** The kind named at the start of a quote's Markdown, and the text after it. */
export function readCalloutMarker(text: string): { kind: CalloutKind; rest: string } | null {
  const match = MARKER.exec(text);
  if (!match) return null;
  const name = match[1].toLowerCase();
  return { kind: name === "caution" ? "warning" : (name as CalloutKind), rest: text.slice(match[0].length) };
}
