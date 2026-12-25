import { addBankingDays, type BankCalendar } from "./calendar";
import { STATUS_LABEL, STATUSES_FOR, type ChequeState, type Direction, type Status } from "./cheque";
import { addDays, isIsoDate, makeDate, type IsoDate } from "./dates";
import { parseAmount, type CurrencyCode } from "./money";

/** What a cell of a spreadsheet can hold. */
export type Cell = string | number | boolean | Date | null | undefined;

/** The columns of a cheque file. Exports use the same names, so an exported file can be imported again. */
export const COLUMN_NAME = {
  direction: "Type",
  chequeNo: "Cheque number",
  personName: "Name",
  bank: "Bank",
  chequeDate: "Cheque date",
  amount: "Amount",
  status: "Status",
  givenOn: "Received or given on",
  reference: "Bill or invoice",
  holdUntil: "Waiting until",
  passedTo: "Passed on to",
  depositedOn: "Deposited on",
  clearedOn: "Cleared on",
  bouncedOn: "Bounced on",
  settledOn: "Paid on",
  phone: "Phone",
  note: "Note",
} as const;

export type Column = keyof typeof COLUMN_NAME;
export const COLUMNS = Object.keys(COLUMN_NAME) as Column[];
export const NEEDED: readonly Column[] = ["chequeNo", "personName", "chequeDate", "amount"];

/** Which column of the file holds what, by position. */
export type Mapping = Partial<Record<Column, number>>;

export const MAX_IMPORT = 2000;

/* ---------- headings ---------- */

const CHEQUE = "(?:cheque|check|chq|cheq|cq|pdc|instrument|inst)s?";
const MONEY = "(?:rs|rupees|pkr|inr|aed|sar|omr|qar|bhd|kwd|bdt|lkr|egp|kes|ngn|dhs|in rs)";

/** Headings as people write them: "Chq. No.", "Party Name", "Amount (Rs.)", "Due Date". */
const HEADINGS: [Column, RegExp][] = [
  ["direction", /^(type|direction|in or out|in out|received or issued|received issued|cheque type)$/],
  ["chequeNo", new RegExp(`^${CHEQUE}(?: (?:no|nos|num|number))?$`)],
  ["chequeDate", new RegExp(`^(?:(?:${CHEQUE}|due|maturity|post) ?(?:date|dated|on)|due|dated|maturity|date (?:of|on)(?: the)? ${CHEQUE})$`)],
  ["amount", new RegExp(`^(?:(?:${CHEQUE}|total|net) )?(?:amount|amt|value)(?: ${MONEY})?$|^${MONEY}$`)],
  ["status", new RegExp(`^(?:${CHEQUE} )?(?:status|state|result)$`)],
  ["passedTo", /^(passed( on)? to|endorsed to|transferred to|forwarded to|given to supplier)$/],
  ["personName", /^(name|names|(party|customer|supplier|client|vendor|drawer|payee|dealer|company|shop)( name)?|from|to|pay to|paid to|received from|issued to|account title)$/],
  ["bank", /^(bank|bank name|name of bank|drawn on|drawee bank|issuing bank|bank and branch|bank branch)$/],
  ["givenOn", /^(received or given on|(received|receiving|receipt|given|issue|issued|entry) (date|on)|date (received|given|issued))$/],
  ["reference", /^((bill|invoice|inv)( (no|number))?|bill or invoice|ref|ref no|reference|against|what for|purpose|description|details|particulars|narration)$/],
  ["holdUntil", /^(waiting until|wait until|hold until|new date|extended to)$/],
  ["depositedOn", /^(deposited on|deposit date|date deposited|deposited)$/],
  ["clearedOn", /^(cleared on|clearing date|clearance date|date cleared|cleared date)$/],
  ["bouncedOn", /^(bounced on|bounce date|date bounced|returned on|return date|dishonou?red on)$/],
  ["settledOn", /^(paid on|payment date|date paid|settled on)$/],
  ["phone", /^(phone|mobile|mob|cell|contact|whatsapp|telephone|tel)( (no|number))?$/],
  ["note", /^(notes?|remarks?|comments?|memo)$/],
];

