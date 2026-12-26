// Days as the owner sees them: from midnight to midnight in India, written as
// 2026-12-26. Times are stored in UTC.
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const indiaDay = (at: number | string = Date.now()): string => new Date(new Date(at).getTime() + 5.5 * HOUR).toISOString().slice(0, 10);

/** The moment a day begins in India, as it is stored. */
export const dayStart = (day: string): string => new Date(`${day}T00:00:00+05:30`).toISOString();

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** How many days from one day to another, counting both. */
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;

/** A real day: "2026-02-30" is not one. */
export const isDay = (value: unknown): value is string =>
  typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

export const daysSince = (at: string, now = Date.now()): number => Math.floor((now - Date.parse(at)) / DAY);
