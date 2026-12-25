"use client";

import { useState } from "react";
import { savePersonAction } from "@/app/actions/register";
import { Dialog } from "./dialog";
import { ActionForm, SubmitButton, TextArea, TextField, Tick, useFormState } from "./form";

interface PersonValues {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
}

export function PersonButton({ person, supplier = false, className = "button", children }: { person?: PersonValues; supplier?: boolean; className?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={person ? `Change ${person.name}` : "Add a name"}>
        <ActionForm action={savePersonAction} onDone={() => setOpen(false)}>
          {person && <input type="hidden" name="id" value={person.id} />}
          <TextField label="Name" name="name" defaultValue={person?.name} autoComplete="off" autoFocus />
          <Kinds isCustomer={person?.isCustomer ?? !supplier} isSupplier={person?.isSupplier ?? supplier} />
          <TextField label="Phone, for WhatsApp" name="phone" type="tel" defaultValue={person?.phone ?? ""} autoComplete="off" />
          <TextArea label="Note" name="note" rows={3} defaultValue={person?.note ?? ""} />
          <div className="form-actions"><SubmitButton>{person ? "Save changes" : "Add"}</SubmitButton></div>
        </ActionForm>
      </Dialog>
    </>
  );
}

function Kinds({ isCustomer, isSupplier }: { isCustomer: boolean; isSupplier: boolean }) {
  const { state } = useFormState();
  return (
    <div className="stack" style={{ "--gap": "8px" } as React.CSSProperties}>
      <div className="row" style={{ "--gap": "10px 26px" } as React.CSSProperties}>
        <Tick name="isCustomer" defaultChecked={isCustomer}>Customer</Tick>
        <Tick name="isSupplier" defaultChecked={isSupplier}>Supplier</Tick>
      </div>
      {state && !state.ok && state.fields?.isCustomer && <span className="short small">{state.fields.isCustomer}</span>}
    </div>
  );
}
