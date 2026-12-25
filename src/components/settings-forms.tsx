"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  addHolidayAction, changeRoleAction, deleteAccountAction, inviteAction, removeFromTeamAction, removeHolidayAction, saveAccountAction, saveSettingsAction,
} from "@/app/actions/register";
import { changePasswordAction } from "@/app/actions/session";
import { WEEKDAYS } from "@/lib/dates";
import { inviteMessage } from "@/lib/messages";
import { CURRENCIES, toInputValue, type CurrencyCode, type Grouping } from "@/lib/money";
import { ROLE_LABEL, ROLE_SUMMARY, ROLES, type Role } from "@/lib/permissions";
import { Dialog } from "./dialog";
import { ActionButton, ActionForm, SelectField, SubmitButton, TextField, Tick } from "./form";
import { useRegister } from "./money";
import { ShareButton } from "./share";
import { useToast } from "./toast";

const PAGES = [["/settings", "Business"], ["/settings/accounts", "Bank accounts"], ["/settings/holidays", "Bank holidays"], ["/settings/team", "Team"], ["/settings/me", "My account"]] as const;

export function SettingsNav() {
  const path = usePathname();
  return (
    <nav className="choice settings-nav" aria-label="Settings">
      {PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}

/* Business */

export interface BusinessValues {
  name: string;
  currency: CurrencyCode;
  grouping: Grouping;
  clearingDays: number;
  validityMonths: number;
  closedWeekdays: number[];
}

const currencies = Object.values(CURRENCIES).map((currency) => [currency.code, `${currency.unit[1]} (${currency.code})`] as const);

export function BusinessForm({ values, currencyFixed }: { values: BusinessValues; currencyFixed: boolean }) {
  return (
    <ActionForm action={saveSettingsAction}>
      <TextField label="Business name" name="name" defaultValue={values.name} hint="Printed on deposit lists and used in messages." />
      <div className="fields">
        {currencyFixed ? (
          <div className="field">
            <span className="label">Currency</span>
            <p className="fixed">{currencies.find(([code]) => code === values.currency)?.[1]}</p>
            <span className="hint">It stays as it is, now that there are cheques in the register.</span>
            <input type="hidden" name="currency" value={values.currency} />
          </div>
        ) : (
          <SelectField label="Currency" name="currency" options={currencies} defaultValue={values.currency} hint="This cannot be changed after the first cheque." />
        )}
        <SelectField label="How large numbers are written" name="grouping" options={[["lakh", "12,50,000 (lakh)"], ["thousand", "1,250,000 (million)"]] as const} defaultValue={values.grouping} />
      </div>
      <div className="fields">
        <TextField label="Bank days until a cheque clears" name="clearingDays" type="number" min={0} max={15} defaultValue={values.clearingDays} hint="From depositing it to being able to use the money." />
        <TextField label="Months a cheque stays valid" name="validityMonths" type="number" min={1} max={24} defaultValue={values.validityMonths} hint="After that a bank turns it down." />
      </div>
      <fieldset className="days">
        <legend>Banks are closed on</legend>
        <div className="row" style={{ "--gap": "10px 24px" } as React.CSSProperties}>
          {WEEKDAYS.map((name, index) => <Tick key={name} name="closedWeekdays[]" value={index} defaultChecked={values.closedWeekdays.includes(index)}>{name}</Tick>)}
        </div>
      </fieldset>
      <div className="form-actions"><SubmitButton>Save settings</SubmitButton></div>
    </ActionForm>
  );
}

/* Bank accounts */

export interface AccountValues {
  id: string;
  name: string;
  bank: string;
  lastDigits: string | null;
  overdraft: number;
  isMain: boolean;
}

export function AccountButton({ account, banks, children, className = "button small" }: { account?: AccountValues; banks: string[]; children: React.ReactNode; className?: string }) {
  const { symbol, style } = useRegister();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={account ? `Change ${account.name}` : "Add a bank account"}>
        <ActionForm action={saveAccountAction} onDone={() => setOpen(false)}>
          {account && <input type="hidden" name="id" value={account.id} />}
          <TextField label="Name" name="name" defaultValue={account?.name} placeholder="Shop account" autoComplete="off" autoFocus />
          <TextField label="Bank" name="bank" defaultValue={account?.bank} suggestions={banks} autoComplete="off" />
          <TextField label="Last 4 digits" name="lastDigits" defaultValue={account?.lastDigits ?? ""} inputMode="numeric" maxLength={4} autoComplete="off" hint="Enough to tell your accounts apart. Never enter the whole number." />
          <TextField label="Overdraft limit" name="overdraft" inputMode="decimal" className="amount" unit={symbol} defaultValue={toInputValue(account?.overdraft ?? 0, style.currency)} autoComplete="off" hint="How far below zero the bank lets you go. Leave it at 0 if there is none." />
          {!account?.isMain && <Tick name="isMain">Use this account unless another is chosen</Tick>}
          <div className="form-actions"><SubmitButton>{account ? "Save changes" : "Add account"}</SubmitButton></div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function DeleteAccountButton({ id, name }: { id: string; name: string }) {
  return (
    <ActionButton action={deleteAccountAction} values={{ id }} className="text-button danger" confirm={{ title: `Delete ${name}?`, text: "No cheque uses it. This cannot be undone.", yes: "Delete" }}>
      Delete
    </ActionButton>
  );
}

/* Bank holidays */

export function HolidayForm() {
  const { today } = useRegister();
  const [round, setRound] = useState(0);
  return (
    <ActionForm key={round} action={addHolidayAction} onDone={() => setRound((value) => value + 1)}>
      <div className="fields">
        <TextField label="Day" name="day" type="date" min={today} />
        <TextField label="Name" name="name" placeholder="Eid al-Fitr" autoComplete="off" />
      </div>
      <Tick name="yearly">On the same date every year</Tick>
      <div className="form-actions"><SubmitButton>Add holiday</SubmitButton></div>
    </ActionForm>
  );
}

export function RemoveHolidayButton({ day }: { day: string }) {
  return <ActionButton action={removeHolidayAction} values={{ day }} className="text-button">Remove</ActionButton>;
}

/* Team */

const roles = ROLES.map((role) => [role, ROLE_LABEL[role]] as const);

function CopyLink({ link }: { link: string }) {
  const field = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const copy = async () => {
    field.current?.select();
    // Browsers keep the clipboard shut on plain http, such as a shop's own network. The old way still works there.
    const copied = navigator.clipboard ? await navigator.clipboard.writeText(link).then(() => true, () => false) : document.execCommand("copy");
    toast(copied ? "Link copied" : "Your browser would not copy it. Press and hold the link to copy it yourself.");
  };
  return (
    <div className="copy-box">
      <input ref={field} className="input" readOnly value={link} aria-label="Invite link" onFocus={(event) => event.target.select()} />
      <button type="button" className="button" onClick={copy}>Copy</button>
    </div>
  );
}

export function InviteButton({ by, days }: { by: string; days: number }) {
  const { businessName } = useRegister();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<{ link: string; role: Role; name: string } | null>(null);
  const [role, setRole] = useState<Role>("staff");
  const close = () => { setOpen(false); setSent(null); };
  return (
    <>
      <button type="button" className="button primary" onClick={() => setOpen(true)}>Invite someone</button>
      <Dialog open={open} onClose={close} title={sent ? `Send this link to ${sent.name}` : "Invite someone"}>
        {sent ? (
          <div className="form">
            <p>It works once, for {days} days, and is shown only now. Whoever opens it joins as {ROLE_LABEL[sent.role].toLowerCase()}.</p>
            <CopyLink link={sent.link} />
            <div className="form-actions">
              <ShareButton className="button primary" message={inviteMessage(sent.link, by, businessName, ROLE_LABEL[sent.role])} title="Send the invite on WhatsApp">Send on WhatsApp</ShareButton>
              <button type="button" className="text-button" onClick={close}>Done</button>
            </div>
          </div>
        ) : (
          <ActionForm
            action={async (form) => {
              const result = await inviteAction(form);
              if (result.ok && result.value) setSent({ link: result.value, role, name: String(form.get("forName")) });
              return result;
            }}
          >
            <TextField label="Their name" name="forName" autoComplete="off" autoFocus />
            <SelectField label="Role" name="role" options={roles} value={role} onChange={(event) => setRole(event.target.value as Role)} hint={`${ROLE_SUMMARY[role]}.`} />
            <div className="form-actions"><SubmitButton>Make the link</SubmitButton></div>
          </ActionForm>
        )}
      </Dialog>
    </>
  );
}

export function MemberButton({ userId, name, role }: { userId: string; name: string; role: Role }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button small" onClick={() => setOpen(true)}>Change</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={name}>
        <ActionForm action={changeRoleAction} onDone={() => setOpen(false)}>
          <input type="hidden" name="userId" value={userId} />
          <SelectField label="Role" name="role" options={roles} defaultValue={role} />
          <ul className="stack soft" style={{ "--gap": "6px" } as React.CSSProperties}>
            {ROLES.map((item) => <li key={item}><strong>{ROLE_LABEL[item]}.</strong> {ROLE_SUMMARY[item]}.</li>)}
          </ul>
          <div className="form-actions">
            <SubmitButton>Save role</SubmitButton>
            <ActionButton
              action={removeFromTeamAction} values={{ userId }} className="text-button danger" onDone={() => setOpen(false)}
              confirm={{ title: `Remove ${name}?`, text: "They are signed out of this register at once. What they did stays in the history.", yes: "Remove" }}
            >
              Remove from the team
            </ActionButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

/* My account */

export function PasswordForm() {
  const [round, setRound] = useState(0);
  return (
    <ActionForm key={round} action={changePasswordAction} onDone={() => setRound((value) => value + 1)}>
      <TextField label="Current password" name="current" type="password" autoComplete="current-password" />
      <TextField label="New password" name="next" type="password" autoComplete="new-password" hint="At least 8 characters" />
      <div className="form-actions"><SubmitButton>Change password</SubmitButton></div>
    </ActionForm>
  );
}
