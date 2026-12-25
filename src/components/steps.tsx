"use client";

import { useState } from "react";
import { stepAction } from "@/app/actions/cheques";
import { BOUNCE_REASONS, SETTLED_HOW, SETTLED_HOW_LABEL, type StepCheque, type StepType } from "@/lib/cheque";
import { addDays } from "@/lib/dates";
import { Dialog } from "./dialog";
import { ActionButton, ActionForm, SelectField, SubmitButton, TextField } from "./form";
import { useRegister } from "./money";

interface Words {
  button: string;
  title: string;
  lead?: string;
  save: string;
}

function wordsFor(type: StepType, cheque: StepCheque): Words {
  const own = cheque.direction === "issued";
  const who = cheque.personName;
  const supplier = cheque.passedToName ?? "the supplier";
  switch (type) {
    case "deposit": return { button: "Deposited", title: "Deposited at the bank", save: "Mark as deposited" };
    case "pass_on": return { button: "Pass on to a supplier", title: "Pass on to a supplier", lead: `If it bounces, you will still see that it came from ${who}.`, save: "Mark as passed on" };
    case "take_back": return { button: "Taken back", title: "Taken back", save: "" };
    case "hold": return own
      ? { button: `${who} will wait`, title: `${who} agreed to wait`, save: "Save the new day" }
      : { button: "Asked to wait", title: `${who} asked you to wait`, lead: "This counts as late in the customer's record.", save: "Save the new day" };
    case "clear": return { button: "Cleared", title: "The cheque cleared", save: "Mark as cleared" };
    case "bounce": return {
      button: "Bounced", title: "The cheque bounced", save: "Mark as bounced",
      lead: cheque.passedToName ? `${supplier} will want the money from you, and you will want it from ${who}. Both will be kept open until they are paid.` : undefined,
    };
    case "present_again": return own
      ? { button: `${who} will try again`, title: `${who} will deposit it again`, save: "Save" }
      : { button: "Presented again", title: "Presented to the bank again", save: "Mark as presented" };
    case "settle": return own
      ? { button: `Paid ${who} another way`, title: `Paid ${who}`, save: "Mark as paid" }
      : { button: `${who} has paid`, title: `${who} has paid`, save: "Mark as paid" };
    case "pay_supplier": return { button: `Paid ${supplier}`, title: `Paid ${supplier}`, save: "Mark as paid" };
    case "give_back": return { button: "Given back", title: `Given back to ${who}`, lead: "Use this when the cheque will never go to the bank.", save: "Mark as given back" };
    case "cancel": return { button: "Cancel this cheque", title: "Cancel this cheque", lead: `Use this when ${who} has returned it or you have stopped it at the bank.`, save: "Cancel the cheque" };
  }
}

/** One button for a step. Opens a short form if the step needs a day, a name or a reason. */
export function StepButton({
  type, cheque, accounts = [], suppliers = [], className = "button", label,
}: {
  type: StepType;
  cheque: StepCheque;
  accounts?: { id: string; name: string }[];
  suppliers?: string[];
  className?: string;
  label?: string;
}) {
  const { today } = useRegister();
  const [open, setOpen] = useState(false);
  const words = wordsFor(type, cheque);
  const own = cheque.direction === "issued";
  const base = { id: cheque.id, version: cheque.version };

  if (type === "take_back") {
    return <ActionButton action={stepAction} values={{ ...base, type }} className={className}>{label ?? `Taken back from ${cheque.passedToName}`}</ActionButton>;
  }

  const account = (
    <SelectField label="Into" name="accountId" options={accounts.map((item) => [item.id, item.name] as const)} defaultValue={cheque.accountId ?? accounts[0]?.id} />
  );
  const day = (text: string) => <TextField label={text} name="on" type="date" defaultValue={today} max={today} />;
  const how = (
    <SelectField
      label="How" name="how"
      options={SETTLED_HOW.filter((option) => option !== "new_cheque" || type === "settle").map((option) => [option, SETTLED_HOW_LABEL[option]] as const)}
    />
  );

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label ?? words.button}</button>
      <Dialog open={open} onClose={() => setOpen(false)} title={words.title}>
        <ActionForm action={stepAction} onDone={() => setOpen(false)}>
          <input type="hidden" name="id" value={base.id} />
          <input type="hidden" name="version" value={base.version} />
          <input type="hidden" name="type" value={type} />
          <p className="soft">Cheque {cheque.chequeNo}, {own ? "to" : "from"} {cheque.personName}.{words.lead ? ` ${words.lead}` : ""}</p>

          {type === "deposit" && <>{day("Deposited on")}{account}</>}
          {type === "pass_on" && (
            <>
              <TextField label="Supplier" name="toName" suggestions={suppliers} autoComplete="off" autoFocus />
              {day("Passed on")}
            </>
          )}
          {type === "hold" && <TextField label="Until" name="until" type="date" min={addDays(cheque.due, 1)} autoFocus />}
          {type === "clear" && day("Cleared on")}
          {type === "bounce" && (
            <>
              {day("Bounced on")}
              <SelectField label="The bank's reason" name="reason" options={BOUNCE_REASONS.map((reason) => [reason, reason] as const)} />
            </>
          )}
          {type === "present_again" && own && (
            <>
              <input type="hidden" name="by" value="supplier" />
              <TextField label="They will deposit it on" name="on" type="date" defaultValue={today} />
            </>
          )}
          {type === "present_again" && !own && (
            <>
              {cheque.passedToName ? (
                <SelectField label="Who presents it" name="by" options={[["us", "We do"], ["supplier", cheque.passedToName]] as const} />
              ) : (
                <input type="hidden" name="by" value="us" />
              )}
              {day("Presented on")}
              {account}
            </>
          )}
          {(type === "settle" || type === "pay_supplier") && <>{day("Paid on")}{how}</>}
          {type === "give_back" && day("Given back on")}
          {type === "cancel" && day("Cancelled on")}

          <div className="form-actions">
            <SubmitButton>{words.save}</SubmitButton>
            <button type="button" className="text-button" onClick={() => setOpen(false)}>Not now</button>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}
