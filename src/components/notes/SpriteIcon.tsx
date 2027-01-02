import { cn } from "@/lib/shared/utils";

/**
 * A Fluent Emoji by name, from its own file in /icons/emoji unless `picture` has its
 * SVG. An emoji character is drawn as it is, by the device.
 */
export function SpriteIcon({
  name,
  picture,
  size = 16,
  className,
}: {
  name: string;
  picture?: string;
  size?: number;
  className?: string;
}) {
  // If it's a Unicode emoji, render as text
  if (isEmoji(name)) {
    return (
      <span className={cn("inline-flex items-center justify-center leading-none", className)} style={{ fontSize: size * 0.85 }}>
        {name}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- a small local SVG has nothing to optimize
    <img src={picture ? `data:image/svg+xml,${encodeURIComponent(picture)}` : emojiSrc(name)} onLoad={showAtOnce} alt="" width={size} height={size} decoding="sync" draggable={false} className={cn("shrink-0", className)} style={{ width: size, height: size }} />
  );
}

/** React holds a change of screen until its new images have loaded, up to 0.8s, unless they have an `onLoad`. */
const showAtOnce = () => {};

/** Returns true if the string is a Unicode emoji rather than a lucide icon name. */
export function isEmoji(value: string): boolean {
  return value.length > 0 && value.codePointAt(0)! > 255;
}

export const emojiSrc = (name: string) => `/icons/emoji/${name}.svg`;
