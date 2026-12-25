import "server-only";
import { and, eq, inArray, like, lt, notInArray } from "drizzle-orm";
import { addDays, type IsoDate } from "@/lib/dates";
import type { Role } from "@/lib/permissions";
import { createBusiness, startSession, type NewSession } from "./auth";
import { limitAttempts } from "./attempts";
import { chequeLabel } from "./cheques";
import { getDb, type Executor } from "./db";
import {
  accounts, businesses, cheques, history, memberships, people, sessions, users, type HistoryChange, type User,
} from "./db/schema";
import { buildDemo, DEMO_ACCOUNTS, DEMO_BUSINESS, DEMO_PEOPLE, DEMO_USERS, type DemoPerson } from "./demo-data";
import { UserError } from "./errors";
import { diff } from "./history";
import { loadMember, type Member } from "./member";
import { nameKey } from "./people";
import { hashSecret, newId } from "./secrets";

export const DEMO_HOURS = 24;
const DEMO_EMAIL = "@demo.invalid";

/** 9 am to 5 pm where the shop is, spread out so that the history reads like working days. */
function workingMoment(day: IsoDate, index: number): Date {
  return new Date(Date.parse(`${day}T04:00:00Z`) + ((index * 37) % 480) * 60_000);
}

/** Makes a separate copy of the demo shop for one visitor. Nobody else sees what they change. */
export async function startDemo(address: string): Promise<NewSession> {
  await limitAttempts(`demo:${address}`, 12, 60);
  const db = await getDb();
  return db.transaction(async (tx) => {
    await clearOldDemos(tx);

    const now = new Date();
    const team = await tx
      .insert(users)
      .values(
        DEMO_USERS.map((user) => {
          const id = newId();
          // Not a valid hash, so nobody can sign in to a demo person with a password.
          return { id, name: user.name, email: `${user.role}-${id}${DEMO_EMAIL}`, passwordHash: "none", createdAt: now };
        }),
      )
      .returning();
    const byRole = Object.fromEntries(DEMO_USERS.map((user, index) => [user.role, team[index]!])) as Record<Role, User>;

    const business = await createBusiness(tx, byRole.owner, { name: DEMO_BUSINESS, country: "PK", isDemo: true });
    await tx.insert(memberships).values(
      (["staff", "viewer"] as const).map((role) => ({ businessId: business.id, userId: byRole[role].id, role, createdAt: now })),
    );
    const member = (await loadMember(tx, byRole.owner.id, business.id))!;
    await fillRegister(tx, member, byRole);
    return startSession(tx, byRole.owner.id, business.id, DEMO_HOURS);
  });
}

