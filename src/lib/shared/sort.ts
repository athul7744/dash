/** One order a list can be in, as `SortMenu` offers it. */
export interface SortOption<T extends string> {
  value: T;
  label: string;
  /** One word, for a phone's button. */
  short: string;
  /** What comes first, and what does when the order is turned around. */
  natural: string;
  reversed: string;
  /** Starts at the high end, such as the newest. */
  descending?: boolean;
}
