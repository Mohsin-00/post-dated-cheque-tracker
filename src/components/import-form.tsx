"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { checkImportAction, importAction } from "@/app/actions/import";
import { STATUS_LABEL, type Direction } from "@/lib/cheque";
import { formatDate } from "@/lib/dates";
import {
  COLUMN_NAME, columnLetter, COLUMNS, findHeadings, guessColumns, guessOrder, MAX_IMPORT, NEEDED, readLines,
  type Column, type DateOrder, type ImportRow, type Mapping, type ReadLine,
} from "@/lib/import";
import { sampleSheet } from "@/lib/import-sample";
import { FileProblem, readSheets, type Sheet } from "@/lib/read-file";
import { useRegister } from "./money";
import { useToast } from "./toast";

interface Book {
  fileName: string;
  sheets: Sheet[];
}

interface Choices {
  sheet: number;
  headings: number;
  mapping: Mapping;
  /** Only for files with dates such as 05/01/2027. */
  order: { order: DateOrder; sure: boolean } | null;
}

const SHOWN = 100;

function firstGuess(sheets: Sheet[], sheet: number): Choices {
  const { rows } = sheets[sheet]!;
  const headings = findHeadings(rows);
  const mapping = headings >= 0 ? guessColumns(rows[headings]!) : {};
  return { sheet, headings, mapping, order: orderOf(rows, headings, mapping) };
}

function orderOf(rows: Sheet["rows"], headings: number, mapping: Mapping) {
  return mapping.chequeDate === undefined ? null : guessOrder(rows.slice(headings + 1).map((row) => row[mapping.chequeDate!]));
}

/** The sheet with the most columns we know. Others are often notes or totals. */
function likelySheet(sheets: Sheet[]): number {
  const scores = sheets.map((_, index) => Object.keys(firstGuess(sheets, index).mapping).length);
  return scores.indexOf(Math.max(...scores));
}

export function ImportForm({ clearingDays, accounts, isDemo }: {
  clearingDays: number;
  accounts: { id: string; name: string }[];
  isDemo: boolean;
}) {
  const { today } = useRegister();
  const [book, setBook] = useState<Book | null>(null);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState("");
  const [reading, setReading] = useState(false);

  function open(fileName: string, sheets: Sheet[]) {
    setBook({ fileName, sheets });
    setChoices(firstGuess(sheets, likelySheet(sheets)));
    setProblem("");
    setDone("");
  }

  async function choose(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      open(file.name, await readSheets(file));
    } catch (error) {
      setProblem(error instanceof FileProblem ? error.message : "That file could not be read. Try saving it again as .xlsx or CSV.");
    } finally {
      setReading(false);
    }
  }

  function finish(words: string) {
    setBook(null);
    setChoices(null);
    setDone(words);
  }

  if (book && choices) {
    return (
      <Preview
        book={book} choices={choices} setChoices={setChoices} accounts={accounts} clearingDays={clearingDays} onCancel={() => finish("")} onDone={finish}
      />
    );
  }
  return (
    <div className="stack">
      {done && <p className="note" role="status">{done}. <Link href="/cheques?status=all">See all cheques</Link></p>}
      {problem && <p className="problem" role="alert">{problem}</p>}
      <Drop onFile={choose} busy={reading} />
      <p className="soft">
        One cheque per line, with a heading above each column. The columns can be in any order and have your own names. Cheques that are in the register
        already are left out, so you can import the same list again after adding to it.
      </p>
      <div className="row" style={{ "--gap": "10px 24px" } as React.CSSProperties}>
        <a href="/api/import-template" download>Empty sheet with all the columns</a>
        {isDemo && <button type="button" className="text-button" onClick={() => open("A made-up list", [sampleSheet(today)])}>Try it with a made-up list</button>}
      </div>
    </div>
  );
}

function Drop({ onFile, busy }: { onFile: (file: File | undefined) => void; busy: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`drop ${over ? "over" : ""}`} aria-busy={busy}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => { event.preventDefault(); setOver(false); onFile(event.dataTransfer.files[0]); }}
    >
      <input
        type="file" className="visually-hidden" accept=".xlsx,.csv,.tsv,.txt,.xls"
        onChange={(event) => { onFile(event.target.files?.[0]); event.target.value = ""; }}
      />
      <strong>{busy ? "Reading the file" : "Choose an Excel or CSV file"}</strong>
      <span className="soft">or drop it here. Nothing is saved until you have checked it.</span>
    </label>
  );
}

