import { addDays, formatDate, formatDayMonth, weekday, type IsoDate } from "./dates";

/** The days on which banks clear cheques, as set by the business. */
export interface BankCalendar {
  closedWeekdays: readonly number[];
  holidays: ReadonlySet<IsoDate>;
}

/** A bank holiday: one date, or 'MM-DD' for one that falls on the same date every year. */
export type HolidayDay = string;

/** Every date the holidays fall on, from last year to well past the last cheque anyone would write. */
export function holidayDates(days: HolidayDay[], today: IsoDate): Set<IsoDate> {
  const thisYear = Number(today.slice(0, 4));
  const dates = new Set<IsoDate>();
  for (const day of days) {
    if (day.length > 5) dates.add(day);
    else for (let year = thisYear - 1; year <= thisYear + 6; year++) dates.add(`${year}-${day}`);
  }
  return dates;
}

export function formatHoliday(day: HolidayDay): string {
  return day.length > 5 ? formatDate(day) : `${formatDayMonth(`2000-${day}`)}, every year`;
}

export function isBankingDay(date: IsoDate, calendar: BankCalendar): boolean {
  return !calendar.closedWeekdays.includes(weekday(date)) && !calendar.holidays.has(date);
}

/** The first banking day on or after the date. */
export function bankingDayFrom(date: IsoDate, calendar: BankCalendar): IsoDate {
  let day = date;
  // A year of closed days in a row would be a settings mistake, not a calendar.
  for (let i = 0; i < 366; i++) {
    if (isBankingDay(day, calendar)) return day;
    day = addDays(day, 1);
  }
  return date;
}

/** The first banking day strictly after the date. "Tomorrow" at the bank. */
export function nextBankingDay(date: IsoDate, calendar: BankCalendar): IsoDate {
  return bankingDayFrom(addDays(date, 1), calendar);
}

export function addBankingDays(date: IsoDate, count: number, calendar: BankCalendar): IsoDate {
  let day = bankingDayFrom(date, calendar);
  for (let i = 0; i < count; i++) day = nextBankingDay(day, calendar);
  return day;
}
