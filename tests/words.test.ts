import { describe, expect, it } from "vitest";
import { historyDetails, historyTitle } from "@/lib/history-text";
import { customerMessage, depositMessage, statementMessage, supplierMessage, whatsAppLink, type MessageCheque, type MessageContext } from "@/lib/messages";

const money = { currency: "PKR", grouping: "lakh" } as const;
const context: MessageContext = {
  businessName: "Bagh Street Fabrics", money, today: "2026-12-24", calendar: { closedWeekdays: [0, 6], holidays: new Set() },
};
const cheque: MessageCheque = {
  direction: "received", status: "in_hand", chequeNo: "00090422", bank: "MCB Bank", amount: 295_000_00, chequeDate: "2026-12-26",
  holdUntil: null, bouncedOn: null, bounceReason: null, supplierClaim: "none",
};

describe("WhatsApp messages", () => {
  it("reminds a customer of the day it really goes to the bank", () => {
    // Dated on a Saturday, so it goes in on Monday.
    expect(customerMessage(cheque, "Madina Garments", context)).toBe(
      "Dear Madina Garments,\n\nWe will deposit your cheque no. 00090422 of MCB Bank for Rs 2,95,000, dated 26 Dec 2026, on Monday 28 December 2026. " +
        "Please keep the amount ready in your account.\n\nThank you,\nBagh Street Fabrics",
    );
  });

  it("tells a customer that a cheque came back, and why", () => {
    const bounced = { ...cheque, status: "bounced" as const, bouncedOn: "2026-12-29", bounceReason: "Not enough funds" };
    expect(customerMessage(bounced, "Madina Garments", context)).toContain("came back unpaid on 29 Dec 2026. The bank gave this reason: not enough funds.");
    expect(customerMessage({ ...bounced, bounceReason: "Other" }, "Madina Garments", context)).not.toContain("reason");
    expect(supplierMessage({ ...bounced, supplierClaim: "open" }, "Ravi Dyeing", context)).toContain("We will settle the amount with you ourselves");
  });

  it("adds up a statement and a deposit slip", () => {
    const text = statementMessage([cheque, { ...cheque, status: "bounced", amount: 5_000_00 }, { ...cheque, status: "cleared" }], "Madina", context);
    expect(text).toContain("Came back unpaid:\n00090422, MCB Bank, 26 Dec 2026: Rs 5,000\nTotal Rs 5,000");
    expect(text).toContain("Still to clear:");
    expect(text.match(/00090422/g)).toHaveLength(2);
    expect(depositMessage([cheque, cheque], ["A", "B"], "2026-12-28", "Shop account", context)).toContain("Total: 2 cheques, Rs 5,90,000");
  });

  it("makes a link WhatsApp understands, with or without a number", () => {
    expect(whatsAppLink("923001234567", "a & b\nc")).toBe("https://wa.me/923001234567?text=a%20%26%20b%0Ac");
    expect(whatsAppLink(null, "hello")).toBe("https://wa.me/?text=hello");
  });
});

describe("history in words", () => {
  const row = (action: string, changes: Parameters<typeof historyTitle>[0]["changes"] = [], subject = "cheque") => ({ subject, action, changes });

  it("says what happened", () => {
    expect(historyTitle(row("create"), money, 12)).toBe("Added 12 cheques");
    expect(historyTitle(row("bounce", [
      { field: "bouncedOn", from: null, to: "2026-12-29" }, { field: "bounceReason", from: null, to: "Not enough funds" },
    ]), money)).toBe("Bounced on 29 Dec 2026: not enough funds");
    expect(historyTitle(row("deposit", [
      { field: "accountId", from: null, to: "x1", toLabel: "Shop account" }, { field: "depositedOn", from: null, to: "2026-12-28" },
    ]), money)).toBe("Deposited in Shop account on 28 Dec 2026");
    expect(historyTitle(row("settle", [{ field: "settledOn", from: null, to: "2026-12-30" }, { field: "settledHow", from: null, to: "transfer" }]), money)).toBe(
      "Paid on 30 Dec 2026 by bank transfer",
    );
    expect(historyTitle(row("join", [{ field: "role", from: null, to: "staff" }], "team"), money)).toBe("Joined as staff");
  });

  it("shows before and after for an edit", () => {
    expect(historyDetails(row("edit", [
      { field: "amount", from: 250_000_00, to: 205_000_00 },
      { field: "personId", from: "a", to: "b", fromLabel: "Noor", toLabel: "Madina" },
      { field: "note", from: null, to: "Call first" },
    ]), money)).toEqual([
      { label: "Amount", from: "Rs\u00a02,50,000", to: "Rs\u00a02,05,000" },
      { label: "Name", from: "Noor", to: "Madina" },
      { label: "Note", from: "empty", to: "Call first" },
    ]);
    expect(historyDetails(row("clear"), money)).toEqual([]);
  });
});
