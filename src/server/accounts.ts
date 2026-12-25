import "server-only";
import { and, asc, count, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { getDb, type Executor } from "./db";
import { accounts, cheques, type Account } from "./db/schema";
import { UserError } from "./errors";
import { diff, record } from "./history";
import { requirePermission, type Member } from "./member";
import { newId } from "./secrets";
import type { IsoDate } from "@/lib/dates";

export interface AccountNow extends Account {
  /** The balance last typed in, plus and minus every cheque that cleared after that day. */
  balanceNow: number;
}

/** Our accounts, main one first, with what should be in each today. */
export async function listAccounts(member: Member): Promise<AccountNow[]> {
  const db = await getDb();
  const movement = sql<number>`coalesce(sum(case when ${cheques.direction} = 'received' then ${cheques.amount} else -${cheques.amount} end), 0)`;
  const [list, moved] = await Promise.all([
    db.select().from(accounts).where(eq(accounts.businessId, member.business.id)).orderBy(desc(accounts.isMain), asc(accounts.createdAt)),
    db
      .select({ accountId: cheques.accountId, total: movement.mapWith(Number) })
      .from(cheques)
      .innerJoin(accounts, eq(accounts.id, cheques.accountId))
      .where(
        and(
          eq(cheques.businessId, member.business.id),
          eq(cheques.status, "cleared"),
          gt(cheques.clearedOn, accounts.balanceOn),
          // A cheque we passed on paid the supplier. It never touched our account.
          sql`(${cheques.direction} = 'issued' or ${isNotNull(cheques.depositedOn)})`,
        ),
      )
      .groupBy(cheques.accountId),
  ]);
  const byAccount = new Map(moved.map((row) => [row.accountId, row.total]));
  return list.map((account) => ({ ...account, balanceNow: account.balance + (byAccount.get(account.id) ?? 0) }));
}

export async function requireAccount(tx: Executor, member: Member, id: string): Promise<Account> {
  const account = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, id), eq(accounts.businessId, member.business.id)))
    .get();
  if (!account) throw new UserError("Choose one of your bank accounts.", { accountId: "Choose an account" });
  return account;
}

export async function mainAccount(tx: Executor, member: Member): Promise<Account> {
  const account = await tx
    .select()
    .from(accounts)
    .where(eq(accounts.businessId, member.business.id))
    .orderBy(desc(accounts.isMain), asc(accounts.createdAt))
    .limit(1)
    .get();
  if (!account) throw new UserError("Add a bank account in Settings first.");
  return account;
}

export interface AccountInput {
  name: string;
  bank: string;
  lastDigits: string | null;
  overdraft: number;
  isMain: boolean;
}

export async function saveAccount(
  member: Member, id: string | null, input: AccountInput, opening?: { balance: number; balanceOn: IsoDate },
): Promise<Account> {
  requirePermission(member, "settings.manage");
  const db = await getDb();
  return db.transaction(async (tx) => {
    if (input.isMain) await tx.update(accounts).set({ isMain: false }).where(eq(accounts.businessId, member.business.id));

    if (id === null) {
      const account = await tx
        .insert(accounts)
        .values({
          id: newId(), businessId: member.business.id, createdAt: new Date(), ...input,
          balance: opening?.balance ?? 0, balanceOn: opening?.balanceOn ?? member.today,
        })
        .returning()
        .get();
      await record(tx, member, { subject: "account", subjectId: account.id, subjectLabel: account.name, action: "create" });
      return account;
    }

    const before = await requireAccount(tx, member, id);
    // There is always exactly one main account, so the way to change it is to pick another.
    const values = { ...input, isMain: input.isMain || before.isMain };
    const account = await tx.update(accounts).set(values).where(eq(accounts.id, id)).returning().get();
    const changes = diff(before, values);
    if (changes.length > 0) {
      await record(tx, member, { subject: "account", subjectId: id, subjectLabel: account.name, action: "edit", changes });
    }
    return account;
  });
}

/** The figure from the bank's app or statement. From here on, cheques that clear later are added to it. */
export async function setBalance(member: Member, id: string, balance: number, balanceOn: IsoDate): Promise<void> {
  requirePermission(member, "balance.write");
  if (balanceOn > member.today) throw new UserError("That day has not come yet.", { balanceOn: "Choose today or earlier" });
  const db = await getDb();
  await db.transaction(async (tx) => {
    const before = await requireAccount(tx, member, id);
    await tx.update(accounts).set({ balance, balanceOn }).where(eq(accounts.id, id));
    await record(tx, member, {
      subject: "account", subjectId: id, subjectLabel: before.name, action: "balance", changes: diff(before, { balance, balanceOn }),
    });
  });
}

export async function deleteAccount(member: Member, id: string): Promise<void> {
  requirePermission(member, "settings.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const account = await requireAccount(tx, member, id);
    if (account.isMain) throw new UserError("Make another account the main one first.");
    const used = await tx.select({ total: count() }).from(cheques).where(eq(cheques.accountId, id)).get();
    if (used && used.total > 0) throw new UserError("Cheques in the register use this account, so it has to stay.");
    await tx.delete(accounts).where(eq(accounts.id, id));
    await record(tx, member, { subject: "account", subjectId: id, subjectLabel: account.name, action: "delete" });
  });
}
