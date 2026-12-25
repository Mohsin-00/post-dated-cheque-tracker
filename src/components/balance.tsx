"use client";

import { useState } from "react";
import { setBalanceAction } from "@/app/actions/register";
import { CURRENCIES, toInputValue } from "@/lib/money";
import { Dialog } from "./dialog";
import { ActionForm, SelectField, SubmitButton, TextField } from "./form";
import { useRegister } from "./money";

export function BalanceButton({ accounts, label = "Update", className = "button small" }: { accounts: { id: string; name: string; balanceNow: number }[]; label?: string; className?: string }) {
  const { today, symbol, style } = useRegister();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(accounts[0]?.id ?? "");
  const account = accounts.find((item) => item.id === id) ?? accounts[0];
  if (!account) return null;
  const now = account.balanceNow;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title="What is in the bank?">
        <ActionForm action={setBalanceAction} onDone={() => setOpen(false)}>
          <p className="soft">Copy the figure from your bank&rsquo;s app. Cheques that clear after this day are added for you.</p>
          {accounts.length > 1 ? (
            <SelectField label="Account" name="id" value={account.id} onChange={(event) => setId(event.target.value)} options={accounts.map((item) => [item.id, item.name] as const)} />
          ) : (
            <input type="hidden" name="id" value={account.id} />
          )}
          <TextField
            key={account.id} label="Balance" name="balance" inputMode="decimal" className="amount" unit={symbol} autoComplete="off" autoFocus
            defaultValue={now === 0 ? "" : toInputValue(now, style.currency)} hint={`In ${CURRENCIES[style.currency].unit[1].toLowerCase()}. Put a minus in front if it is overdrawn.`}
          />
          <TextField label="On" name="balanceOn" type="date" defaultValue={today} max={today} hint="At the end of this day" />
          <div className="form-actions"><SubmitButton>Save balance</SubmitButton></div>
        </ActionForm>
      </Dialog>
    </>
  );
}