function Preview({ book, choices, setChoices, accounts, clearingDays, onCancel, onDone }: {
  book: Book;
  choices: Choices;
  setChoices: (choices: Choices) => void;
  accounts: { id: string; name: string }[];
  clearingDays: number;
  onCancel: () => void;
  onDone: (words: string) => void;
}) {
  const { style, today, calendar } = useRegister();
  const toast = useToast();
  const [direction, setDirection] = useState<Direction>("received");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [known, setKnown] = useState<{ rows: ImportRow[]; lines: Set<number> } | null>(null);
  const [error, setError] = useState("");
  const [saving, save] = useTransition();

  const { rows } = book.sheets[choices.sheet]!;
  const { mapping, headings } = choices;
  const missing = NEEDED.filter((column) => mapping[column] === undefined);
  const order = choices.order?.order ?? "dmy";

  // Kept as they were when the file was opened, so that the lines are read once and not after every refresh.
  const [rules] = useState({ currency: style.currency, today, calendar, clearingDays });
  const lines = useMemo(() => readLines(rows, headings, { mapping, order, direction, rules }), [rows, headings, mapping, order, direction, rules]);
  const wrong = missing.length > 0 ? [] : lines.filter((line) => line.problems.length > 0);
  const good = useMemo(() => (missing.length > 0 ? [] : lines.filter((line) => line.problems.length === 0)), [lines, missing.length]);
  const ready = useMemo(() => good.map((line) => line.row as ImportRow), [good]);
  const tooMany = ready.length > MAX_IMPORT;

  useEffect(() => {
    if (ready.length === 0 || tooMany) return;
    let current = true;
    void checkImportAction({ rows: ready, accountId }).then((result) => {
      if (!current) return;
      if (result.ok) setKnown({ rows: ready, lines: new Set(result.known) });
      setError(result.ok ? "" : (result.error ?? ""));
    });
    return () => { current = false; };
  }, [ready, accountId, tooMany]);

  const checked = known?.rows === ready ? known.lines : null;
  const fresh = good.filter((_, index) => !checked?.has(index));
  const there = good.filter((_, index) => checked?.has(index));
  const mixed = mapping.direction !== undefined;
  const hasOwn = ready.some((row) => row.direction === "issued");

  const setColumn = (column: Column, value: string) => {
    const next = { ...mapping };
    if (value === "") delete next[column];
    else {
      const index = Number(value);
      // A column of the file can only mean one thing.
      for (const key of COLUMNS) if (next[key] === index) delete next[key];
      next[column] = index;
    }
    setChoices({ ...choices, mapping: next, order: column === "chequeDate" ? orderOf(rows, headings, next) : choices.order });
  };

  const submit = () => save(async () => {
    const result = await importAction({ rows: ready, accountId });
    if (!result.ok) return setError(result.error ?? "");
    toast(result.message!);
    onDone(result.message!);
  });

  return (
    <div className="stack" style={{ "--gap": "26px" } as React.CSSProperties}>
      <div className="row between">
        <p><strong>{book.fileName}</strong>{book.sheets.length === 1 && book.sheets[0]!.name && <span className="soft">, {book.sheets[0]!.name}</span>}</p>
        <button type="button" className="text-button" onClick={onCancel}>Choose another file</button>
      </div>

      <div className="fields small-ones columns">
        {book.sheets.length > 1 && (
          <Choice label="Sheet" value={String(choices.sheet)} onChange={(value) => setChoices(firstGuess(book.sheets, Number(value)))} options={book.sheets.map((sheet, index) => [String(index), sheet.name])} />
        )}
        {!mixed && (
          <Choice label="These cheques are" value={direction} onChange={(value) => setDirection(value as Direction)} options={[["received", "from customers"], ["issued", "written by us"]]} />
        )}
        {choices.order && !choices.order.sure && (
          <Choice
            label="Dates are written" value={order} onChange={(value) => setChoices({ ...choices, order: { order: value as DateOrder, sure: false } })}
            options={[["dmy", "day, month, year"], ["mdy", "month, day, year"]]}
          />
        )}
        {hasOwn && accounts.length > 1 && (
          <Choice label="Our cheques are drawn on" value={accountId} onChange={setAccountId} options={accounts.map((account) => [account.id, account.name])} />
        )}
      </div>

      <ColumnChoices rows={rows} headings={headings} mapping={mapping} onChange={setColumn} />

      {missing.length > 0 && (
        <p className="problem">Choose the column for: {missing.map((column) => COLUMN_NAME[column].toLowerCase()).join(", ")}.</p>
      )}
      {error && <p className="problem" role="alert">{error}</p>}
      {tooMany && <p className="problem">This file has {ready.length} cheques. Split it so that each part has at most {MAX_IMPORT}.</p>}

      {wrong.length > 0 && (
        <section>
          <h2>{wrong.length === 1 ? "1 line needs a fix" : `${wrong.length} lines need a fix`}</h2>
          <p className="soft" style={{ marginBottom: 10 }}>Put it right in your file and choose it again, or carry on without {wrong.length === 1 ? "it" : "them"}.</p>
          <Lines lines={wrong} mixed={mixed} />
        </section>
      )}

      {fresh.length > 0 && (
        <section>
          <h2>{fresh.length === 1 ? "1 cheque to import" : `${fresh.length} cheques to import`}</h2>
          <Lines lines={fresh} mixed={mixed} />
        </section>
      )}

      {there.length > 0 && (
        <details>
          <summary>{there.length === 1 ? "1 cheque is" : `${there.length} cheques are`} in the register already, or twice in this file</summary>
          <Lines lines={there} mixed={mixed} />
        </details>
      )}

      {missing.length === 0 && good.length === 0 && wrong.length === 0 && <p className="note">There are no cheques under the headings.</p>}

      <div className="form-actions">
        <button type="button" className="button primary" disabled={!checked || fresh.length === 0 || saving} aria-busy={saving} onClick={submit}>
          {fresh.length === 0 ? "Nothing to import" : `Import ${fresh.length === 1 ? "1 cheque" : `${fresh.length} cheques`}`}
        </button>
      </div>
    </div>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: string[][]; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      <select className="input" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, words]) => <option key={key} value={key}>{words}</option>)}
      </select>
    </label>
  );
}