function words(cell: Cell): string {
  return text(cell).toLowerCase().replace(/#/g, " no ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function guessColumns(headings: readonly Cell[]): Mapping {
  const mapping: Mapping = {};
  let plainDate: number | undefined;
  headings.forEach((heading, index) => {
    const name = words(heading);
    if (name === "date") plainDate ??= index;
    const column = HEADINGS.find(([key, pattern]) => mapping[key] === undefined && pattern.test(name))?.[0];
    if (column) mapping[column] = index;
  });
  // "Date" next to "Due date" is the day it was written down. On its own it is the date on the cheque.
  if (plainDate !== undefined) {
    if (mapping.chequeDate === undefined) mapping.chequeDate = plainDate;
    else mapping.givenOn ??= plainDate;
  }
  return mapping;
}

/** The row with the headings. Many files start with a title or an empty row. Gives -1 when there are none. */
export function findHeadings(rows: readonly (readonly Cell[])[]): number {
  let best = -1;
  let most = 1;
  rows.slice(0, 20).forEach((row, index) => {
    const found = Object.keys(guessColumns(row)).length;
    if (found > most) [best, most] = [index, found];
  });
  return best;
}

/** A, B, C … Z, AA, as a spreadsheet shows them. */
export function columnLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26);
}

/* ---------- cells ---------- */

function text(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (cell instanceof Date) return Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10);
  // Exports put a quote in front of text that a spreadsheet would take for a formula.
  return String(cell).replace(/^'(?=[=+\-@])/, "").replace(/\s+/g, " ").trim();
}

export type DateOrder = "dmy" | "mdy";

const NUMBERS = /^(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4}|\d{2})(?:[ T,].*)?$/;
const YEAR_FIRST = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?:[ T].*)?$/;
const DAY_WORD = /^(\d{1,2})(?:st|nd|rd|th)?[ \-/.,]*([a-z]{3,9})\.?[ \-/.,]*(\d{4}|\d{2})$/i;
const WORD_DAY = /^([a-z]{3,9})\.?[ \-/.,]*(\d{1,2})(?:st|nd|rd|th)?[ \-/.,]+(\d{4}|\d{2})$/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const fullYear = (year: string) => (year.length === 2 ? 2000 + Number(year) : Number(year));

/** Whether 05/01/2027 means 5 January or 1 May. Settled by any date in the column that can only be read one way. */
export function guessOrder(cells: readonly Cell[]): { order: DateOrder; sure: boolean } | null {
  let seen = false;
  for (const cell of cells) {
    const match = typeof cell === "string" ? NUMBERS.exec(text(cell)) : null;
    if (!match) continue;
    seen = true;
    if (Number(match[1]) > 12) return { order: "dmy", sure: true };
    if (Number(match[2]) > 12) return { order: "mdy", sure: true };
  }
  return seen ? { order: "dmy", sure: false } : null;
}

export function readDate(cell: Cell, order: DateOrder): IsoDate | null {
  // Spreadsheets count days from the end of 1899. Such numbers show up when a date cell is formatted as a number.
  if (typeof cell === "number") return cell >= 20_000 && cell < 80_000 ? addDays("1899-12-30", Math.floor(cell)) : null;
  const value = text(cell);
  let match = YEAR_FIRST.exec(value);
  if (match) return makeDate(Number(match[1]), Number(match[2]), Number(match[3]));
  match = NUMBERS.exec(value);
  if (match) {
    const [first, second] = [Number(match[1]), Number(match[2])];
    return order === "dmy" ? makeDate(fullYear(match[3]!), second, first) : makeDate(fullYear(match[3]!), first, second);
  }
  const month = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  match = DAY_WORD.exec(value);
  if (match) return month(match[2]!) > 0 ? makeDate(fullYear(match[3]!), month(match[2]!), Number(match[1])) : null;
  match = WORD_DAY.exec(value);
  if (match) return month(match[1]!) > 0 ? makeDate(fullYear(match[3]!), month(match[1]!), Number(match[2])) : null;
  return null;
}

const STATUS_WORDS: [Status, RegExp][] = [
  ["settled", /^(bounced then paid|bounced paid|bounced and paid|settled)$/],
  ["returned", /^(given back|returned to (the )?(customer|party))$/],
  ["in_hand", /^(in hand|on hand|hand|pending|open|hold|holding|not deposited|pdc|post dated|due|new)$/],
  ["deposited", /^(at the bank|at bank|in bank|deposited|in clearing|under clearing|sent to bank|presented)$/],
  ["passed_on", /^(passed on|endorsed|transferred|forwarded|given to supplier)$/],
  ["issued", /^(not cashed yet|not cashed|outstanding|issued|unpresented|not presented)$/],
  ["cleared", /^(cleared?|paid|passed|honou?red|reali[sz]ed|encashed|cashed|done|ok|credited|debited)$/],
  ["bounced", /^(bounced?|returned?|dishonou?red|unpaid|rejected)$/],
  ["cancelled", /^(cancell?ed|cancel|void|stopped|stop payment)$/],
];

/** The same word can mean different things for a cheque that came in and one that went out. */
const OTHER_SIDE: Record<Direction, Partial<Record<Status, Status>>> = {
  received: { issued: "in_hand", cancelled: "returned" },
  issued: { in_hand: "issued", deposited: "issued", passed_on: "issued", returned: "cancelled" },
};

