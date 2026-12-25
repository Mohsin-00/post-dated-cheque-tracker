/**
 * A cheque date is a day on the calendar: no clock time, no time zone.
 * Everywhere in the app it is a plain 'YYYY-MM-DD' string, which also sorts correctly.
 */
export type IsoDate = string;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function makeDate(year: number, month: number, day: number): IsoDate | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? date.toISOString().slice(0, 10) : null;
}

export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== "string") return false;
  const match = ISO.exec(value);
  return match !== null && makeDate(Number(match[1]), Number(match[2]), Number(match[3])) === value;
}

function parts(date: IsoDate): [number, number, number] {
  const match = ISO.exec(date);
  if (!match) throw new Error(`Not a calendar date: ${date}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function toUtc(date: IsoDate): number {
  const [year, month, day] = parts(date);
  return Date.UTC(year, month - 1, day);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(toUtc(date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Adds months and stays inside the month: 31 January plus one month is 28 or 29 February. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const [year, month, day] = parts(date);
  const index = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(index / 12);
  const targetMonth = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  return makeDate(targetYear, targetMonth, Math.min(day, lastDay))!;
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** 0 is Sunday, 6 is Saturday. */
export function weekday(date: IsoDate): number {
  return new Date(toUtc(date)).getUTCDay();
}

/** Today where the business is, which is not always today where the server is. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  const fields = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => fields.find((field) => field.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** 14 Feb 2027 */
export function formatDate(date: IsoDate): string {
  const [year, month, day] = parts(date);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/** 14 Feb */
export function formatDayMonth(date: IsoDate): string {
  const [, month, day] = parts(date);
  return `${day} ${MONTHS[month - 1]}`;
}

/** Sun 14 Feb, with the year only when it is not this year. */
export function formatDay(date: IsoDate, today?: IsoDate): string {
  const [year] = parts(date);
  const base = `${WEEKDAYS[weekday(date)]!.slice(0, 3)} ${formatDayMonth(date)}`;
  return today && parts(today)[0] !== year ? `${base} ${year}` : base;
}

/** Sunday 14 February 2027 */
export function formatLongDate(date: IsoDate): string {
  const [year, month, day] = parts(date);
  return `${WEEKDAYS[weekday(date)]} ${day} ${LONG_MONTHS[month - 1]} ${year}`;
}

/** February 2027 */
export function formatMonth(date: IsoDate): string {
  const [year, month] = parts(date);
  return `${LONG_MONTHS[month - 1]} ${year}`;
}

/** today, tomorrow, in 5 days, 3 days ago */
export function relativeDay(date: IsoDate, today: IsoDate): string {
  const days = daysBetween(today, date);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** For the next banking day, which is a week away at most: "tomorrow" or "on Monday". */
export function bankDayWords(date: IsoDate, today: IsoDate): string {
  const days = daysBetween(today, date);
  if (days <= 1) return relativeDay(date, today);
  return days < 7 ? `on ${WEEKDAYS[weekday(date)]}` : `on ${formatDayMonth(date)}`;
}

/** 24 Dec 2026, 6:05 pm, in the time zone of the business. */
export function formatMoment(moment: Date, timeZone: string): string {
  const fields = new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(moment);
  const get = (type: string) => fields.find((field) => field.type === type)?.value ?? "";
  return `${get("day")} ${get("month").slice(0, 3)} ${get("year")}, ${get("hour")}:${get("minute")} ${get("dayPeriod").toLowerCase()}`;
}
