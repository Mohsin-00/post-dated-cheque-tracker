import Papa from "papaparse";
import readExcel from "read-excel-file/node";
import { beforeAll, describe, expect, it } from "vitest";
import { newBusiness } from "./support/setup";
import { addDays } from "@/lib/dates";
import { COLUMN_NAME, COLUMNS, findHeadings, guessColumns, readLines, type Cell, type ImportRow } from "@/lib/import";
import { depositSlipPdf, exportCheques, importTemplate } from "@/server/export";
import { importCheques } from "@/server/import";
import { listAccounts } from "@/server/accounts";
import { listCheques } from "@/server/cheques";
import type { Member } from "@/server/member";

let owner: Member;

const blank = {
  bank: "Meezan Bank", givenOn: null, reference: null, holdUntil: null, passedTo: null, depositedOn: null, clearedOn: null, bouncedOn: null, settledOn: null, phone: null, note: null,
};

beforeAll(async () => {
  owner = await newBusiness();
  const { today } = owner;
  const past = addDays(today, -30);
  const rows: ImportRow[] = [
    { ...blank, direction: "received", chequeNo: "00417306", personName: "Noor Cloth House", chequeDate: addDays(today, 12), amount: 14_000_050, status: "in_hand", phone: "+92 300 1234567", note: 'Said "call first", twice' },
    { ...blank, direction: "received", chequeNo: "A-77", personName: "نور کلاتھ ہاؤس", chequeDate: past, amount: 1_250_000_00, status: "cleared", reference: "Bill 12" },
    { ...blank, direction: "received", chequeNo: "638131", personName: "=HYPERLINK(\"http://example.com\")", chequeDate: past, amount: 85_000_00, status: "bounced", passedTo: "Shalimar Packaging" },
    { ...blank, direction: "received", chequeNo: "638140", personName: "Javed & Sons", chequeDate: past, amount: 99_00, status: "settled", holdUntil: addDays(past, 5) },
    { ...blank, direction: "issued", chequeNo: "10022858", personName: "Indus Thread Mills", chequeDate: addDays(today, 3), amount: 5_00, status: "issued" },
    { ...blank, direction: "issued", chequeNo: "10022801", personName: "Indus Thread Mills", chequeDate: past, amount: 7_00, status: "cancelled" },
  ];
  expect(await importCheques(owner, rows, null)).toEqual({ saved: rows.length, skipped: 0 });
});

const readBack = (rows: Cell[][]) => {
  const headings = findHeadings(rows);
  const { calendar, today, business, money } = owner;
  return readLines(rows, headings, { mapping: guessColumns(rows[headings]!), order: "dmy", direction: "received", rules: { calendar, today, clearingDays: business.clearingDays, currency: money.currency } });
};

async function check(rows: Cell[][]) {
  const lines = readBack(rows);
  expect(lines.flatMap((line) => line.problems)).toEqual([]);
  const { rows: saved } = await listCheques(owner, {});
  expect(lines).toHaveLength(saved.length);
  for (const cheque of saved) {
    const { row } = lines.find((line) => line.row.chequeNo === cheque.chequeNo)!;
    expect(row).toEqual({
      direction: cheque.direction, chequeNo: cheque.chequeNo, personName: cheque.personName, bank: cheque.bank, chequeDate: cheque.chequeDate, amount: cheque.amount,
      status: cheque.status, givenOn: cheque.givenOn, reference: cheque.reference, holdUntil: cheque.holdUntil, passedTo: cheque.passedToName, depositedOn: cheque.depositedOn,
      clearedOn: cheque.clearedOn, bouncedOn: cheque.bouncedOn, settledOn: cheque.settledOn, phone: cheque.personPhone, note: cheque.note,
    });
  }
}

describe("exporting", () => {
  it("writes an Excel file that can be imported again without losing anything", async () => {
    const file = await exportCheques(owner, {}, "xlsx");
    expect(file.name).toBe(`cheques-${owner.today}.xlsx`);
    const [sheet] = await readExcel(file.body);
    await check(sheet!.data as Cell[][]);
  });

  it("writes a CSV file that can be imported again without losing anything", async () => {
    const text = (await exportCheques(owner, {}, "csv")).body.toString("utf8");
    expect(text.startsWith("\ufeffType,Cheque number,Name")).toBe(true);
    await check(Papa.parse<string[]>(text.slice(1)).data);
  });

  it("keeps a name from running as a formula", async () => {
    const text = (await exportCheques(owner, {}, "csv")).body.toString("utf8");
    expect(text).toContain("\"'=HYPERLINK(\"\"http://example.com\"\")\"");
    expect(text).not.toMatch(/(^|,)"?=/m);
  });

  it("exports only what the list shows", async () => {
    const text = (await exportCheques(owner, { direction: "issued", status: "open" }, "csv")).body.toString("utf8");
    expect(text.trim().split("\r\n")).toHaveLength(2);
    expect(text).toContain("10022858");
  });

  it("makes PDFs, also for names in Urdu", async () => {
    const list = await exportCheques(owner, {}, "pdf");
    expect(list.body.subarray(0, 5).toString()).toBe("%PDF-");
    const { rows } = await listCheques(owner, { status: "in_hand" });
    const slip = await depositSlipPdf(owner, rows, owner.today, (await listAccounts(owner))[0]!);
    expect(slip.name).toBe(`deposit-${owner.today}.pdf`);
    expect(slip.body.length).toBeGreaterThan(5_000);
  });

  it("gives out an empty sheet that the import understands", async () => {
    const [sheet, help] = await readExcel((await importTemplate()).body);
    expect(sheet!.data[0]).toEqual(COLUMNS.map((column) => COLUMN_NAME[column]));
    expect(Object.keys(guessColumns(sheet!.data[0] as Cell[]))).toHaveLength(COLUMNS.length);
    expect(help!.sheet).toBe("How to fill it in");
  });
});
