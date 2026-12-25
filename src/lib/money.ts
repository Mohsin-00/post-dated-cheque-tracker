/** Amounts are whole numbers of the smallest unit (paisa, fils), so sums never drift. */

export type Grouping = "lakh" | "thousand";

export interface Currency {
  code: string;
  symbol: string;
  decimals: number;
  unit: [one: string, many: string];
  subunit: [one: string, many: string];
}

export const CURRENCIES = {
  PKR: { code: "PKR", symbol: "Rs", decimals: 2, unit: ["Rupee", "Rupees"], subunit: ["Paisa", "Paisa"] },
  INR: { code: "INR", symbol: "₹", decimals: 2, unit: ["Rupee", "Rupees"], subunit: ["Paisa", "Paise"] },
  AED: { code: "AED", symbol: "AED", decimals: 2, unit: ["Dirham", "Dirhams"], subunit: ["Fils", "Fils"] },
  SAR: { code: "SAR", symbol: "SAR", decimals: 2, unit: ["Riyal", "Riyals"], subunit: ["Halala", "Halalas"] },
  OMR: { code: "OMR", symbol: "OMR", decimals: 3, unit: ["Rial", "Rials"], subunit: ["Baisa", "Baisa"] },
  QAR: { code: "QAR", symbol: "QAR", decimals: 2, unit: ["Riyal", "Riyals"], subunit: ["Dirham", "Dirhams"] },
  KWD: { code: "KWD", symbol: "KWD", decimals: 3, unit: ["Dinar", "Dinars"], subunit: ["Fils", "Fils"] },
  BHD: { code: "BHD", symbol: "BHD", decimals: 3, unit: ["Dinar", "Dinars"], subunit: ["Fils", "Fils"] },
  BDT: { code: "BDT", symbol: "Tk", decimals: 2, unit: ["Taka", "Taka"], subunit: ["Poisha", "Poisha"] },
  LKR: { code: "LKR", symbol: "Rs", decimals: 2, unit: ["Rupee", "Rupees"], subunit: ["Cent", "Cents"] },
  PHP: { code: "PHP", symbol: "₱", decimals: 2, unit: ["Peso", "Pesos"], subunit: ["Centavo", "Centavos"] },
  MYR: { code: "MYR", symbol: "RM", decimals: 2, unit: ["Ringgit", "Ringgit"], subunit: ["Sen", "Sen"] },
  KES: { code: "KES", symbol: "KSh", decimals: 2, unit: ["Shilling", "Shillings"], subunit: ["Cent", "Cents"] },
  NGN: { code: "NGN", symbol: "₦", decimals: 2, unit: ["Naira", "Naira"], subunit: ["Kobo", "Kobo"] },
  GBP: { code: "GBP", symbol: "£", decimals: 2, unit: ["Pound", "Pounds"], subunit: ["Penny", "Pence"] },
} satisfies Record<string, Currency>;

export type CurrencyCode = keyof typeof CURRENCIES;

export interface MoneyStyle {
  currency: CurrencyCode;
  grouping: Grouping;
}

export const MAX_AMOUNT = 1_000_000_000_000_000;

function groupDigits(digits: string, grouping: Grouping): string {
  if (digits.length <= 3) return digits;
  if (grouping === "thousand") return digits.replace(/\B(?=(\d{3})+$)/g, ",");
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ",");
  return `${head},${digits.slice(-3)}`;
}

/** 12,50,000 or 1,250,000. The fraction is shown only when there is one. */
export function formatNumber(minor: number, style: MoneyStyle): string {
  const { decimals } = CURRENCIES[style.currency];
  const digits = String(Math.abs(Math.round(minor))).padStart(decimals + 1, "0");
  const whole = groupDigits(digits.slice(0, -decimals), style.grouping);
  const fraction = digits.slice(-decimals);
  const text = Number(fraction) === 0 ? whole : `${whole}.${fraction}`;
  return minor < 0 ? `\u2212${text}` : text;
}

/** Rs 12,50,000 with a space that does not break across lines. */
export function formatMoney(minor: number, style: MoneyStyle): string {
  const { symbol } = CURRENCIES[style.currency];
  const number = formatNumber(Math.abs(minor), style);
  const gap = /[a-z]$/i.test(symbol) ? "\u00a0" : "";
  return `${minor < 0 ? "\u2212" : ""}${symbol}${gap}${number}`;
}