export function readStatus(cell: Cell, direction: Direction): Status | null {
  const name = words(cell);
  if (name === "") return direction === "received" ? "in_hand" : "issued";
  const status = STATUS_WORDS.find(([, pattern]) => pattern.test(name))?.[0];
  return status ? (OTHER_SIDE[direction][status] ?? status) : null;
}

const IN = /^(in|received|receive|receivable|incoming|customer|from customer|r)$/;
const OUT = /^(out|issued|issue|payable|outgoing|supplier|to supplier|given|written|ours|own|i|p)$/;

/* ---------- rows ---------- */

/** One line of the file, read. The server works from the same values. */
export interface ImportRow {
  direction: Direction;
  chequeNo: string;
  personName: string;
  bank: string;
  chequeDate: IsoDate;
  amount: number;
  status: Status;
  givenOn: IsoDate | null;
  reference: string | null;
  holdUntil: IsoDate | null;
  passedTo: string | null;
  depositedOn: IsoDate | null;
  clearedOn: IsoDate | null;
  bouncedOn: IsoDate | null;
  settledOn: IsoDate | null;
  phone: string | null;
  note: string | null;
}

export interface ImportRules {
  currency: CurrencyCode;
  today: IsoDate;
  calendar: BankCalendar;
  clearingDays: number;
}

export interface ReadLine {
  /** The number at the left edge of the spreadsheet. */
  line: number;
  row: Partial<ImportRow>;
  problems: string[];
}

export interface ReadOptions {
  mapping: Mapping;
  order: DateOrder;
  /** For files without a column that says it. */
  direction: Direction;
  rules: ImportRules;
}

/** Reads every line under the headings. Empty lines and totals are left out. */
export function readLines(rows: readonly (readonly Cell[])[], headings: number, options: ReadOptions): ReadLine[] {
  const lines: ReadLine[] = [];
  rows.forEach((cells, index) => {
    if (index <= headings || cells.every((cell) => text(cell) === "")) return;
    if (isTotal(cells, options.mapping)) return;
    lines.push(readLine(cells, index + 1, options));
  });
  return lines;
}

function isTotal(cells: readonly Cell[], mapping: Mapping): boolean {
  const at = (column: Column) => (mapping[column] === undefined ? "" : text(cells[mapping[column]!]));
  return at("chequeNo") === "" && at("chequeDate") === "" && cells.some((cell) => /^(grand |sub ?)?total\b/i.test(text(cell)));
}

function readLine(cells: readonly Cell[], line: number, { mapping, order, direction: usual, rules }: ReadOptions): ReadLine {
  const problems: string[] = [];
  const cell = (column: Column): Cell => (mapping[column] === undefined ? null : cells[mapping[column]!]);
  const say = (column: Column, max: number) => {
    const value = text(cell(column));
    if (value.length > max) problems.push(`${COLUMN_NAME[column]} is longer than ${max} letters`);
    return value.slice(0, max);
  };
  const day = (column: Column): IsoDate | null => {
    const value = cell(column);
    if (text(value) === "") return null;
    const date = readDate(value, order);
    if (!date) problems.push(`${COLUMN_NAME[column]}: \u201c${text(value).slice(0, 24)}\u201d is not a date`);
    return date;
  };

  const typed = words(cell("direction"));
  const direction: Direction = IN.test(typed) ? "received" : OUT.test(typed) ? "issued" : usual;
  if (typed !== "" && !IN.test(typed) && !OUT.test(typed)) problems.push(`Type \u201c${typed.slice(0, 24)}\u201d should be Received or Issued`);

  const chequeNo = say("chequeNo", 20).replace(/^(\d+)\.0+$/, "$1");
  if (chequeNo === "") problems.push("No cheque number");
  else if (/^\d(\.\d+)?e\+?\d+$/i.test(chequeNo)) problems.push(`The spreadsheet has shortened the cheque number to ${chequeNo}`);
  else if (!/^[\p{L}\p{N}][\p{L}\p{N}/ -]*$/u.test(chequeNo)) problems.push(`\u201c${chequeNo}\u201d is not a cheque number`);

  const personName = say("personName", 80);
  if (personName === "") problems.push("No name");

  const chequeDate = day("chequeDate");
  if (!chequeDate && text(cell("chequeDate")) === "") problems.push("No cheque date");

  const amountCell = cell("amount");
  const amount = typeof amountCell === "number" || typeof amountCell === "string" ? parseAmount(amountCell, rules.currency) : null;
  if (text(amountCell) === "" || amount === 0) problems.push("No amount");
  else if (amount === null) problems.push(`\u201c${text(amountCell).slice(0, 24)}\u201d is not an amount`);

  const status = readStatus(cell("status"), direction);
  if (!status) problems.push(`Status \u201c${text(cell("status")).slice(0, 24)}\u201d is not one of ours`);

  const row: Partial<ImportRow> = {
    direction, chequeNo, personName,
    bank: say("bank", 60),
    chequeDate: chequeDate ?? undefined,
    amount: amount || undefined,
    status: status ?? undefined,
    givenOn: day("givenOn"),
    reference: say("reference", 60) || null,
    holdUntil: day("holdUntil"),
    passedTo: say("passedTo", 80) || null,
    depositedOn: day("depositedOn"),
    clearedOn: day("clearedOn"),
    bouncedOn: day("bouncedOn"),
    settledOn: day("settledOn"),
    phone: say("phone", 30) || null,
    note: say("note", 500) || null,
  };
  if (problems.length === 0) {
    const checked = progressOf(row as ImportRow, rules);
    if (!checked.ok) problems.push(checked.problem);
  }
  return { line, row, problems };
}

