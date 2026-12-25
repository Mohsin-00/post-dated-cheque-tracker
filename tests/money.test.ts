import { describe, expect, it } from "vitest";
import { amountInWords, formatMoney, formatShort, formatNumber, parseAmount, toInputValue, type MoneyStyle } from "@/lib/money";

const pkr: MoneyStyle = { currency: "PKR", grouping: "lakh" };
const aed: MoneyStyle = { currency: "AED", grouping: "thousand" };
const kwd: MoneyStyle = { currency: "KWD", grouping: "thousand" };

describe("short amounts for a chart axis", () => {
  it("uses lakh and crore, or thousands and millions", () => {
    const lakh = { currency: "PKR", grouping: "lakh" } as const;
    expect([0, 50_000_00, 7_50_000_00, 1_20_00_000_00, -2_00_000_00].map((minor) => formatShort(minor, lakh))).toEqual(["0", "50k", "7.5 lakh", "1.2 crore", "\u22122 lakh"]);
    const thousand = { currency: "AED", grouping: "thousand" } as const;
    expect([800_00, 250_000_00, 1_250_000_00].map((minor) => formatShort(minor, thousand))).toEqual(["800", "250k", "1.25m"]);
  });
});

describe("writing amounts", () => {
  it("groups in lakh or in thousands", () => {
    expect(formatNumber(125_000_000, pkr)).toBe("12,50,000");
    expect(formatNumber(125_000_000, aed)).toBe("1,250,000");
    expect(formatNumber(1_234_567_890_00, pkr)).toBe("1,23,45,67,890");
    expect(formatNumber(99_900, pkr)).toBe("999");
  });

  it("shows a fraction only when there is one", () => {
    expect(formatNumber(1_050, aed)).toBe("10.50");
    expect(formatNumber(5, aed)).toBe("0.05");
    expect(formatNumber(1_500, kwd)).toBe("1.500");
    expect(formatNumber(0, pkr)).toBe("0");
  });

  it("puts the minus sign first", () => {
    expect(formatMoney(-140_000_00, pkr)).toBe("\u2212Rs\u00a01,40,000");
    expect(formatMoney(250_00, { currency: "GBP", grouping: "thousand" })).toBe("£250");
  });
});

describe("reading amounts", () => {
  it.each([
    ["125000", 125_000_00],
    ["1,25,000", 125_000_00],
    ["Rs. 1,25,000/-", 125_000_00],
    ["Rs 125000/=", 125_000_00],
    ["Rs.500", 500_00],
    ["₹ 2,50,000", 250_000_00],
    ["AED 1,250.75", 1_250_75],
    ["PKR 125000.50", 125_000_50],
    ["125 000", 125_000_00],
    ["  .5 ", 50],
    ["1250 only", 1_250_00],
  ])("reads %s", (text, minor) => {
    expect(parseAmount(text, "PKR")).toBe(minor);
  });

  it.each(["", "abc", "12.5.6", "-500", "(500)", "Rs -500", "1e9", "ten", "45.000,00", "45.000"])("refuses %s", (text) => {
    expect(parseAmount(text, "PKR")).toBeNull();
  });

  it("copes with how spreadsheets store numbers", () => {
    expect(parseAmount(1250.4999999999998, "PKR")).toBe(1_250_50);
    expect(parseAmount(0.1 + 0.2, "PKR")).toBe(30);
    expect(parseAmount(1250.555, "KWD")).toBe(1_250_555);
    expect(parseAmount("1,250.500", "KWD")).toBe(1_250_500);
    expect(parseAmount(Number.NaN, "PKR")).toBeNull();
  });

  it("goes back into a text box unchanged", () => {
    expect(toInputValue(125_000_00, "PKR")).toBe("125000");
    expect(toInputValue(125_000_50, "PKR")).toBe("125000.5");
  });
});

describe("amounts in words", () => {
  it("uses lakh and crore where people do", () => {
    expect(amountInWords(250_000_00, pkr)).toBe("Rupees two lakh fifty thousand only");
    expect(amountInWords(12_345_678_00, pkr)).toBe(
      "Rupees one crore twenty-three lakh forty-five thousand six hundred seventy-eight only",
    );
    expect(amountInWords(250_000_00, aed)).toBe("Dirhams two hundred fifty thousand only");
  });

  it("handles small change", () => {
    expect(amountInWords(1_00, pkr)).toBe("Rupee one only");
    expect(amountInWords(1_200_75, aed)).toBe("Dirhams one thousand two hundred and fils seventy-five only");
    expect(amountInWords(0, pkr)).toBe("");
  });
});
