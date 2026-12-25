import "server-only";
import { and, count, desc, eq, gt, inArray, isNull, max, notExists, sql } from "drizzle-orm";
import { givenOnFor, progressOf, type ImportRow, type ImportRules } from "@/lib/import";
import { can } from "@/lib/permissions";
import { createCheques, findKnown, type ChequeInput } from "./cheques";
import { getDb } from "./db";
import { cheques, history, people, photos } from "./db/schema";
import { UserError } from "./errors";
import { record } from "./history";
import { requirePermission, type Member } from "./member";

const SHOWN_FOR_DAYS = 30;

const rulesFor = ({ money, today, calendar, business }: Member): ImportRules => ({
  currency: money.currency, today, calendar, clearingDays: business.clearingDays,
});

/** The browser has read the file already, but what it sends is worked out again here. */
function toInput(row: ImportRow, member: Member, accountId: string | null): ChequeInput {
  const checked = progressOf(row, rulesFor(member));
  if (!checked.ok) throw new UserError(`Cheque ${row.chequeNo}: ${checked.problem}.`);
  const { progress } = checked;
  const { direction, personName, phone, chequeNo, bank, amount, chequeDate, reference, note } = row;
  return {
    direction, personName, phone, chequeNo, bank, amount, chequeDate, reference, note, progress,
    accountId: direction === "issued" || progress.depositedOn ? accountId : null,
    givenOn: givenOnFor(row, member.today),
    passedToName: progress.passedOn ? row.passedTo : null,
  };
}

export async function checkImport(member: Member, rows: ImportRow[], accountId: string | null): Promise<number[]> {
  requirePermission(member, "cheques.write");
  return findKnown(member, rows.map((row) => ({ ...row, accountId })));
}

/** Saves the lines that are not in the register yet: all of them, or none if one cannot be saved. */
export async function importCheques(member: Member, rows: ImportRow[], accountId: string | null): Promise<{ saved: number; skipped: number }> {
  requirePermission(member, "cheques.write");
  const known = new Set(await checkImport(member, rows, accountId));
  const fresh = rows.filter((_, index) => !known.has(index)).map((row) => toInput(row, member, accountId));
  if (fresh.length > 0) await createCheques(member, fresh, { action: "import" });
  return { saved: fresh.length, skipped: known.size };
}

export interface PastImport {
  batchId: string;
  at: Date;
  by: string;
  total: number;
  /** Cheques nobody has touched since, which can still be taken back. */
  untouched: number;
}

const ofImports = (member: Member) => and(
  eq(history.businessId, member.business.id), eq(history.subject, "cheque"), eq(history.action, "import"), isNull(history.undoneAt),
);

/** A cheque that was changed, moved on or photographed after the import is not touched by taking it back. */
const untouched = and(eq(cheques.version, 1), notExists(sql`(select 1 from ${photos} where ${photos.chequeId} = ${cheques.id})`));

export async function listImports(member: Member): Promise<PastImport[]> {
  const db = await getDb();
  const newest = max(history.id);
  const since = new Date(Date.now() - SHOWN_FOR_DAYS * 86_400_000);
  const rows = await db
    .select({ batchId: history.batchId, at: history.createdAt, by: history.userName, total: count(), untouched: count(cheques.id) })
    .from(history)
    .leftJoin(cheques, and(eq(cheques.id, history.subjectId), untouched))
    .where(and(ofImports(member), gt(history.createdAt, since)))
    .groupBy(history.batchId)
    .orderBy(desc(newest))
    .limit(5);
  return rows.flatMap((row) => (row.batchId ? [{ ...row, batchId: row.batchId }] : []));
}

/** Takes an import back out, for a file that turned out to be the wrong one. */
export async function undoImport(member: Member, batchId: string): Promise<{ removed: number; kept: number }> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const batch = and(ofImports(member), eq(history.batchId, batchId));
    const lines = await tx.select({ chequeId: history.subjectId, userId: history.userId }).from(history).where(batch);
    if (lines.length === 0) throw new UserError("That import has already been taken back.");
    if (lines[0]!.userId !== member.user.id && !can(member.role, "cheques.delete")) {
      throw new UserError("Only an owner, or the person who imported these, can take them back.");
    }

    let removed = 0;
    for (let i = 0; i < lines.length; i += 500) {
      const ids = lines.slice(i, i + 500).map((line) => line.chequeId);
      const gone = await tx
        .delete(cheques)
        .where(and(eq(cheques.businessId, member.business.id), inArray(cheques.id, ids), untouched))
        .returning({ id: cheques.id });
      removed += gone.length;
      if (gone.length > 0) await tx.update(history).set({ undoneAt: new Date() }).where(and(batch, inArray(history.subjectId, gone.map((row) => row.id))));
    }
    if (removed === 0) throw new UserError("All of these cheques have been worked on since, so they stay.");

    // Names that came in with the file and have no cheques left go too.
    const added = tx.select({ id: history.subjectId }).from(history).where(and(eq(history.businessId, member.business.id), eq(history.batchId, `${batchId}:people`)));
    await tx.delete(people).where(and(
      eq(people.businessId, member.business.id), inArray(people.id, added),
      notExists(sql`(select 1 from ${cheques} where ${cheques.personId} = ${people.id} or ${cheques.passedToId} = ${people.id})`),
    ));
    await record(tx, member, {
      subject: "business", subjectId: member.business.id, subjectLabel: member.business.name, action: "import_undo",
      changes: [{ field: "count", from: removed, to: null }],
    });
    return { removed, kept: lines.length - removed };
  });
}
