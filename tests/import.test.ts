import { describe, expect, it } from "vitest";
import { findHeadings, givenOnFor, guessColumns, guessOrder, progressOf, readDate, readLines, readStatus, type Cell, type ImportRow, type ImportRules } from "@/lib/import";

const rules: ImportRules = { currency: "PKR", today: "2026-12-24", clearingDays: 2, calendar: { closedWeekdays: [0, 6], holidays: new Set(["2026-12-25"]) } };

const read = (rows: Cell[][], direction: "received" | "issued" = "received") => {
  const headings = findHeadings(rows);
  const mapping = guessColumns(rows[headings]!);
  const order = guessOrder(rows.slice(headings + 1).map((row) => row[mapping.chequeDate!]))?.order ?? "dmy";
  return readLines(rows, headings, { mapping, order, direction, rules });
};

describe("finding the columns", () => {
  it("knows the headings traders use", () => {
    expect(guessColumns(["Sr#", "Party Name", "Chq. No.", "Bank", "Due Date", "Amount (Rs.)", "Remarks"])).toEqual({
      personName: 1, chequeNo: 2, bank: 3, chequeDate: 4, amount: 5, note: 6,
    });
    expect(guessColumns(["CHEQUE #", "Customer", "Drawn on", "Maturity date", "PKR", "Inv no", "Mobile"])).toEqual({
      chequeNo: 0, personName: 1, bank: 2, chequeDate: 3, amount: 4, reference: 5, phone: 6,
    });
  });

  it("reads a lone date as the cheque's, and a second one as the day it came in", () => {
    expect(guessColumns(["Date", "Name", "Cheque no", "Amount"]).chequeDate).toBe(0);
    expect(guessColumns(["Date", "Name", "Cheque no", "Cheque date", "Amount"])).toMatchObject({ givenOn: 0, chequeDate: 3 });
  });

  it("skips titles above the headings", () => {
    expect(findHeadings([["Cheque list, December"], [], ["Name", "Cheque no", "Date", "Amount"], ["Ali", 1, "1/1/2027", 5]])).toBe(2);
    expect(findHeadings([["Ali Traders", 417301, "1/1/2027", 5000]])).toBe(-1);
  });
});

describe("reading dates", () => {
  it("works out the order from a date that can only be read one way", () => {
    expect(guessOrder(["05/01/2027", "17/01/2027"])).toEqual({ order: "dmy", sure: true });
    expect(guessOrder(["05/01/2027", "01/17/2027"])).toEqual({ order: "mdy", sure: true });
    expect(guessOrder(["05/01/2027"])).toEqual({ order: "dmy", sure: false });
    expect(guessOrder(["5 Jan 2027", new Date("2027-01-05")])).toBeNull();
  });

  it.each([
    ["05/01/2027", "2027-01-05"],
    ["5-1-27", "2027-01-05"],
    ["05.01.2027 00:00", "2027-01-05"],
    ["2027-01-05", "2027-01-05"],
    ["2027-01-05T00:00:00", "2027-01-05"],
    ["5 Jan 2027", "2027-01-05"],
    ["05-Jan-27", "2027-01-05"],
    ["5th January, 2027", "2027-01-05"],
    ["January 5, 2027", "2027-01-05"],
    [46_392, "2027-01-05"],
    [new Date("2027-01-05T00:00:00Z"), "2027-01-05"],
    ["31/02/2027", null],
    ["soon", null],
    [250_000, null],
  ])("reads %s", (cell, expected) => {
    expect(readDate(cell, "dmy")).toBe(expected);
  });

  it("reads month first when told to", () => {
    expect(readDate("01/05/2027", "mdy")).toBe("2027-01-05");
  });
});

describe("reading statuses", () => {
  it("takes the words people use", () => {
    expect(readStatus("Dishonoured", "received")).toBe("bounced");
    expect(readStatus("PENDING", "received")).toBe("in_hand");
    expect(readStatus("pending", "issued")).toBe("issued");
    expect(readStatus("Bounced, then paid", "received")).toBe("settled");
    expect(readStatus(null, "issued")).toBe("issued");
    expect(readStatus("misplaced", "received")).toBeNull();
  });
});

