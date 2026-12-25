import { describe, expect, it } from "vitest";
import { applyStep, dueDate, lastValidDay, possibleSteps, type ChequeState, type ChequeStep } from "@/lib/cheque";
import { buildSeries, nextChequeNo } from "@/lib/series";
import { summariseRecord } from "@/lib/record";
import { toWhatsAppNumber } from "@/lib/phone";

const today = "2026-12-24";

function cheque(changes: Partial<ChequeState> = {}): ChequeState {
  return {
    direction: "received", status: "in_hand", chequeDate: "2026-12-20", holdUntil: null, holdCount: 0, accountId: null,
    depositedOn: null, clearedOn: null, bouncedOn: null, bounceCount: 0, bounceReason: null, passedToId: null, passedOn: null,
    supplierClaim: "none", supplierPaidOn: null, supplierPaidHow: null, settledOn: null, settledHow: null, closedOn: null,
    ...changes,
  };
}

/** Runs steps one after another and returns where the cheque ends up. */
function run(start: ChequeState, ...steps: ChequeStep[]): ChequeState {
  return steps.reduce((state, step) => {
    const result = applyStep(state, step, today);
    if (!result.ok) throw new Error(result.error);
    return { ...state, ...result.patch };
  }, start);
}

describe("a received cheque", () => {
  it("goes to the bank and clears into our account", () => {
    const end = run(cheque(), { type: "deposit", on: "2026-12-21", accountId: "main" }, { type: "clear", on: "2026-12-23" });
    expect(end).toMatchObject({ status: "cleared", depositedOn: "2026-12-21", clearedOn: "2026-12-23", accountId: "main" });
  });

  it("cannot be deposited before its date", () => {
    const early = applyStep(cheque({ chequeDate: "2027-01-05" }), { type: "deposit", on: today, accountId: "main" }, today);
    expect(early).toMatchObject({ ok: false });
  });

  it("cannot clear before it was deposited, or on a day still to come", () => {
    const atBank = run(cheque(), { type: "deposit", on: "2026-12-22", accountId: "main" });
    expect(applyStep(atBank, { type: "clear", on: "2026-12-21" }, today).ok).toBe(false);
    expect(applyStep(atBank, { type: "clear", on: "2026-12-25" }, today).ok).toBe(false);
  });

  it("can bounce, be presented again, and clear", () => {
    const end = run(
      cheque(),
      { type: "deposit", on: "2026-12-20", accountId: "main" },
      { type: "bounce", on: "2026-12-21", reason: "Not enough funds" },
      { type: "present_again", on: "2026-12-22", by: "us" },
      { type: "clear", on: "2026-12-23" },
    );
    expect(end).toMatchObject({ status: "cleared", bounceCount: 1, accountId: "main" });
  });

  it("refuses steps that make no sense", () => {
    expect(applyStep(cheque(), { type: "clear", on: today }, today)).toMatchObject({ ok: false });
    expect(applyStep(cheque({ status: "cleared" }), { type: "bounce", on: today, reason: "Other" }, today)).toMatchObject({ ok: false });
    expect(possibleSteps(cheque({ status: "cleared" }))).toEqual([]);
  });

  it("moves its due date when the customer asks us to wait", () => {
    const held = run(cheque(), { type: "hold", until: "2027-01-10" });
    expect(dueDate(held)).toBe("2027-01-10");
    expect(held.holdCount).toBe(1);
    expect(applyStep(held, { type: "hold", until: "2027-01-05" }, today).ok).toBe(false);
  });
});

describe("a cheque passed on to a supplier", () => {
  const passed = () => run(cheque(), { type: "pass_on", on: "2026-12-10", toId: "supplier" });

  it("pays the supplier, not us", () => {
    const end = run(passed(), { type: "clear", on: "2026-12-22" });
    // Without a deposit day it does not count towards our balance.
    expect(end).toMatchObject({ status: "cleared", clearedOn: "2026-12-22", depositedOn: null });
  });

  it("opens two debts when it bounces, closed one at a time", () => {
    const bounced = run(passed(), { type: "bounce", on: "2026-12-22", reason: "Not enough funds" });
    expect(bounced).toMatchObject({ status: "bounced", supplierClaim: "open", passedToId: "supplier" });
    expect(possibleSteps(bounced)).toEqual(["settle", "present_again", "pay_supplier"]);

    const supplierPaid = run(bounced, { type: "pay_supplier", on: "2026-12-23", how: "cash" });
    expect(supplierPaid).toMatchObject({ status: "bounced", supplierClaim: "paid" });

    const customerPaid = run(supplierPaid, { type: "settle", on: "2026-12-24", how: "transfer" });
    expect(customerPaid).toMatchObject({ status: "settled", supplierClaim: "paid" });
    expect(possibleSteps(customerPaid)).toEqual([]);
  });

  it("closes the supplier's claim when the supplier presents it again", () => {
    const again = run(passed(), { type: "bounce", on: "2026-12-22", reason: "Other" }, { type: "present_again", on: today, by: "supplier" });
    expect(again).toMatchObject({ status: "passed_on", supplierClaim: "none" });
  });

  it("can be taken back", () => {
    expect(run(passed(), { type: "take_back" })).toMatchObject({ status: "in_hand", passedToId: null, passedOn: null });
  });
});

