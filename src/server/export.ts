import "server-only";
import writeWorkbook, { type Cell, type Row } from "write-excel-file/node";
import { dueDate, STATUS_LABEL } from "@/lib/cheque";
import { formatDate, formatLongDate, type IsoDate } from "@/lib/dates";
import { COLUMN_NAME, COLUMNS, type Column } from "@/lib/import";
import { amountInWords, CURRENCIES, formatMoney, formatNumber, type MoneyStyle } from "@/lib/money";
import type { AccountNow } from "./accounts";
import { listCheques, type ChequeFilter, type ChequeRow } from "./cheques";
import type { Member } from "./member";
import { getPerson } from "./people";
import { PDF_COLORS, Sheet, type PdfColumn } from "./pdf";

export interface ExportedFile {
  name: string;
  type: string;
  body: Buffer;
}

export const FORMATS = ["xlsx", "csv", "pdf"] as const;
export type Format = (typeof FORMATS)[number];

const TYPE: Record<Format, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  pdf: "application/pdf",
};

const WIDTH: Partial<Record<Column, number>> = { personName: 28, bank: 22, amount: 16, note: 36, reference: 18, status: 18, givenOn: 20, passedTo: 24, phone: 18 };
const DATES: Column[] = ["chequeDate", "givenOn", "holdUntil", "depositedOn", "clearedOn", "bouncedOn", "settledOn"];

/** One cheque under the headings that the import page knows. */
function valuesOf(cheque: ChequeRow, money: MoneyStyle): Record<Column, string | number | null> {
  return {
    direction: cheque.direction === "received" ? "Received" : "Issued",
    chequeNo: cheque.chequeNo,
    personName: cheque.personName,
    bank: cheque.bank,
    chequeDate: cheque.chequeDate,
    amount: cheque.amount / 10 ** CURRENCIES[money.currency].decimals,
    status: STATUS_LABEL[cheque.status],
    givenOn: cheque.givenOn,
    reference: cheque.reference,
    holdUntil: cheque.holdUntil,
    passedTo: cheque.passedToName,
    depositedOn: cheque.depositedOn,
    clearedOn: cheque.clearedOn,
    bouncedOn: cheque.bouncedOn,
    settledOn: cheque.settledOn,
    phone: cheque.personPhone,
    note: cheque.note,
  };
}

const HEADING = { fontWeight: "bold", backgroundColor: "#0d3f3c", textColor: "#ffffff" } as const;
const heading = (value: string, end = false): Cell => ({ value, ...HEADING, ...(end ? { align: "right" as const } : {}) });

/** Excel has no setting for lakhs, but a number format can place the commas. */
function amountFormat({ currency, grouping }: MoneyStyle): string {
  const { decimals } = CURRENCIES[currency];
  const tail = decimals > 0 ? `.${"0".repeat(decimals)}` : "";
  return grouping === "lakh" ? `[>=10000000]##\\,##\\,##\\,##0${tail};[>=100000]##\\,##\\,##0${tail};##,##0${tail}` : `#,##0${tail}`;
}

async function toWorkbook(cheques: ChequeRow[], money: MoneyStyle): Promise<Buffer> {
  const amount = amountFormat(money);
  const rows: Row[] = cheques.map((cheque) => {
    const values = valuesOf(cheque, money);
    return COLUMNS.map((column): Cell => {
      const value = values[column];
      if (value === null || value === "") return null;
      if (DATES.includes(column)) return { value: new Date(`${value}T00:00:00Z`), type: Date, format: "dd mmm yyyy", align: "left" };
      return typeof value === "number" ? { value, type: Number, format: amount } : { value, type: String };
    });
  });
  return writeWorkbook([COLUMNS.map((column) => heading(COLUMN_NAME[column], column === "amount")), ...rows], {
    sheet: "Cheques", stickyRowsCount: 1, orientation: "landscape", columns: COLUMNS.map((column) => ({ width: WIDTH[column] ?? 15 })),
  }).toBuffer();
}

function toCsv(cheques: ChequeRow[], money: MoneyStyle): Buffer {
  const cell = (value: string | number | null) => {
    if (value === null) return "";
    if (typeof value === "number") return String(value);
    // A name such as "=1+1" would run as a formula when the file is opened. A quote in front keeps it text.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  const lines = [
    COLUMNS.map((column) => COLUMN_NAME[column]),
    ...cheques.map((cheque) => {
      const values = valuesOf(cheque, money);
      return COLUMNS.map((column) => values[column]);
    }),
  ];
  // The mark at the start tells Excel that the file is UTF-8.
  return Buffer.from(`\ufeff${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`, "utf8");
}