describe("reading lines", () => {
  it("reads a normal list and leaves out empty lines and totals", () => {
    const lines = read([
      ["Bagh Street Fabrics"],
      ["Party", "Chq No", "Bank", "Date", "Amount"],
      ["Noor Cloth House", 417306, "Bank Alfalah", new Date("2027-01-10T00:00:00Z"), 140000],
      [null, null, null, null, null],
      ["  Javed  &  Sons ", "00638137", "UBL", "1/1/2027", "Rs. 2,40,000/-"],
      ["Total", null, null, null, 380000],
    ]);
    expect(lines.map((line) => [line.line, line.problems])).toEqual([[3, []], [5, []]]);
    expect(lines[0]!.row).toMatchObject({ direction: "received", chequeNo: "417306", personName: "Noor Cloth House", chequeDate: "2027-01-10", amount: 14_000_000, status: "in_hand" });
    expect(lines[1]!.row).toMatchObject({ chequeNo: "00638137", personName: "Javed & Sons", chequeDate: "2027-01-01", amount: 24_000_000 });
  });

  it("says what is wrong with a line", () => {
    const lines = read([
      ["Name", "Cheque number", "Cheque date", "Amount", "Status"],
      ["", "", "", "", ""],
      ["Ali", "1.00E+07", "32/01/2027", "lots", "misplaced"],
      ["", 5, "", 0, ""],
      ["Ali", 7, "01/03/2027", 500, "cleared"],
      ["Ali", 8, "01/03/2027", 500, "passed on"],
    ]);
    expect(lines[0]!.problems).toEqual([
      "The spreadsheet has shortened the cheque number to 1.00E+07", "Cheque date: \u201c32/01/2027\u201d is not a date",
      "\u201clots\u201d is not an amount", "Status \u201cmisplaced\u201d is not one of ours",
    ]);
    expect(lines[1]!.problems).toEqual(["No name", "No cheque date", "No amount"]);
    expect(lines[2]!.problems).toEqual(["Its date has not come yet, so it cannot be \u201ccleared\u201d"]);
    expect(lines[3]!.problems).toEqual(["Passed on, but not to whom"]);
  });

  it("takes the side from the file, or from the choice on the page", () => {
    const rows = [["Type", "Name", "Cheque no", "Date", "Amount"], ["Issued", "Indus Thread Mills", 1, "1/1/2027", 5], ["", "Ali", 2, "1/1/2027", 5], ["sideways", "Ali", 3, "1/1/2027", 5]];
    expect(read(rows).map((line) => line.row.direction)).toEqual(["issued", "received", "received"]);
    expect(read(rows, "issued").map((line) => line.row.direction)).toEqual(["issued", "issued", "issued"]);
    expect(read(rows)[2]!.problems).toHaveLength(1);
  });
});

describe("filling in how far along a cheque is", () => {
  const row = (extra: Partial<ImportRow>): ImportRow => ({
    direction: "received", chequeNo: "1", personName: "Ali", bank: "HBL", chequeDate: "2026-12-10", amount: 100, status: "in_hand", givenOn: null, reference: null,
    holdUntil: null, passedTo: null, depositedOn: null, clearedOn: null, bouncedOn: null, settledOn: null, phone: null, note: null, ...extra,
  });

  it("assumes a cheque was deposited on its date and cleared two bank days later", () => {
    expect(progressOf(row({ status: "cleared" }), rules)).toEqual({ ok: true, progress: { status: "cleared", depositedOn: "2026-12-10", clearedOn: "2026-12-14" } });
    expect(progressOf(row({ status: "cleared", clearedOn: "2026-12-12" }), rules)).toMatchObject({ progress: { clearedOn: "2026-12-12" } });
    expect(progressOf(row({ status: "cleared", chequeDate: "2026-12-23" }), rules)).toMatchObject({ progress: { clearedOn: "2026-12-24" } });
  });

  it("does not count a passed-on cheque as money into our account", () => {
    const { progress } = progressOf(row({ status: "cleared", passedTo: "Ravi Dyeing Works" }), rules) as { progress: object };
    expect(progress).not.toHaveProperty("depositedOn");
    expect(progress).toMatchObject({ passedOn: "2026-12-10" });
  });

  it("opens the debt to the supplier when a passed-on cheque bounced", () => {
    expect(progressOf(row({ status: "bounced", passedTo: "Shalimar Packaging" }), rules)).toMatchObject({ progress: { supplierClaim: "open", bounceCount: 1 } });
    expect(progressOf(row({ status: "bounced" }), rules)).toMatchObject({ progress: { supplierClaim: "none", depositedOn: "2026-12-10" } });
  });

  it("refuses days that have not come yet", () => {
    expect(progressOf(row({ status: "cleared", clearedOn: "2027-02-01" }), rules)).toEqual({ ok: false, problem: "Cleared on is a day that has not come yet" });
  });

  it("falls back to a sensible day for when it changed hands", () => {
    expect(givenOnFor(row({}), rules.today)).toBe("2026-12-10");
    expect(givenOnFor(row({ chequeDate: "2027-05-01" }), rules.today)).toBe("2026-12-24");
    expect(givenOnFor(row({ givenOn: "2026-11-02" }), rules.today)).toBe("2026-11-02");
  });
});
