// One "today" for the whole app: the day in Japan, where her home is, whatever clock the phone or the server runs on.
export const householdDay = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);

// What is still to come, soonest first. A plan whose day has passed is never called "next".
export const upcoming = <T extends { status: string; date?: string }>(list: T[], status: T['status'], day = householdDay()) =>
  list.filter((x): x is T & { date: string } => x.status === status && x.date !== undefined && x.date >= day).sort((a, b) => a.date.localeCompare(b.date));

// A day someone can still plan for: today or later, written like 2026-12-25.
export const isComing = (date: string, day = householdDay()) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && addDays(date, 0) === date && date >= day;
