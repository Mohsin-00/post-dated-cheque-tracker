import { addMonths, type IsoDate } from "./dates";

export interface SeriesRow {
  chequeNo: string;
  date: IsoDate;
}

/** 000199 becomes 000200. Letters in front are kept: AB-099 becomes AB-100. */
export function nextChequeNo(chequeNo: string, step = 1): string {
  const match = /^(.*?)(\d+)$/.exec(chequeNo.trim());
  if (!match) return "";
  const [, prefix = "", digits = ""] = match;
  return prefix + String(BigInt(digits) + BigInt(step)).padStart(digits.length, "0");
}

/** The leaves of a cheque book handed over together: numbers run on, dates are a month apart. */
export function buildSeries(first: SeriesRow, count: number, everyMonths = 1): SeriesRow[] {
  return Array.from({ length: count }, (_, index) => ({
    chequeNo: index === 0 ? first.chequeNo.trim() : nextChequeNo(first.chequeNo, index),
    // Counted from the first date each time, so the 31st does not slip to the 28th for good.
    date: addMonths(first.date, index * everyMonths),
  }));
}