describe("our own cheque", () => {
  it("can bounce and be promised for a later day", () => {
    const own = cheque({ direction: "issued", status: "issued" });
    const end = run(own, { type: "bounce", on: "2026-12-21", reason: "Not enough funds" }, { type: "present_again", on: "2027-01-05", by: "supplier" });
    expect(end).toMatchObject({ status: "issued", holdUntil: "2027-01-05", bounceCount: 1 });
  });

  it("cannot be deposited or passed on by us", () => {
    expect(possibleSteps(cheque({ direction: "issued", status: "issued" }))).toEqual(["clear", "bounce", "hold", "cancel"]);
  });
});

it("knows the last day a bank will take a cheque", () => {
  expect(lastValidDay("2026-12-24", 6)).toBe("2027-06-23");
  expect(lastValidDay("2026-08-31", 6)).toBe("2027-02-27");
});

describe("twelve cheques in one go", () => {
  it("runs the numbers on and keeps the leading zeros", () => {
    expect(nextChequeNo("000199")).toBe("000200");
    expect(nextChequeNo("AB-099")).toBe("AB-100");
    expect(nextChequeNo("99999999999999999999")).toBe("100000000000000000000");
    expect(nextChequeNo("no digits")).toBe("");
  });

  it("puts one in every month, even from the 31st", () => {
    const rows = buildSeries({ chequeNo: "001245", date: "2027-01-31" }, 12);
    expect(rows).toHaveLength(12);
    expect(rows.slice(0, 4)).toEqual([
      { chequeNo: "001245", date: "2027-01-31" },
      { chequeNo: "001246", date: "2027-02-28" },
      { chequeNo: "001247", date: "2027-03-31" },
      { chequeNo: "001248", date: "2027-04-30" },
    ]);
    expect(rows.at(-1)).toEqual({ chequeNo: "001256", date: "2027-12-31" });
  });
});

describe("a customer's record", () => {
  const base = { chequeDate: "2026-10-01", amount: 100, bounceCount: 0, holdCount: 0 };

  it("separates on time, late and bounced", () => {
    const record = summariseRecord([
      { ...base, status: "cleared", chequeDate: "2026-10-04" },
      { ...base, status: "cleared", holdCount: 1, chequeDate: "2026-10-03" },
      { ...base, status: "cleared", bounceCount: 1, chequeDate: "2026-10-02" },
      { ...base, status: "bounced", bounceCount: 2, amount: 400 },
      { ...base, status: "in_hand" },
      { ...base, status: "returned" },
    ]);
    expect(record).toMatchObject({ onTime: 1, late: 1, bounced: 2, open: 1, finished: 4, onTimeRate: 25, bouncedAmount: 500 });
    expect(record.recent).toEqual(["bounced", "bounced", "late", "on_time"]);
  });

  it("does not judge a customer with no finished cheques", () => {
    expect(summariseRecord([{ ...base, status: "in_hand" }]).onTimeRate).toBeNull();
  });
});

describe("WhatsApp numbers", () => {
  it.each([
    ["0300-1234567", "92", "923001234567"],
    ["+92 300 1234567", "92", "923001234567"],
    ["0092 300 1234567", "92", "923001234567"],
    ["923001234567", "92", "923001234567"],
    ["300 1234567", "92", "923001234567"],
    ["050 123 4567", "971", "971501234567"],
    ["+44 7700 900123", "92", "447700900123"],
  ])("reads %s", (typed, dial, expected) => {
    expect(toWhatsAppNumber(typed, dial)).toBe(expected);
  });

  it("gives nothing for something that is not a number", () => {
    expect(toWhatsAppNumber("shop", "92")).toBeNull();
    expect(toWhatsAppNumber("", "92")).toBeNull();
    expect(toWhatsAppNumber(null, "92")).toBeNull();
  });
});