async function fillRegister(tx: Executor, member: Member, team: Record<Role, User>): Promise<void> {
  const businessId = member.business.id;
  const { today } = member;
  const start = addDays(today, -165);
  await tx.update(memberships).set({ createdAt: workingMoment(start, 0) }).where(eq(memberships.businessId, businessId));

  // Replace the empty starting account and history with the demo's own.
  await tx.delete(accounts).where(eq(accounts.businessId, businessId));
  await tx.delete(history).where(eq(history.businessId, businessId));
  const accountIds = Object.fromEntries(DEMO_ACCOUNTS.map((account) => [account.key, newId()]));
  await tx.insert(accounts).values(
    DEMO_ACCOUNTS.map(({ key, ...account }) => ({
      ...account, id: accountIds[key]!, businessId, balanceOn: today, createdAt: workingMoment(start, 0),
    })),
  );

  const personIds = Object.fromEntries(Object.keys(DEMO_PEOPLE).map((key) => [key, newId()])) as Record<DemoPerson, string>;
  await tx.insert(people).values(
    (Object.entries(DEMO_PEOPLE) as [DemoPerson, (typeof DEMO_PEOPLE)[DemoPerson]][]).map(([key, person]) => ({
      id: personIds[key], businessId, name: person.name, nameKey: nameKey(person.name), note: person.note,
      isCustomer: person.kind === "customer", isSupplier: person.kind === "supplier", createdAt: workingMoment(start, 1),
    })),
  );

  const seriesIds = new Map<string, string>();
  const chequeRows: (typeof cheques.$inferInsert)[] = [];
  const historyRows: (typeof history.$inferInsert)[] = [];
  buildDemo(today, member.calendar).forEach((demo, index) => {
    const id = newId();
    if (demo.series && !seriesIds.has(demo.series)) seriesIds.set(demo.series, newId());
    const seriesId = demo.series ? seriesIds.get(demo.series)! : null;
    const personName = DEMO_PEOPLE[demo.person].name;
    const entered = workingMoment(demo.givenOn, index);
    chequeRows.push({
      ...demo.state,
      accountId: demo.state.accountId ? accountIds[demo.state.accountId]! : null,
      passedToId: demo.passedTo && demo.state.passedToId ? personIds[demo.passedTo] : null,
      id, businessId, personId: personIds[demo.person], chequeNo: demo.chequeNo, bank: demo.bank, amount: demo.amount,
      givenOn: demo.givenOn, reference: demo.reference ?? null, seriesId, createdBy: team.staff.id, createdAt: entered,
    });

    const base = { businessId, subject: "cheque" as const, subjectId: id, subjectLabel: chequeLabel(demo.chequeNo, personName) };
    historyRows.push({
      ...base, userId: team.staff.id, userName: team.staff.name, action: "create", changes: [], batchId: seriesId, createdAt: entered,
    });
    demo.log.forEach((entry, step) => {
      const accountName = DEMO_ACCOUNTS.find((account) => account.key === entry.patch.accountId)?.name ?? null;
      const changes: HistoryChange[] = diff(entry.before, entry.patch, {
        accountId: { from: null, to: accountName },
        passedToId: { from: null, to: demo.passedTo ? DEMO_PEOPLE[demo.passedTo].name : null },
      }).map((change) => {
        if (change.field === "accountId") return { ...change, from: null, to: accountIds[String(change.to)] ?? null };
        if (change.field === "passedToId") return { ...change, to: demo.passedTo ? personIds[demo.passedTo] : null };
        return change;
      });
      const by = team[entry.by];
      historyRows.push({
        ...base, userId: by.id, userName: by.name, action: entry.action, changes, createdAt: workingMoment(entry.on, index * 3 + step * 11),
      });
    });
  });

  historyRows.push({
    businessId, userId: team.owner.id, userName: team.owner.name, subject: "account", subjectId: accountIds.main!, subjectLabel: DEMO_ACCOUNTS[0].name,
    action: "balance", changes: [{ field: "balance", from: 548_000_00, to: DEMO_ACCOUNTS[0].balance }], createdAt: workingMoment(addDays(today, -1), 12),
  });
  historyRows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  for (let i = 0; i < chequeRows.length; i += 50) await tx.insert(cheques).values(chequeRows.slice(i, i + 50));
  for (let i = 0; i < historyRows.length; i += 100) await tx.insert(history).values(historyRows.slice(i, i + 100));
}

async function clearOldDemos(tx: Executor): Promise<void> {
  const cutoff = new Date(Date.now() - DEMO_HOURS * 3_600_000);
  const old = await tx.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.isDemo, true), lt(businesses.createdAt, cutoff))).limit(20);
  if (old.length === 0) return;
  const ids = old.map((business) => business.id);
  // Cheques hold on to people and accounts, so they go first.
  await tx.delete(cheques).where(inArray(cheques.businessId, ids));
  await tx.delete(businesses).where(inArray(businesses.id, ids));
  await tx.delete(users).where(and(like(users.email, `%${DEMO_EMAIL}`), notInArray(users.id, tx.select({ id: memberships.userId }).from(memberships))));
}

/** Lets a demo visitor see the register as the owner, staff or a viewer would. */
export async function switchDemoRole(member: Member, role: Role, token: string): Promise<void> {
  if (!member.business.isDemo) throw new UserError("Only the demo can switch roles like this.");
  const db = await getDb();
  const person = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.businessId, member.business.id), eq(memberships.role, role)))
    .limit(1)
    .get();
  if (!person) throw new UserError("Nobody in this demo has that role now.");
  await db.update(sessions).set({ userId: person.userId }).where(eq(sessions.tokenHash, hashSecret(token)));
}
