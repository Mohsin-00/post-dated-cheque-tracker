"use client";

import { useState } from "react";
import { addSeriesAction } from "@/app/actions/cheques";
import type { Direction } from "@/lib/cheque";
import { formatDate, isIsoDate } from "@/lib/dates";
import { namesFor, type EntryOptions } from "@/lib/entry";
import { parseAmount } from "@/lib/money";
import { buildSeries } from "@/lib/series";
import { DirectionChoice, useDateHint } from "./cheque-form";
import { ActionForm, DuplicateTick, SelectField, SubmitButton, TextField, useFormState } from "./form";
import { useRegister } from "./money";

interface Row {
  chequeNo: string;
  chequeDate: string;
  amount: string;
}

const EVERY = [["1", "Every month"], ["2", "Every 2 months"], ["3", "Every 3 months"]] as const;

/** Type the first cheque, get the rest. Any line can still be changed before saving. */
export function SeriesForm({ options, today }: { options: EntryOptions; today: string }) {
  const { businessName, style, symbol, money } = useRegister();
  const [direction, setDirection] = useState<Direction>("received");
  const [first, setFirst] = useState({ chequeNo: "", chequeDate: "", amount: "" });
  const [count, setCount] = useState("12");
  const [every, setEvery] = useState("1");
  const [changed, setChanged] = useState<Record<number, Partial<Row>>>({});
  const own = direction === "issued";

  const total = Math.min(60, Math.max(0, Math.floor(Number(count)) || 0));
  const ready = first.chequeNo.trim() !== "" && isIsoDate(first.chequeDate) && total >= 2;
  const rows: Row[] = ready
    ? buildSeries({ chequeNo: first.chequeNo, date: first.chequeDate }, total, Number(every)).map((row, index) => ({
        chequeNo: row.chequeNo, chequeDate: row.date, amount: first.amount, ...changed[index],
      }))
    : [];
  const amounts = rows.map((row) => parseAmount(row.amount, style.currency) ?? 0);
  const sum = amounts.reduce((all, amount) => all + amount, 0);

  const setTop = (field: keyof Row, value: string) => {
    setFirst((values) => ({ ...values, [field]: value }));
    // A new first cheque renumbers the lines, so older changes to that column no longer fit.
    setChanged((lines) => Object.fromEntries(Object.entries(lines).map(([index, line]) => [index, { ...line, [field]: undefined }]).map(([index, line]) => [
      index, Object.fromEntries(Object.entries(line as Partial<Row>).filter(([, cell]) => cell !== undefined)),
    ])));
  };
  const setCell = (index: number, field: keyof Row, value: string) =>
    setChanged((lines) => ({ ...lines, [index]: { ...lines[index], [field]: value } }));

  return (
    <ActionForm action={(form) => addSeriesAction({ ...Object.fromEntries(form), rows })}>
      <DirectionChoice value={direction} onChange={setDirection} />
      <input type="hidden" name="direction" value={direction} />

      <div className="fields" key={direction}>
        <TextField
          label={own ? "Pay to (supplier)" : "From (customer)"} name="personName" autoComplete="off" suggestions={namesFor(options.people, direction)}
        />
        {own ? (
          <SelectField
            label="Our account" name="accountId" options={options.accounts.map((account) => [account.id, account.bank ? `${account.name}, ${account.bank}` : account.name] as const)}
          />
        ) : (
          <TextField label="Bank" name="bank" suggestions={options.banks} autoComplete="off" />
        )}
        <TextField label="What for" name="reference" placeholder={own ? "Shop rent" : "Yearly account"} autoComplete="off" />
      </div>
      <input type="hidden" name="givenOn" value={today} />

      <div className="fields small-ones">
        <TextField label="First cheque number" name="firstNo" value={first.chequeNo} onChange={(event) => setTop("chequeNo", event.target.value)} autoComplete="off" />
        <TextField label="First date" name="firstDate" type="date" value={first.chequeDate} onChange={(event) => setTop("chequeDate", event.target.value)} />
        <TextField label="Amount of each" name="firstAmount" inputMode="decimal" className="amount" unit={symbol} value={first.amount} onChange={(event) => setTop("amount", event.target.value)} autoComplete="off" />
        <TextField label="How many" name="count" type="number" min={2} max={60} value={count} onChange={(event) => setCount(event.target.value)} />
        <SelectField label="How often" name="every" options={EVERY} value={every} onChange={(event) => { setEvery(event.target.value); setChanged({}); }} />
      </div>

      {ready ? (
        <Lines rows={rows} onChange={setCell} direction={direction} validityMonths={options.validityMonths} />
      ) : (
        <p className="note">Enter the first cheque&rsquo;s number and date, and the rest of the list appears here.</p>
      )}

      <DuplicateTick />
      <div className="form-actions">
        <SubmitButton disabled={!ready}>{ready ? `Save ${total} cheques` : "Save cheques"}</SubmitButton>
        {ready && sum > 0 && (
          <span className="soft">
            {money(sum)} in all, {own ? `from ${businessName}` : "to us"}, from {formatDate(rows[0]!.chequeDate || first.chequeDate)}
          </span>
        )}
      </div>
    </ActionForm>
  );
}

function Lines({
  rows, onChange, direction, validityMonths,
}: {
  rows: Row[];
  onChange: (index: number, field: keyof Row, value: string) => void;
  direction: Direction;
  validityMonths: number;
}) {
  const { state } = useFormState();
  const hintFor = useDateHint(validityMonths);
  const problem = (index: number, field: string) => (state && !state.ok ? state.fields?.[`rows.${index}.${field}`] : undefined);
  const cell = (index: number, field: keyof Row, label: string, extra: React.ComponentProps<"input"> = {}) => (
    <input
      className="input num" aria-label={`${label}, cheque ${index + 1}`} aria-invalid={problem(index, field) ? true : undefined}
      value={rows[index]![field]} onChange={(event) => onChange(index, field, event.target.value)} {...extra}
    />
  );
  return (
    <table className="ledger series-table">
      <thead>
        <tr><th className="position"><span className="visually-hidden">Position</span></th><th>Cheque number</th><th>Date</th><th>Amount</th></tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const words = problem(index, "chequeNo") ?? problem(index, "chequeDate") ?? problem(index, "amount");
          const hint = hintFor(row.chequeDate, direction);
          return (
            <tr key={index}>
              <td className="position num">{index + 1}</td>
              <td>{cell(index, "chequeNo", "Number")}</td>
              <td>
                {cell(index, "chequeDate", "Date", { type: "date" })}
                {words ? <span className="sub short">{words}</span> : hint && <span className="sub">{hint}</span>}
              </td>
              <td>{cell(index, "amount", "Amount", { inputMode: "decimal" })}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
