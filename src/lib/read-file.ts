import type { Cell } from "./import";

export interface Sheet {
  name: string;
  rows: Cell[][];
}

/** A file that cannot be used, with words the user can act on. */
export class FileProblem extends Error {}

const MAX_BYTES = 8 * 1024 * 1024;

/** Reads a spreadsheet in the browser. The file itself is never sent anywhere. */
export async function readSheets(file: File): Promise<Sheet[]> {
  if (file.size === 0) throw new FileProblem("That file is empty.");
  if (file.size > MAX_BYTES) throw new FileProblem("That file is too large. Keep it under 8 MB, or split it in two.");
  const bytes = new Uint8Array(await file.arrayBuffer());

  // Go by what is in the file. Its name can say anything.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new FileProblem("This is an old .xls file, or one with a password. Open it in Excel, choose Save As, pick \u201cExcel Workbook (.xlsx)\u201d and try that one.");
  }
  const sheets = bytes[0] === 0x50 && bytes[1] === 0x4b ? await readWorkbook(bytes) : await readText(bytes);
  const filled = sheets.filter((sheet) => sheet.rows.some((row) => row.some((cell) => cell !== null && cell !== "")));
  if (filled.length === 0) throw new FileProblem("There is nothing in that file.");
  return filled;
}

async function readWorkbook(bytes: Uint8Array): Promise<Sheet[]> {
  const { default: readExcel } = await import("read-excel-file/browser");
  try {
    return (await readExcel(bytes)).map(({ sheet, data }) => ({ name: sheet, rows: data as Cell[][] }));
  } catch {
    throw new FileProblem("That file could not be read. Save it again as an Excel workbook (.xlsx) or a CSV file and try that one.");
  }
}

async function readText(bytes: Uint8Array): Promise<Sheet[]> {
  const text = decode(bytes);
  if (text.includes("\u0000")) throw new FileProblem("That is not a spreadsheet. Choose an Excel (.xlsx) or CSV file.");
  const { default: Papa } = await import("papaparse");
  const { data } = Papa.parse<string[]>(text, { skipEmptyLines: false });
  return [{ name: "", rows: data }];
}

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Excel saves plain "CSV" files in the older Windows alphabet.
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