/** Says in words which cheques were picked, for the top of the page. */
function describe(filter: ChequeFilter): string {
  const parts = [
    filter.status === undefined ? "All cheques" : filter.status === "open" ? "Cheques still open" : `Cheques marked \u201c${STATUS_LABEL[filter.status].toLowerCase()}\u201d`,
    filter.direction === "received" ? "from customers" : filter.direction === "issued" ? "written by us" : "",
    filter.from && filter.to ? `due ${formatDate(filter.from)} to ${formatDate(filter.to)}` : filter.from ? `due from ${formatDate(filter.from)}` : filter.to ? `due up to ${formatDate(filter.to)}` : "",
    filter.search ? `matching \u201c${filter.search}\u201d` : "",
  ];
  return parts.filter(Boolean).join(", ");
}

const printed = (member: Member) => `${member.business.name}, printed ${formatDate(member.today)}`;

async function toPdf(member: Member, cheques: ChequeRow[], filter: ChequeFilter, person: string | null): Promise<Buffer> {
  const { money, business } = member;
  const title = person ? `Cheques: ${person}` : "Cheque register";
  const sheet = new Sheet({ title, author: business.name, landscape: true });
  sheet.write(business.name, sheet.left, sheet.y + 8, { size: 10.5, color: PDF_COLORS.SOFT });
  sheet.write(title, sheet.left, sheet.y + 30, { size: 19, weight: "bold", color: PDF_COLORS.INK, width: sheet.right - sheet.left - 160 });
  sheet.write(`${describe(filter)}.`, sheet.left, sheet.y + 48, { size: 10.5 });
  sheet.write(formatDate(member.today), sheet.right, sheet.y + 8, { size: 10.5, color: PDF_COLORS.SOFT, align: "right" });
  sheet.y += 64;

  const sum = (direction: ChequeRow["direction"]) => cheques.reduce((all, cheque) => all + (cheque.direction === direction ? cheque.amount : 0), 0);
  const amount = (minor: number) => formatNumber(minor, money);
  const columns: (PdfColumn<ChequeRow> & { total?: string })[] = [
    { title: "Due", share: 9, text: (row) => formatDate(dueDate(row)), total: cheques.length === 1 ? "1 cheque" : `${cheques.length} cheques` },
    { title: "Cheque", share: 9, text: (row) => row.chequeNo },
    ...(person ? [] : [{ title: "Name", share: 20, text: (row: ChequeRow) => row.personName }]),
    { title: "Bank", share: 15, soft: true, text: (row) => row.bank },
    { title: "Bill or invoice", share: 13, soft: true, text: (row) => row.reference ?? "" },
    { title: "Status", share: 17, text: (row) => (row.status === "passed_on" ? `Passed on to ${row.passedToName}` : STATUS_LABEL[row.status]) },
    { title: "In", share: 12, end: true, text: (row) => (row.direction === "received" ? amount(row.amount) : ""), total: amount(sum("received")) },
    { title: "Out", share: 12, end: true, text: (row) => (row.direction === "issued" ? amount(row.amount) : ""), total: amount(sum("issued")) },
  ];
  // With cheques going only one way there is no need for an empty column.
  const shown = columns.filter((column) => !((column.title === "In" && sum("received") === 0 && sum("issued") > 0) || (column.title === "Out" && sum("issued") === 0)));
  sheet.table(shown, cheques, shown.map((column) => column.total ?? ""));
  return sheet.finish(printed(member));
}

const plain = (text: string) => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export async function exportCheques(member: Member, filter: ChequeFilter, format: Format): Promise<ExportedFile> {
  const [{ rows }, person] = await Promise.all([listCheques(member, filter), filter.personId ? getPerson(member, filter.personId) : null]);
  const make = { xlsx: () => toWorkbook(rows, member.money), csv: () => toCsv(rows, member.money), pdf: () => toPdf(member, rows, filter, person?.name ?? null) };
  return {
    name: `${["cheques", plain(person?.name ?? ""), member.today].filter(Boolean).join("-")}.${format}`,
    type: TYPE[format],
    body: await make[format](),
  };
}

