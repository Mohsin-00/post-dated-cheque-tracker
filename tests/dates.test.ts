import { describe, expect, it } from "vitest";
import { addBankingDays, bankingDayFrom, formatHoliday, holidayDates, nextBankingDay } from "@/lib/calendar";
import { COUNTRIES } from "@/lib/countries";
import {
  addDays, addMonths, daysBetween, formatDate, formatDay, formatLongDate, formatMoment, isIsoDate, relativeDay, todayIn, weekday,
} from "@/lib/dates";

describe("calendar dates", () => {
  it("knows a real date from a made-up one", () => {
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2027-13-01")).toBe(false);
    expect(isIsoDate("14/02/2027")).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });

  it("keeps month ends inside the month", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2027-01-31", 2)).toBe("2027-03-31");
    expect(addMonths("2026-11-15", 3)).toBe("2027-02-15");
    expect(addMonths("2027-01-15", -1)).toBe("2026-12-15");
  });

  it("counts days across a year end", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-12-24", "2027-01-03")).toBe(10);
    expect(weekday("2026-12-27")).toBe(0);
  });

  it("uses the day where the business is, not where the server is", () => {
    const lateEveningInLondon = new Date("2026-12-24T20:30:00Z");
    expect(todayIn("Europe/London", lateEveningInLondon)).toBe("2026-12-24");
    expect(todayIn("Asia/Karachi", lateEveningInLondon)).toBe("2026-12-25");
  });

  it("reads naturally", () => {
    expect(formatDate("2027-02-14")).toBe("14 Feb 2027");
    expect(formatLongDate("2027-02-14")).toBe("Sunday 14 February 2027");
    expect(formatDay("2027-02-14", "2027-01-01")).toBe("Sun 14 Feb");
    expect(formatDay("2027-02-14", "2026-12-24")).toBe("Sun 14 Feb 2027");
    expect(relativeDay("2026-12-25", "2026-12-24")).toBe("tomorrow");
    expect(relativeDay("2026-12-20", "2026-12-24")).toBe("4 days ago");
    expect(formatMoment(new Date("2026-12-24T13:05:00Z"), "Asia/Karachi")).toBe("24 Dec 2026, 6:05 pm");
  });
});

describe("banking days", () => {
  const calendar = { closedWeekdays: [0, 6], holidays: new Set(["2026-12-25"]) };

  it("skips weekends and holidays", () => {
    // 24 Dec 2026 is a Thursday, the 25th is a holiday, then comes the weekend.
    expect(nextBankingDay("2026-12-24", calendar)).toBe("2026-12-28");
    expect(bankingDayFrom("2026-12-24", calendar)).toBe("2026-12-24");
    expect(bankingDayFrom("2026-12-26", calendar)).toBe("2026-12-28");
  });

  it("repeats a holiday that falls on the same date every year", () => {
    const dates = holidayDates(["12-25", "2027-03-10"], "2026-12-24");
    expect([dates.has("2026-12-25"), dates.has("2030-12-25"), dates.has("2027-03-10"), dates.has("2028-03-10")]).toEqual([true, true, true, false]);
    expect(formatHoliday("12-25")).toBe("25 Dec, every year");
    expect(formatHoliday("2027-03-10")).toBe("10 Mar 2027");
  });

  it("knows only real dates as public holidays", () => {
    for (const country of Object.values(COUNTRIES)) for (const [day] of country.holidays) expect(isIsoDate(`2027-${day}`), day).toBe(true);
  });

  it("counts clearing days only when banks are open", () => {
    expect(addBankingDays("2026-12-24", 2, calendar)).toBe("2026-12-29");
    expect(addBankingDays("2026-12-26", 0, calendar)).toBe("2026-12-28");
  });
});