/** Reads what people type or paste: "1,25,000", "Rs. 125000/-", "125000.50". */
export function parseAmount(input: string | number, currency: CurrencyCode): number | null {
  const { decimals } = CURRENCIES[currency];
  let text = typeof input === "number" ? (Number.isFinite(input) ? String(input) : "") : input.trim();
  if (typeof input === "number" && /e/i.test(text)) text = input.toFixed(decimals);
  text = text
    // The dot in "Rs." belongs to the abbreviation. Left in place it would turn 1,25,000 into 0.125.
    .replace(/^[a-z₹₱₦£]+\.?\s*/i, "")
    .replace(/\/[-=]*\s*$/, "")
    .replace(/\s*(only|[a-z₹₱₦£]+\.?)$/i, "");
  // 45.000,00 and 45.000 are forty-five thousand in some countries. Better to ask than to be wrong by a thousand times.
  if (/\..*,/.test(text) || (typeof input === "string" && decimals < 3 && /\.\d{3}$/.test(text))) return null;
  text = text.replace(/[,\s_\u00a0]/g, "");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(text)) return null;
  const [whole = "0", fraction = ""] = text.split(".");
  // Spreadsheets hand over values like 1250.4999999. Round to the smallest unit.
  const scaled = Math.round(Number(`${whole || "0"}.${fraction || "0"}`) * 10 ** decimals);
  return Number.isSafeInteger(scaled) && scaled <= MAX_AMOUNT ? scaled : null;
}

/** 5 lakh, 1.2 crore, 50k, 1.2m. For places where the exact figure is not the point, such as a chart axis. */
export function formatShort(minor: number, { currency, grouping }: MoneyStyle): string {
  const major = Math.abs(minor) / 10 ** CURRENCIES[currency].decimals;
  const units: [number, string][] = grouping === "lakh" ? [[1e7, " crore"], [1e5, " lakh"], [1e3, "k"]] : [[1e9, "bn"], [1e6, "m"], [1e3, "k"]];
  const [size, word] = units.find(([unit]) => major >= unit) ?? [1, ""];
  return `${minor < 0 ? "\u2212" : ""}${Math.round((major / size) * 100) / 100}${word}`;
}

/** The plain number a text box should hold for editing: 125000 or 125000.5 */
export function toInputValue(minor: number, currency: CurrencyCode): string {
  return String(minor / 10 ** CURRENCIES[currency].decimals);
}

const ONES = [
  "", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

const SCALES: Record<Grouping, [size: number, name: string][]> = {
  lakh: [[10_000_000, "crore"], [100_000, "lakh"], [1_000, "thousand"], [100, "hundred"]],
  thousand: [[1_000_000_000_000, "trillion"], [1_000_000_000, "billion"], [1_000_000, "million"], [1_000, "thousand"], [100, "hundred"]],
};

function wholeInWords(value: number, grouping: Grouping): string {
  if (value === 0) return "";
  if (value < 20) return ONES[value]!;
  if (value < 100) return `${TENS[Math.floor(value / 10)]}${value % 10 ? `-${ONES[value % 10]}` : ""}`;
  for (const [size, name] of SCALES[grouping]) {
    if (value >= size) {
      const rest = wholeInWords(value % size, grouping);
      return `${wholeInWords(Math.floor(value / size), grouping)} ${name}${rest ? ` ${rest}` : ""}`;
    }
  }
  return "";
}

/** The line a bank expects on a cheque or deposit slip: "Rupees two lakh fifty thousand only". */
export function amountInWords(minor: number, style: MoneyStyle): string {
  const currency = CURRENCIES[style.currency];
  const scale = 10 ** currency.decimals;
  const whole = Math.floor(minor / scale);
  const fraction = minor % scale;
  const pieces: string[] = [];
  if (whole > 0) pieces.push(`${currency.unit[whole === 1 ? 0 : 1]} ${wholeInWords(whole, style.grouping)}`);
  if (fraction > 0) {
    pieces.push(`${currency.subunit[fraction === 1 ? 0 : 1].toLowerCase()} ${wholeInWords(fraction, style.grouping)}`);
  }
  return pieces.length === 0 ? "" : `${pieces.join(" and ")} only`;
}