/** The same list as the printed page, as a file to keep or send. */
export async function depositSlipPdf(member: Member, rows: ChequeRow[], day: IsoDate, account: AccountNow): Promise<ExportedFile> {
  const { money, business } = member;
  const sheet = new Sheet({ title: `Cheques for deposit, ${formatDate(day)}`, author: business.name });
  sheet.write(business.name, sheet.left, sheet.y + 14, { size: 18, weight: "bold", width: sheet.right - sheet.left });
  sheet.write(`Cheques for deposit, ${formatLongDate(day)}`, sheet.left, sheet.y + 34, { size: 12, weight: "bold", color: PDF_COLORS.INK });
  sheet.write(`Into ${[account.name, account.bank, account.lastDigits && `ending ${account.lastDigits}`].filter(Boolean).join(", ")}`, sheet.left, sheet.y + 51, { size: 10.5 });
  sheet.y += 66;

  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const columns: PdfColumn<ChequeRow>[] = [
    { title: "", share: 5, soft: true, text: (_, index) => String(index + 1) },
    { title: "Cheque", share: 13, text: (row) => row.chequeNo },
    { title: "From", share: 28, text: (row) => row.personName },
    { title: "Bank", share: 22, text: (row) => row.bank },
    { title: "Dated", share: 14, text: (row) => formatDate(row.chequeDate) },
    { title: "Amount", share: 16, end: true, text: (row) => formatNumber(row.amount, money) },
  ];
  sheet.table(columns, rows, ["", rows.length === 1 ? "1 cheque" : `${rows.length} cheques`, "", "", "", formatMoney(total, money)]);
  sheet.write(amountInWords(total, money), sheet.left, sheet.y + 14, { size: 10.5, width: sheet.right - sheet.left });
  sheet.y += 90;
  if (sheet.y + 16 > sheet.bottom) {
    sheet.newPage();
    sheet.y += 60;
  }
  const third = (sheet.right - sheet.left) / 3;
  ["Prepared by", "Taken to the bank by", "Bank stamp and date"].forEach((words, index) => {
    const from = sheet.left + third * index;
    sheet.line(sheet.y, { from, to: from + third - 26, color: "#000000" });
    sheet.write(words, from, sheet.y + 14, { size: 9.5 });
  });
  return { name: `deposit-${day}.pdf`, type: TYPE.pdf, body: await sheet.finish(printed(member)) };
}

const HOW: [Column, string, string][] = [
  ["direction", "Received for a cheque from a customer, Issued for one you wrote", "Received"],
  ["chequeNo", "Needed. Format the column as text to keep the zeros in front", "00417306"],
  ["personName", "Needed. Who wrote the cheque, or who you wrote it to", "Noor Cloth House"],
  ["bank", "The bank printed on the cheque", "Bank Alfalah"],
  ["chequeDate", "Needed. The date written on the cheque", "10 Jan 2027"],
  ["amount", "Needed. Numbers only is best", "140000"],
  ["status", `Empty means still open. Otherwise: ${["deposited", "passed on", "cleared", "bounced", "given back", "cancelled"].join(", ")}`, "cleared"],
  ["givenOn", "The day it changed hands", "5 Aug 2026"],
  ["reference", "What it was for", "Bill 1229"],
  ["passedTo", "The supplier you gave a customer\u2019s cheque to", "Shalimar Packaging"],
  ["phone", "For WhatsApp, with or without the country code", "0300 1234567"],
];

export async function importTemplate(): Promise<ExportedFile> {
  const body = await writeWorkbook([
    { sheet: "Cheques", data: [COLUMNS.map((column) => heading(COLUMN_NAME[column]))], stickyRowsCount: 1, columns: COLUMNS.map((column) => ({ width: WIDTH[column] ?? 15 })) },
    {
      sheet: "How to fill it in",
      data: [[heading("Column"), heading("What goes in it"), heading("Example")], ...HOW.map(([column, words, example]): Row => [{ value: COLUMN_NAME[column], fontWeight: "bold" }, { value: words }, { value: example }])],
      columns: [{ width: 24 }, { width: 74 }, { width: 22 }],
    },
  ]).toBuffer();
  return { name: "cheques-to-import.xlsx", type: TYPE.xlsx, body };
}
