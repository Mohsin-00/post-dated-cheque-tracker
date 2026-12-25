"use server";

import { z } from "zod";
import { STATUSES } from "@/lib/cheque";
import { MAX_IMPORT } from "@/lib/import";
import { MAX_AMOUNT } from "@/lib/money";
import { memberAction } from "@/server/action";
import { chequeNo, day, id, optionalDay, optionalId, optionalText, text } from "@/server/fields";
import { checkImport, importCheques, undoImport } from "@/server/import";

const lines = z.object({
  accountId: optionalId,
  rows: z
    .array(
      z.object({
        direction: z.enum(["received", "issued"]),
        chequeNo,
        personName: text("Enter a name"),
        bank: z.string().trim().max(60),
        chequeDate: day(),
        amount: z.number().int().positive().max(MAX_AMOUNT),
        status: z.enum(STATUSES),
        givenOn: optionalDay,
        reference: optionalText(60),
        holdUntil: optionalDay,
        passedTo: optionalText(80),
        depositedOn: optionalDay,
        clearedOn: optionalDay,
        bouncedOn: optionalDay,
        settledOn: optionalDay,
        phone: optionalText(30),
        note: optionalText(500),
      }),
    )
    .min(1, "There is nothing to import")
    .max(MAX_IMPORT, `Import at most ${MAX_IMPORT} cheques at a time`),
});

const some = (count: number) => (count === 1 ? "1 cheque" : `${count} cheques`);

/** Says which lines are in the register already, so they can be shown before anything is saved. */
export const checkImportAction = memberAction(lines, async (member, { rows, accountId }) => ({ known: await checkImport(member, rows, accountId) }));

export const importAction = memberAction(lines, async (member, { rows, accountId }) => {
  const { saved, skipped } = await importCheques(member, rows, accountId);
  if (saved === 0) return { message: "Every cheque in this file was already in the register" };
  return { message: `${some(saved)} imported${skipped > 0 ? `, ${skipped} left out` : ""}` };
});

export const undoImportAction = memberAction(z.object({ batchId: id }), async (member, { batchId }) => {
  const { removed, kept } = await undoImport(member, batchId);
  return { message: `${some(removed)} taken back out${kept > 0 ? `. ${some(kept)} stayed, because someone has worked on them.` : ""}` };
});
