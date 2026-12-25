"use server";

import { z } from "zod";
import { BOUNCE_REASONS, SETTLED_HOW } from "@/lib/cheque";
import { memberAction } from "@/server/action";
import { createCheques, deleteCheque, depositMany, editCheque, takeStep, undoLastStep } from "@/server/cheques";
import { UserError } from "@/server/errors";
import { amount, chequeNo, day, id, optionalId, optionalText, text, tick, version } from "@/server/fields";
import type { Member } from "@/server/member";

const direction = z.enum(["received", "issued"]);

const shared = (member: Member) => ({
  personName: text("Enter a name"),
  phone: optionalText(30),
  bank: z.string().trim().max(60).default(""),
  accountId: optionalId,
  givenOn: day("Choose the day it changed hands"),
  reference: optionalText(60),
  note: optionalText(500),
  amount: amount(member.money.currency),
});

function checkBank(input: { direction: string; bank: string }) {
  if (input.direction === "received" && input.bank === "") {
    throw new UserError("Some things need another look.", { bank: "Enter the bank on the cheque" });
  }
}

export const addChequeAction = memberAction(
  (member) => z.object({ ...shared(member), direction, chequeNo, chequeDate: day("Choose the date on the cheque"), replacesId: optionalId, allowDuplicate: tick, another: tick }),
  async (member, { allowDuplicate, another, ...input }) => {
    checkBank(input);
    const [cheque] = await createCheques(member, [input], { allowDuplicates: allowDuplicate });
    if (another) return { message: `Cheque ${cheque!.chequeNo} saved. Ready for the next one.` };
    return { message: "Cheque saved", goTo: `/cheques/${cheque!.id}` };
  },
);

export const addSeriesAction = memberAction(
  (member) => {
    const { amount: amountField, ...rest } = shared(member);
    return z.object({
      ...rest,
      direction,
      allowDuplicate: tick,
      rows: z
        .array(z.object({ chequeNo, chequeDate: day(), amount: amountField }))
        .min(2, "Enter at least two cheques")
        .max(60, "Enter at most 60 cheques at a time"),
    });
  },
  async (member, { rows, allowDuplicate, ...input }) => {
    checkBank(input);
    const saved = await createCheques(member, rows.map((row) => ({ ...input, ...row })), { asSeries: true, allowDuplicates: allowDuplicate });
    return { message: `${saved.length} cheques saved`, goTo: `/cheques/${saved[0]!.id}` };
  },
);

export const editChequeAction = memberAction(
  (member) => z.object({ ...shared(member), id, version, chequeNo, chequeDate: day("Choose the date on the cheque"), direction }),
  async (member, { id: chequeId, version: seen, ...input }) => {
    checkBank(input);
    await editCheque(member, chequeId, seen, input);
    return { message: "Changes saved", goTo: `/cheques/${chequeId}` };
  },
);

const on = day("Choose the day");
const how = z.enum(SETTLED_HOW, { error: "Choose how it was paid" });

const step = z.discriminatedUnion("type", [
  z.object({ type: z.literal("deposit"), on, accountId: z.string().min(1, "Choose an account") }),
  z.object({ type: z.literal("pass_on"), on, toName: text("Enter the supplier's name") }),
  z.object({ type: z.literal("take_back") }),
  z.object({ type: z.literal("hold"), until: day("Choose the new day") }),
  z.object({ type: z.literal("clear"), on }),
  z.object({ type: z.literal("bounce"), on, reason: z.enum(BOUNCE_REASONS, { error: "Choose a reason" }) }),
  z.object({ type: z.literal("present_again"), on, by: z.enum(["us", "supplier"]), accountId: optionalId }),
  z.object({ type: z.literal("settle"), on, how }),
  z.object({ type: z.literal("pay_supplier"), on, how }),
  z.object({ type: z.literal("give_back"), on }),
  z.object({ type: z.literal("cancel"), on }),
]);

const DONE: Record<z.output<typeof step>["type"], string> = {
  deposit: "Marked as deposited",
  pass_on: "Marked as passed on",
  take_back: "Back in your hand",
  hold: "New day saved",
  clear: "Marked as cleared",
  bounce: "Marked as bounced",
  present_again: "Marked as presented again",
  settle: "Marked as paid",
  pay_supplier: "Marked as paid",
  give_back: "Marked as given back",
  cancel: "Cheque cancelled",
};

export const stepAction = memberAction(
  z.object({ id, version }).and(step),
  async (member, { id: chequeId, version: seen, ...input }) => {
    await takeStep(member, chequeId, input, seen);
    // A new cheque in place of a bounced one goes straight to the form for it.
    if (input.type === "settle" && input.how === "new_cheque") {
      return { message: "Now enter the new cheque", goTo: `/cheques/new?replaces=${chequeId}` };
    }
    return { message: DONE[input.type] };
  },
);

export const undoAction = memberAction(z.object({ id, version }), async (member, input) => {
  await undoLastStep(member, input.id, input.version);
  return { message: "Last step taken back" };
});

export const deleteChequeAction = memberAction(z.object({ id }), async (member, input) => {
  await deleteCheque(member, input.id);
  return { message: "Cheque deleted", goTo: "/cheques" };
});

export const depositManyAction = memberAction(
  z.object({
    ids: z.array(id).min(1, "Tick at least one cheque").max(500),
    on: day("Choose the day"),
    accountId: z.string().min(1, "Choose an account"),
  }),
  async (member, input) => {
    await depositMany(member, input.ids, input.on, input.accountId);
    return { message: input.ids.length === 1 ? "1 cheque marked as deposited" : `${input.ids.length} cheques marked as deposited` };
  },
);
