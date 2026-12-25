import { describe, expect, it } from "vitest";
import { checkCover, findDelay, findWeakSpots, toCoverLines, type CoverCheque, type CoverSituation } from "@/lib/cover";

const calendar = { closedWeekdays: [0, 6], holidays: new Set<string>() };

const situation = (changes: Partial<CoverSituation> = {}): CoverSituation => ({
  today: "2027-01-04",
  balance: 100,
  overdraft: 0,
  lines: [
    { id: "in-1", kind: "incoming", day: "2027-01-11", amount: 200 },
    { id: "in-2", kind: "incoming", day: "2027-01-18", amount: 150 },
    { id: "own-1", kind: "own", day: "2027-01-13", amount: 250 },
    { id: "own-2", kind: "own", day: "2027-01-25", amount: 180 },
  ],
  ...changes,
});

describe("can I still cover my own cheques", () => {
  it("yes, when everything arrives", () => {
    const result = checkCover(situation());
    expect(result).toMatchObject({ covered: true, shortBy: 0, unpaid: [], firstShortDay: null });
    expect(result.tightest).toEqual({ day: "2027-01-25", balance: 20 });
  });

  it("no, when one cheque I depend on bounces", () => {
    const result = checkCover(situation(), new Set(["in-1"]));
    expect(result).toMatchObject({ covered: false, shortBy: 180, firstShortDay: "2027-01-13" });
    expect(result.unpaid).toEqual(["own-1", "own-2"]);
  });

  it("counts money going out before money coming in on the same day", () => {
    const result = checkCover(situation({
      balance: 0,
      lines: [
        { id: "in", kind: "incoming", day: "2027-01-11", amount: 100 },
        { id: "own", kind: "own", day: "2027-01-11", amount: 100 },
      ],
    }));
    expect(result.covered).toBe(false);
    expect(result.days[0]).toMatchObject({ start: 0, out: 100, in: 100, lowest: -100, end: 0 });
  });

  it("a passed-on cheque costs nothing until it bounces", () => {
    const lines = [
      { id: "third", kind: "passed_on" as const, day: "2027-01-08", amount: 90 },
      { id: "own", kind: "own" as const, day: "2027-01-12", amount: 50 },
    ];
    expect(checkCover(situation({ lines })).covered).toBe(true);
    expect(checkCover(situation({ lines }), new Set(["third"]))).toMatchObject({ covered: false, shortBy: 40, unpaid: ["own"] });
  });

  it("uses the overdraft before calling it short", () => {
    const short = new Set(["in-1"]);
    expect(checkCover(situation({ overdraft: 200 }), short).covered).toBe(true);
    expect(checkCover(situation({ overdraft: 100 }), short)).toMatchObject({ covered: false, shortBy: 80 });
  });

  it("has nothing to worry about when nothing goes out", () => {
    expect(checkCover(situation({ lines: [] }))).toMatchObject({ covered: true, tightest: null, days: [] });
  });

  it("already in the red with nothing to pay is not a shortfall on a cheque", () => {
    expect(checkCover(situation({ balance: -50, lines: [] })).unpaid).toEqual([]);
  });
});

describe("cheques I cannot afford to lose", () => {
  it("names the ones that hurt alone", () => {
    expect(findWeakSpots(situation()).alone).toEqual(["in-1", "in-2"]);
  });

  it("finds pairs that only hurt together", () => {
    const spots = findWeakSpots(situation({ balance: 280 }));
    expect(spots.alone).toEqual([]);
    expect(spots.pairs).toEqual([["in-1", "in-2"]]);
  });
});

describe("what would fix it", () => {
  it("finds the supplier to ask, and the day that works", () => {
    const start = situation({
      balance: 0,
      lines: [
        { id: "own", kind: "own", day: "2027-01-06", amount: 100 },
        { id: "in", kind: "incoming", day: "2027-01-08", amount: 100 },
      ],
    });
    // The money lands on Friday the 8th, so Monday the 11th is the first safe day.
    expect(findDelay(start, calendar)).toEqual({ id: "own", from: "2027-01-06", until: "2027-01-11" });
  });

  it("says nothing when no delay is enough", () => {
    expect(findDelay(situation(), calendar, new Set(["in-1", "in-2"]))).toBeNull();
    expect(findDelay(situation(), calendar)).toBeNull();
  });
});

describe("turning cheques into dated money", () => {
  const rules = { today: "2027-01-04", calendar, clearingDays: 2, validityMonths: 6 };
  const base: CoverCheque = {
    id: "c", direction: "received", status: "in_hand", amount: 500, chequeDate: "2027-01-15",
    holdUntil: null, depositedOn: null, supplierClaim: "none",
  };
  const day = (changes: Partial<CoverCheque>) => toCoverLines([{ ...base, ...changes }], rules)[0]?.day;

  it("adds clearing time and skips days banks are closed", () => {
    // Friday the 15th plus two banking days is Tuesday the 19th.
    expect(day({})).toBe("2027-01-19");
    expect(day({ holdUntil: "2027-01-23" })).toBe("2027-01-27");
    // Should have gone in last week: counted from the next time the bank opens.
    expect(day({ chequeDate: "2026-12-28" })).toBe("2027-01-07");
    expect(day({ status: "deposited", chequeDate: "2026-12-30", depositedOn: "2026-12-31" })).toBe("2027-01-04");
  });

  it("expects our own cheques on the day itself", () => {
    expect(day({ direction: "issued", status: "issued" })).toBe("2027-01-15");
    expect(day({ direction: "issued", status: "issued", chequeDate: "2027-01-16" })).toBe("2027-01-18");
    expect(day({ direction: "issued", status: "issued", chequeDate: "2026-12-01" })).toBe("2027-01-04");
  });

  it("leaves out cheques that will not move money any more", () => {
    for (const status of ["cleared", "bounced", "settled", "returned"] as const) {
      expect(toCoverLines([{ ...base, status }], rules)).toEqual([]);
    }
    expect(toCoverLines([{ ...base, chequeDate: "2026-06-30" }], rules)).toEqual([]);
  });

  it("counts what we owe a supplier for a cheque that came back", () => {
    expect(toCoverLines([{ ...base, status: "bounced", supplierClaim: "open" }], rules)).toEqual([
      { id: "owed:c", kind: "owed", amount: 500, day: "2027-01-04" },
    ]);
  });
});
