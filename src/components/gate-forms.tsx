"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { joinAction, joinSignedInAction, signInAction, signUpAction, startDemoAction } from "@/app/actions/session";
import { COUNTRIES, COUNTRY_CODES } from "@/lib/countries";
import { ActionButton, ActionForm, Problem, SelectField, SubmitButton, TextField } from "./form";

const countries = COUNTRY_CODES.map((code) => [code, COUNTRIES[code].name] as const);

export function SignUpForm() {
  return (
    <ActionForm action={signUpAction}>
      <TextField label="Business name" name="businessName" autoComplete="organization" autoFocus />
      <SelectField label="Country" name="country" options={countries} defaultValue="PK" hint="Sets your currency, bank days and phone code. You can change them later." />
      <TextField label="Your name" name="name" autoComplete="name" />
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" />
      <TextField label="Password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters" />
      <div className="form-actions">
        <SubmitButton>Open my register</SubmitButton>
      </div>
      <p className="soft">Joining someone else&rsquo;s register? Ask the owner for an invite link instead.</p>
    </ActionForm>
  );
}

export function SignInForm() {
  return (
    <ActionForm action={signInAction}>
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" autoFocus />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" />
      <div className="form-actions">
        <SubmitButton>Sign in</SubmitButton>
        <Link href="/sign-up">Open a new register</Link>
      </div>
    </ActionForm>
  );
}

export function JoinForm({ code, name }: { code: string; name: string }) {
  return (
    <ActionForm action={joinAction}>
      <input type="hidden" name="code" value={code} />
      <TextField label="Your name" name="name" autoComplete="name" defaultValue={name} />
      <TextField label="Email" name="email" type="email" autoComplete="email" inputMode="email" autoFocus />
      <TextField label="Choose a password" name="password" type="password" autoComplete="new-password" hint="At least 8 characters" />
      <div className="form-actions">
        <SubmitButton>Join</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function JoinSignedIn({ code, businessName }: { code: string; businessName: string }) {
  return (
    <ActionButton action={joinSignedInAction} values={{ code }} className="button primary">
      Join {businessName}
    </ActionButton>
  );
}

export function DemoButton({ children, className = "button" }: { children: React.ReactNode; className?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button" className={className} disabled={pending} aria-busy={pending}
        onClick={() => start(async () => { const result = await startDemoAction(); if (result && !result.ok) setError(result.error); })}
      >
        {pending ? "Setting up the shop…" : children}
      </button>
      {error && <Problem>{error}</Problem>}
    </>
  );
}
