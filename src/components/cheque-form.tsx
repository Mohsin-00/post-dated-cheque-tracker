"use client";

import Link from "next/link";
import { useState } from "react";
import { addChequeAction, editChequeAction } from "@/app/actions/cheques";
import { bankingDayFrom, isBankingDay } from "@/lib/calendar";
import { lastValidDay, type Direction } from "@/lib/cheque";
import { formatDate, formatLongDate, isIsoDate, WEEKDAYS, weekday } from "@/lib/dates";
import { namesFor, type ChequeValues, type EntryOptions } from "@/lib/entry";
import { amountInWords, parseAmount } from "@/lib/money";
import { ActionForm, DuplicateTick, SelectField, SubmitButton, TextArea, TextField } from "./form";
import { useRegister } from "./money";

export function DirectionChoice({ value, onChange }: { value: Direction; onChange: (direction: Direction) => void }) {
  return (
    <div className="choice" role="group" aria-label="Whose cheque is it?">
      <button type="button" aria-pressed={value === "received"} onClick={() => onChange("received")}>A customer&rsquo;s cheque to us</button>
      <button type="button" aria-pressed={value === "issued"} onClick={() => onChange("issued")}>Our own cheque</button>
    </div>
  );
}

/** What a trader would notice about the date before writing it in the book. */
export function useDateHint(validityMonths: number) {
  const { calendar, today } = useRegister();
  return (date: string, direction: Direction): string | undefined => {
    if (!isIsoDate(date)) return undefined;
    if (direction === "received" && lastValidDay(date, validityMonths) < today) {
      return `Too old for a bank to take. It ran out on ${formatDate(lastValidDay(date, validityMonths))}.`;
    }
    if (isBankingDay(date, calendar)) return undefined;
    const open = bankingDayFrom(date, calendar);
    const why = calendar.holidays.has(date) ? "a bank holiday" : `a ${WEEKDAYS[weekday(date)]}`;
    return `That is ${why}. Banks open next on ${formatLongDate(open).replace(/ \d{4}$/, "")}.`;
  };
}

export function ChequeForm({
  options, initial, edit, replaces,
}: {
  options: EntryOptions;
  initial: ChequeValues;
  edit?: { id: string; version: number };
  replaces?: { id: string; chequeNo: string };
}) {
  const [round, setRound] = useState(0);
  const [direction, setDirection] = useState(initial.direction);
  return (
    <div className="stack" style={{ "--gap": "22px" } as React.CSSProperties}>
      {!edit && !replaces && <DirectionChoice value={direction} onChange={setDirection} />}
      <Entry
        key={`${round}:${direction}`}
        options={options}
        initial={round === 0 ? initial : { ...initial, personName: "", phone: "", bank: "", chequeNo: "", amount: "", chequeDate: "", reference: "", note: "" }}
        direction={direction} edit={edit} replaces={replaces}
        onAnother={() => setRound((value) => value + 1)}
        focusFirst={round > 0}
      />
    </div>
  );
}

function Entry({
  options, initial, direction, edit, replaces, onAnother, focusFirst,
}: {
  options: EntryOptions;
  initial: ChequeValues;
  direction: Direction;
  edit?: { id: string; version: number };
  replaces?: { id: string; chequeNo: string };
  onAnother: () => void;
  focusFirst: boolean;
}) {
  const { businessName, style, symbol } = useRegister();
  const [amount, setAmount] = useState(initial.amount);
  const [name, setName] = useState(initial.personName);
  const [date, setDate] = useState(initial.chequeDate);
  const hintFor = useDateHint(options.validityMonths);
  const own = direction === "issued";
  const minor = parseAmount(amount, style.currency);
  const known = options.people.find((person) => person.name.toLowerCase() === name.trim().toLowerCase());

  const person = (
    <TextField
      label={own ? "Pay to (supplier)" : "From (customer)"} name="personName" suggestions={namesFor(options.people, direction)}
      value={name} onChange={(event) => setName(event.target.value)} autoComplete="off"
      hint={name.trim() && !known ? `New name. It will be added to your ${own ? "suppliers" : "customers"}.` : undefined}
    />
  );

  return (
    <ActionForm
      action={edit ? editChequeAction : addChequeAction}
      onDone={(state) => { if (!state.goTo) onAnother(); }}
    >
      <input type="hidden" name="direction" value={direction} />
      {edit && <><input type="hidden" name="id" value={edit.id} /><input type="hidden" name="version" value={edit.version} /></>}
      {replaces && <input type="hidden" name="replacesId" value={replaces.id} />}

      <div className="cheque">
        <div className="cheque-body">
          <div className="at-bank">
            {own ? (
              <SelectField
                label="Our account" name="accountId" defaultValue={initial.accountId || options.accounts[0]?.id}
                options={options.accounts.map((account) => [account.id, account.bank ? `${account.name}, ${account.bank}` : account.name] as const)}
              />
            ) : (
              <TextField label="Bank" name="bank" suggestions={options.banks} defaultValue={initial.bank} autoComplete="off" autoFocus={focusFirst} />
            )}
          </div>
          <div className="at-date">
            <TextField label="Date on the cheque" name="chequeDate" type="date" value={date} onChange={(event) => setDate(event.target.value)} hint={hintFor(date, direction)} />
          </div>
          <div className="at-pay">
            {own ? person : (
              <div className="line"><span className="printed">Pay</span><span className="written">{businessName}</span></div>
            )}
          </div>
          <div className="at-words">
            <output className="words written">{minor ? amountInWords(minor, style) : ""}</output>
          </div>
          <div className="at-amount">
            <TextField
              label="Amount" name="amount" inputMode="decimal" autoComplete="off" className="amount big" unit={symbol}
              value={amount} onChange={(event) => setAmount(event.target.value)}
            />
          </div>
          <div className="at-from">
            {own ? <><span className="printed">From</span><div className="written">{businessName}</div></> : person}
          </div>
        </div>
        <div className="cheque-strip">
          <TextField label="Cheque number" name="chequeNo" defaultValue={initial.chequeNo} autoComplete="off" />
        </div>
      </div>

      <div className="fields">
        <TextField label={own ? "Given to them on" : "Received on"} name="givenOn" type="date" defaultValue={initial.givenOn} />
        <TextField label="Bill or invoice" name="reference" defaultValue={initial.reference} autoComplete="off" />
        {!known?.phone && (
          <TextField label="Their phone, for WhatsApp" name="phone" type="tel" defaultValue={initial.phone} autoComplete="off" />
        )}
      </div>
      <TextArea label="Note" name="note" defaultValue={initial.note} rows={2} />

      <DuplicateTick />
      <div className="form-actions">
        <SubmitButton>{edit ? "Save changes" : "Save cheque"}</SubmitButton>
        {!edit && !replaces && <SubmitButton className="" name="another" value="on">Save and add another</SubmitButton>}
        {edit && <Link href={`/cheques/${edit.id}`}>Cancel</Link>}
      </div>
    </ActionForm>
  );
}