function ColumnChoices({ rows, headings, mapping, onChange }: { rows: Sheet["rows"]; headings: number; mapping: Mapping; onChange: (column: Column, value: string) => void }) {
  const width = Math.max(0, ...rows.slice(0, 50).map((row) => row.length));
  const titles = Array.from({ length: width }, (_, index) => {
    const title = headings >= 0 ? String(rows[headings]![index] ?? "").trim() : "";
    return title || `Column ${columnLetter(index)}`;
  });
  const common: Column[] = [...NEEDED, "bank", "status", "reference", "note"];
  const choice = (column: Column) => (
    <Choice
      key={column} label={COLUMN_NAME[column]} value={String(mapping[column] ?? "")} onChange={(value) => onChange(column, value)}
      options={[["", NEEDED.includes(column) ? "Choose a column" : "not in the file"], ...titles.map((title, index) => [String(index), title])]}
    />
  );
  return (
    <section className="panel">
      <h2>Which column is which</h2>
      <div className="fields small-ones columns">{common.map(choice)}</div>
      <details>
        <summary>More columns</summary>
        <div className="fields small-ones columns">{COLUMNS.filter((column) => !common.includes(column)).map(choice)}</div>
      </details>
    </section>
  );
}

function Lines({ lines, mixed }: { lines: ReadLine[]; mixed: boolean }) {
  const { money } = useRegister();
  const [all, setAll] = useState(false);
  const shown = all ? lines : lines.slice(0, SHOWN);
  return (
    <>
      <div className="scroll-x">
        <table className="ledger preview">
          <thead>
            <tr><th>Line</th><th>Cheque</th><th>Name</th><th>Bank</th><th>Dated</th><th className="end">Amount</th><th>Status</th></tr>
          </thead>
          <tbody>
            {shown.map(({ line, row, problems }) => (
              <tr key={line} className={problems.length > 0 ? "bad-row" : undefined}>
                <td className="num soft">{line}</td>
                <td className="num">{row.chequeNo}</td>
                <td>
                  {row.personName}
                  {problems.length > 0 && <span className="sub short">{problems.join(". ")}.</span>}
                </td>
                <td>{row.bank}</td>
                <td className="nowrap">{row.chequeDate && formatDate(row.chequeDate)}</td>
                <td className="end num nowrap">{row.amount && money(row.amount)}</td>
                <td className="nowrap">{mixed && row.direction === "issued" && "Ours, "}{row.status && STATUS_LABEL[row.status].toLowerCase()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lines.length > shown.length && <button type="button" className="text-button" onClick={() => setAll(true)}>Show the other {lines.length - shown.length}</button>}
    </>
  );
}
