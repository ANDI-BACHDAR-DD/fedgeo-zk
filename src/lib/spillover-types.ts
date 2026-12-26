/** Minutes ahead, in the order of the model's horizons. In a file of its own, so that a page can have it without the models. */
export const AHEAD = [15, 30, 60] as const;
/** Steps of 15 minutes in a day, and in the test week. */
export const DAY = 96;
export const WEEK = 7 * DAY;
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
/** "Tue 17:15" */
export const timeOf = (step: number) => `${DAY_NAMES[Math.floor(step / DAY)]} ${clock(step)}`;
export const clock = (step: number) => `${String(Math.floor((step % DAY) / 4)).padStart(2, "0")}:${String((step % 4) * 15).padStart(2, "0")}`;
