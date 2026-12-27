// What the page needs to know about an import, without the code that reads files.
export type { Density, Facts, LeftOut, Training } from "./collect";
/** Weekdays and weekends have to come at least twice, and a few days are kept for testing. */
export const MIN_DAYS = 14;
