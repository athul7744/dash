/**
 * The pieces every add form is made of, under a `FormHead`: icon rows on hairlines,
 * pills for a choice among a few, and one wide button.
 */
export const FORM_ROW = "flex min-h-13 items-center gap-3 border-t border-border text-base first:border-t-0 sm:min-h-12 sm:text-sm";
export const FORM_ICON = "size-[18px] shrink-0 text-muted-foreground";
export const FORM_INPUT = "h-13 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:h-12 sm:text-sm";
export const FORM_NUMBER = "h-11 w-16 rounded-full border border-input bg-field text-center text-base tabular-nums text-foreground outline-none focus:border-app sm:h-8 sm:w-14 sm:text-sm";
export const FORM_SUBMIT = "h-[52px] w-full font-heading text-[17px] font-bold max-sm:h-[52px] max-sm:text-[17px] sm:h-11 sm:text-base";

/** The buttons of a sheet that saves as you go, or does one thing. */
export const SHEET_SUBMIT = "h-[50px] bg-foreground font-heading text-base font-bold text-background hover:bg-foreground/85 sm:h-10 sm:text-sm";
export const SHEET_DELETE = "h-[50px] px-5 font-heading text-base font-bold sm:h-10 sm:text-sm";

/** The dialog's title, small in the head, since what you write there is the large text. */
export const FORM_TITLE = "text-[17px] text-app sm:text-[17px]";
/** The field in the head. */
export const FORM_HEADLINE =
  "block w-full min-w-0 bg-transparent font-heading text-[27px] leading-[1.2] font-bold tracking-tight text-foreground outline-none placeholder:text-foreground/55";

export const PILL = "inline-flex h-11 shrink-0 items-center rounded-full px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-8 sm:px-3";
export const PILL_ON = "bg-app text-on-app";
export const PILL_OFF = "bg-muted text-muted-foreground hover:text-foreground";
