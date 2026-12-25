import { describe, expect, it } from "vitest";
import { holidayDates, type BankCalendar } from "@/lib/calendar";
import { COUNTRIES } from "@/lib/countries";
import { checkCover } from "@/lib/cover";
import { addDays } from "@/lib/dates";
import { EXAMPLE_TICKED, frontExample } from "@/lib/front-example";

/** The front page makes a promise about its own example, on whatever day somebody opens it. */
describe("the example on the front page", () => {
  const days = Array.from({ length: 800 }, (_, index) => addDays("2026-12-24", index));

  it("tells the same story every day of the year", () => {
    for (const today of days) {
      const calendar: BankCalendar = {
        closedWeekdays: COUNTRIES.PK.closedWeekdays,
        holidays: holidayDates(COUNTRIES.PK.holidays.map(([day]) => day), today),
      };
      const { balance, lines, held } = frontExample(today, calendar);
      const without = (...ids: string[]) => checkCover({ today, balance, overdraft: 0, lines }, new Set(ids));

      expect(without().covered, today).toBe(true);
      for (const { id } of held) expect(without(id).covered, `${today}, without ${id}`).toBe(true);
      expect(without("javed", "noor").covered, today).toBe(true);

      const ticked = without(...EXAMPLE_TICKED);
      expect(ticked.covered, today).toBe(false);
      expect(ticked.shortBy, today).toBe(135_000_00);
      expect(ticked.unpaid, today).toEqual(["thread"]);
    }
  });
});