type Progress = Partial<Omit<ChequeState, "direction" | "chequeDate">> & { status: Status };

/**
 * Works out how far along a cheque is. Files rarely hold every date, so missing ones are filled in the way
 * a cheque normally goes: deposited on its date, cleared a few bank days later.
 */
export function progressOf(row: ImportRow, rules: ImportRules): { ok: true; progress: Progress } | { ok: false; problem: string } {
  const { chequeDate, passedTo, direction } = row;
  const { today } = rules;
  const refuse = (problem: string) => ({ ok: false as const, problem });
  const status = row.status === "in_hand" && passedTo ? "passed_on" : row.status;
  if (!STATUSES_FOR[direction].includes(status)) {
    return refuse(`A cheque ${direction === "issued" ? "you wrote" : "from a customer"} cannot be \u201c${STATUS_LABEL[status].toLowerCase()}\u201d`);
  }

  const past: [Column, IsoDate | null][] = [
    ["depositedOn", row.depositedOn], ["clearedOn", row.clearedOn], ["bouncedOn", row.bouncedOn], ["settledOn", row.settledOn],
  ];
  const wrong = past.find(([, date]) => date !== null && date > today);
  if (wrong) return refuse(`${COLUMN_NAME[wrong[0]]} is a day that has not come yet`);
  const happened: Status[] = ["deposited", "cleared", "bounced", "settled"];
  if (happened.includes(status) && chequeDate > today) {
    return refuse(`Its date has not come yet, so it cannot be \u201c${STATUS_LABEL[status].toLowerCase()}\u201d`);
  }
  if (status === "passed_on" && !passedTo) return refuse("Passed on, but not to whom");

  const waiting = row.holdUntil && row.holdUntil > chequeDate ? { holdUntil: row.holdUntil, holdCount: 1 } : {};
  const earlier = (date: IsoDate) => (date < today ? date : today);
  const passed = passedTo && direction === "received" ? { passedOn: earlier(row.givenOn && row.givenOn > chequeDate ? row.givenOn : chequeDate) } : null;
  const deposited = row.depositedOn ?? chequeDate;
  const clears = earlier(addBankingDays(deposited, rules.clearingDays, rules.calendar));
  const bounced = { bouncedOn: row.bouncedOn ?? clears, bounceCount: 1, ...(passed ?? (direction === "received" ? { depositedOn: deposited } : {})) };

  switch (status) {
    case "in_hand":
    case "issued":
      return { ok: true, progress: { status, ...waiting } };
    case "passed_on":
      return { ok: true, progress: { status, ...waiting, ...passed } };
    case "deposited":
      return { ok: true, progress: { status, ...waiting, depositedOn: deposited } };
    case "cleared":
      return {
        ok: true,
        progress: { status, ...waiting, clearedOn: row.clearedOn ?? clears, ...(passed ?? (direction === "received" ? { depositedOn: deposited } : {})) },
      };
    case "bounced":
      return { ok: true, progress: { status, ...waiting, ...bounced, supplierClaim: passed ? "open" : "none" } };
    case "settled": {
      const settledOn = row.settledOn ?? bounced.bouncedOn;
      return {
        ok: true,
        progress: { status, ...waiting, ...bounced, settledOn, ...(passed ? { supplierClaim: "paid" as const, supplierPaidOn: settledOn } : {}) },
      };
    }
    case "returned":
    case "cancelled":
      return { ok: true, progress: { status, closedOn: earlier(chequeDate) } };
  }
}

/** The day it changed hands, when the file does not say. */
export function givenOnFor(row: Pick<ImportRow, "givenOn" | "chequeDate">, today: IsoDate): IsoDate {
  if (isIsoDate(row.givenOn)) return row.givenOn;
  return row.chequeDate < today ? row.chequeDate : today;
}
