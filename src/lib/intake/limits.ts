// What the page needs to know about an import, without the code that reads files.
export type { Density, Facts, LeftOut, Shared, Training } from "./collect";
/** With eight days, two are for testing, and the six before them always hold both weekdays and a weekend day. */
export const MIN_DAYS = 8;
/** From here on a weekend has come twice before the test, and "usual" means something. */
export const GOOD_DAYS = 14;
