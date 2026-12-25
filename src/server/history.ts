import "server-only";
import { and, desc, eq, inArray, max, sql, type SQL } from "drizzle-orm";
import { getDb, type Executor } from "./db";
import { history, type HistoryChange, type HistoryRow, type HistorySubject } from "./db/schema";
import type { Member } from "./member";

export interface HistoryEntry {
  subject: HistorySubject;
  subjectId: string;
  subjectLabel: string;
  action: string;
  changes?: HistoryChange[];
  batchId?: string | null;
}

/** Writes who did what, in the same transaction as the change itself: either both are saved or neither. */
export async function record(tx: Executor, member: Pick<Member, "user" | "business">, entries: HistoryEntry | HistoryEntry[]) {
  const list = Array.isArray(entries) ? entries : [entries];
  const createdAt = new Date();
  // SQLite limits the values in one statement, and an import can write thousands of rows.
  for (let i = 0; i < list.length; i += 200) {
    await tx.insert(history).values(
      list.slice(i, i + 200).map((entry) => ({
        businessId: member.business.id,
        userId: member.user.id,
        userName: member.user.name,
        subject: entry.subject,
        subjectId: entry.subjectId,
        subjectLabel: entry.subjectLabel,
        action: entry.action,
        changes: entry.changes ?? [],
        batchId: entry.batchId ?? null,
        createdAt,
      })),
    );
  }
}

type Value = HistoryChange["from"];

/** Lists what is different between two versions of the same thing. */
export function diff<T extends object>(before: T, after: Partial<T>, labels: Partial<Record<keyof T, { from?: string | null; to?: string | null }>> = {}): HistoryChange[] {
  return (Object.keys(after) as (keyof T & string)[])
    .filter((field) => (before[field] ?? null) !== (after[field] ?? null))
    .map((field) => {
      const change: HistoryChange = {
        field, from: (before[field] ?? null) as Value, to: (after[field] ?? null) as Value,
      };
      const label = labels[field];
      if (label) Object.assign(change, { fromLabel: label.from ?? null, toLabel: label.to ?? null });
      return change;
    });
}

export interface HistoryFilter {
  userId?: string;
  subject?: HistorySubject;
  page: number;
}

export interface HistoryGroup {
  row: HistoryRow;
  /** How many rows one click wrote. */
  count: number;
}

export const HISTORY_PAGE = 40;

/** The history of the whole business. Rows written together are shown as one. */
export async function listHistory(member: Member, filter: HistoryFilter): Promise<{ groups: HistoryGroup[]; hasMore: boolean }> {
  const db = await getDb();
  const where: SQL[] = [eq(history.businessId, member.business.id)];
  if (filter.userId) where.push(eq(history.userId, filter.userId));
  if (filter.subject) where.push(eq(history.subject, filter.subject));

  const newest = max(history.id);
  const heads = await db
    .select({ id: newest.mapWith(Number), count: sql<number>`count(*)`.mapWith(Number) })
    .from(history)
    .where(and(...where))
    .groupBy(sql`coalesce(${history.batchId}, ${history.id})`)
    .orderBy(desc(newest))
    .limit(HISTORY_PAGE + 1)
    .offset((filter.page - 1) * HISTORY_PAGE);

  const shown = heads.slice(0, HISTORY_PAGE);
  if (shown.length === 0) return { groups: [], hasMore: false };
  const rows = await db.select().from(history).where(inArray(history.id, shown.map((head) => head.id)));
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    groups: shown.map((head) => ({ row: byId.get(head.id)!, count: head.count })),
    hasMore: heads.length > HISTORY_PAGE,
  };
}

export async function historyOf(member: Member, subject: HistorySubject, subjectId: string): Promise<HistoryRow[]> {
  const db = await getDb();
  return db
    .select()
    .from(history)
    .where(and(eq(history.businessId, member.business.id), eq(history.subject, subject), eq(history.subjectId, subjectId)))
    .orderBy(desc(history.id));
}
