"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { depositManyAction } from "@/app/actions/cheques";
import { isBankingDay, nextBankingDay } from "@/lib/calendar";
import { daysBetween, formatDate, formatDay, formatLongDate, isIsoDate, WEEKDAYS, weekday, type IsoDate } from "@/lib/dates";
import { depositMessage } from "@/lib/messages";
import { amountInWords } from "@/lib/money";
import { Dialog } from "./dialog";
import { ActionForm, SubmitButton, TextField } from "./form";
import { useRegister } from "./money";
import { ShareButton } from "./share";

export interface SlipCheque {
  id: string;
  chequeNo: string;
  bank: string;
  personName: string;
  amount: number;
  chequeDate: IsoDate;
  due: IsoDate;
}

export interface SlipAccount {
  id: string;
  name: string;
  bank: string;
  lastDigits: string | null;
}

export function DepositSlip({ rows, day, accounts, account, writable }: { rows: SlipCheque[]; day: IsoDate; accounts: SlipAccount[]; account: SlipAccount; writable: boolean }) {
  const { money, number, style, today, calendar, businessName } = useRegister();
  const router = useRouter();
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [marking, setMarking] = useState(false);
  const going = rows.filter((row) => !left.has(row.id));
  const total = going.reduce((sum, row) => sum + row.amount, 0);
  const into = [account.name, account.bank, account.lastDigits && `ending ${account.lastDigits}`].filter(Boolean).join(", ");
  const open = isBankingDay(day, calendar);
  const next = nextBankingDay(today, calendar);

  const show = (changes: { day?: string; account?: string }) =>
    router.push(`/deposit?${new URLSearchParams({ day, account: account.id, ...changes })}`, { scroll: false });
  const toggle = (id: string) => setLeft((ids) => { const next = new Set(ids); if (!next.delete(id)) next.add(id); return next; });

  return (
    <>
      <header className="page-head no-print">
        <div>
          <h1>Deposit list</h1>
          <p className="lead">{writable ? "Print it the night before, take it to the bank with the cheques, and mark them as deposited when you are back." : "Print it the night before and take it to the bank with the cheques."}</p>
        </div>
      </header>

      <div className="filters no-print">
        <div className="field">
          <span className="label" id="slip-for">For</span>
          <div className="choice" role="group" aria-labelledby="slip-for">
            {isBankingDay(today, calendar) && <button type="button" aria-pressed={day === today} onClick={() => show({ day: today })}>Today</button>}
            <button type="button" aria-pressed={day === next} onClick={() => show({ day: next })}>{daysBetween(today, next) === 1 ? "Tomorrow" : formatDay(next, today)}</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="slip-day">Another day</label>
          <input id="slip-day" className="input" type="date" value={day} min={today} onChange={(event) => isIsoDate(event.target.value) && show({ day: event.target.value })} />
        </div>
        {accounts.length > 1 && (
          <div className="field">
            <label htmlFor="slip-account">Into</label>
            <select id="slip-account" className="input" value={account.id} onChange={(event) => show({ account: event.target.value })}>
              {accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </div>
        )}
        {going.length > 0 && (
          <div className="row">
            <button type="button" className="button primary" onClick={() => window.print()}>Print</button>
            <a className="button" download href={`/api/deposit-slip?${new URLSearchParams({ day, account: account.id, ...(left.size > 0 && { leave: [...left].join() }) })}`}>PDF</a>
            <ShareButton
              className="button" title="Send the list on WhatsApp"
              message={depositMessage(going, going.map((row) => row.personName), day, into, { businessName, money: style, today, calendar })}
            />
          </div>
        )}
      </div>

      {!open && (
        <p className="note attention no-print" style={{ marginBottom: 18 }}>
          Banks are closed on {formatLongDate(day)}. They open next on{" "}
          <button type="button" className="text-button" onClick={() => show({ day: nextBankingDay(day, calendar) })}>{formatLongDate(nextBankingDay(day, calendar))}</button>.
        </p>
      )}

      {rows.length === 0 ? (
        <div className="empty">
          <h2>Nothing to deposit</h2>
          <p className="soft">No cheque in hand is due by {formatLongDate(day)}. Choose a later day to see what is coming.</p>
          <Link href="/cheques?status=in_hand">See every cheque in hand</Link>
        </div>
      ) : (
        <article className="slip">
          <header>
            <div>
              <div className="only-print slip-business">{businessName}</div>
              <h2><span className="only-print-inline">Cheques for deposit, </span>{formatLongDate(day)}</h2>
            </div>
            <div className="slip-into"><span className="soft">Into</span> {into}</div>
          </header>
          <table className="ledger folds">
            <thead>
              <tr><th><span className="visually-hidden">Take it</span></th><th>Cheque</th><th>From</th><th>Bank</th><th>Dated</th><th className="end">Amount</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={left.has(row.id) ? "left-out" : undefined}>
                  <td className="c-tick">
                    <input className="no-print" type="checkbox" checked={!left.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Take cheque ${row.chequeNo} from ${row.personName}`} />
                    <span className="only-print-inline">{going.indexOf(row) + 1}</span>
                  </td>
                  <td className="num c-side"><Link href={`/cheques/${row.id}`}>{row.chequeNo}</Link></td>
                  <td className="c-name">{row.personName}</td>
                  <td className="c-more">{row.bank}</td>
                  <td className="nowrap c-wide">
                    {formatDate(row.chequeDate)}
                    {row.due < today && <span className="late-note no-print">, late</span>}
                  </td>
                  <td className="end num c-amount">{number(row.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="hide-small" />
                <td colSpan={4}>{going.length === 1 ? "1 cheque" : `${going.length} cheques`}</td>
                <td className="end num">{money(total)}</td>
              </tr>
            </tfoot>
          </table>
          {total > 0 && <p className="slip-words">{amountInWords(total, style)}</p>}
          <div className="only-print slip-sign"><span>Prepared by</span><span>Taken to the bank by</span><span>Bank stamp and date</span></div>
        </article>
      )}

      {writable && going.length > 0 && day > today && (
        <p className="soft no-print" style={{ marginTop: 20 }}>Come back to this list on {WEEKDAYS[weekday(day)]}, when the bank has them, and mark them as deposited.</p>
      )}
      {writable && going.length > 0 && day <= today && (
        <div className="form-actions no-print" style={{ marginTop: 24 }}>
          <button type="button" className="button primary" onClick={() => setMarking(true)}>Mark {going.length === 1 ? "it" : `all ${going.length}`} as deposited</button>
          <span className="soft">Press this once the bank has them.</span>
        </div>
      )}
      <Dialog open={marking} onClose={() => setMarking(false)} title="At the bank?">
        <ActionForm
          action={(form) => depositManyAction({ ids: going.map((row) => row.id), on: form.get("on"), accountId: account.id })}
          onDone={() => { setMarking(false); setLeft(new Set()); }}
        >
          <p>{going.length === 1 ? "1 cheque" : `${going.length} cheques`}, {money(total)}, into {account.name}.</p>
          <TextField label="Deposited on" name="on" type="date" defaultValue={today} max={today} />
          <div className="form-actions"><SubmitButton>Mark as deposited</SubmitButton></div>
        </ActionForm>
      </Dialog>
    </>
  );
}
