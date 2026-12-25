import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { cache } from "react";
import {
  applyStep, dueDate, lastValidDay, OPEN_STATUSES, type ChequeState, type ChequeStep, type Direction, type Status, type StepCheque,
} from "@/lib/cheque";
import { isBankingDay, nextBankingDay } from "@/lib/calendar";
import { toCoverLines, type CoverLine } from "@/lib/cover";
import { addDays, type IsoDate } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { listAccounts, mainAccount, requireAccount, type AccountNow } from "./accounts";
import { getDb, type Executor } from "./db";
import { accounts, cheques, history, people, photos, type Cheque } from "./db/schema";
import { NOT_FOUND, UserError } from "./errors";
import { diff, record, type HistoryEntry } from "./history";
import { requirePermission, type Member } from "./member";
import { ensurePerson, listNames, nameKey } from "./people";
import { newId } from "./secrets";

const passedTo = alias(people, "passed_to");

/** A cheque with the names a reader needs. */
export interface ChequeRow extends Cheque {
  personName: string;
  personPhone: string | null;
  passedToName: string | null;
  passedToPhone: string | null;
  accountName: string | null;
}

function selectRows(db: Executor) {
  return db
    .select({
      cheque: cheques, personName: people.name, personPhone: people.phone,
      passedToName: passedTo.name, passedToPhone: passedTo.phone, accountName: accounts.name,
    })
    .from(cheques)
    .innerJoin(people, eq(people.id, cheques.personId))
    .leftJoin(passedTo, eq(passedTo.id, cheques.passedToId))
    .leftJoin(accounts, eq(accounts.id, cheques.accountId))
    .$dynamic();
}

const flatten = ({ cheque, ...names }: { cheque: Cheque } & Omit<ChequeRow, keyof Cheque>): ChequeRow => ({ ...cheque, ...names });

/** The day a cheque is due, in SQL. Matches dueDate() in lib/cheque.ts. */
const dueOn = sql<string>`max(${cheques.chequeDate}, coalesce(${cheques.holdUntil}, ''))`;

export function chequeLabel(chequeNo: string, personName: string): string {
  return `Cheque ${chequeNo}, ${personName}`;
}

/* ------------------------------------------------------------------ reading */

export interface ChequeFilter {
  direction?: Direction;
  /** "open" is every cheque whose money has not moved yet. */
  status?: Status | "open";
  personId?: string;
  from?: IsoDate;
  to?: IsoDate;
  search?: string;
  /** Oldest due date first unless asked otherwise. */
  newestFirst?: boolean;
}

function conditions(member: Member, filter: ChequeFilter): SQL | undefined {
  const where: (SQL | undefined)[] = [eq(cheques.businessId, member.business.id)];
  if (filter.direction) where.push(eq(cheques.direction, filter.direction));
  if (filter.status === "open") where.push(inArray(cheques.status, OPEN_STATUSES));
  else if (filter.status) where.push(eq(cheques.status, filter.status));
  if (filter.personId) where.push(or(eq(cheques.personId, filter.personId), eq(cheques.passedToId, filter.personId)));
  if (filter.from) where.push(gte(dueOn, filter.from));
  if (filter.to) where.push(lte(dueOn, filter.to));
  const search = filter.search?.trim();
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const has = (column: SQL | typeof cheques.chequeNo) => sql`${column} like ${pattern} escape '\\'`;
    const amount = parseAmount(search, member.money.currency);
    where.push(
      or(
        has(cheques.chequeNo), has(sql`${people.name}`), has(sql`${passedTo.name}`), has(sql`${cheques.bank}`), has(sql`${cheques.reference}`),
        amount ? eq(cheques.amount, amount) : undefined,
      ),
    );
  }
  return and(...where);
}

export const PAGE_SIZE = 50;

export interface ChequeList {
  rows: ChequeRow[];
  total: number;
  amount: number;
}

export async function listCheques(member: Member, filter: ChequeFilter, page?: number): Promise<ChequeList> {
  const db = await getDb();
  const where = conditions(member, filter);
  const order = filter.newestFirst ? [desc(dueOn), desc(cheques.chequeNo)] : [asc(dueOn), asc(cheques.chequeNo)];
  const list = selectRows(db).where(where).orderBy(...order);
  const [rows, totals] = await Promise.all([
    page ? list.limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE) : list,
    db
      .select({ total: count(), amount: sql<number>`coalesce(sum(${cheques.amount}), 0)`.mapWith(Number) })
      .from(cheques)
      .innerJoin(people, eq(people.id, cheques.personId))
      .leftJoin(passedTo, eq(passedTo.id, cheques.passedToId))
      .where(where)
      .get(),
  ]);
  return { rows: rows.map(flatten), total: totals?.total ?? 0, amount: totals?.amount ?? 0 };
}

export async function getCheque(member: Member, id: string): Promise<ChequeRow | null> {
  const db = await getDb();
  const row = await selectRows(db).where(and(eq(cheques.id, id), eq(cheques.businessId, member.business.id))).get();
  return row ? flatten(row) : null;
}

/** The cheque this one replaced, the one that replaced it, and the others handed over with it. */
export async function getRelated(member: Member, cheque: Cheque) {
  const db = await getDb();
  const mine = eq(cheques.businessId, member.business.id);
  const [replaced, replacement, series] = await Promise.all([
    cheque.replacesId ? selectRows(db).where(and(mine, eq(cheques.id, cheque.replacesId))).get() : undefined,
    selectRows(db).where(and(mine, eq(cheques.replacesId, cheque.id))).get(),
    cheque.seriesId ? selectRows(db).where(and(mine, eq(cheques.seriesId, cheque.seriesId))).orderBy(asc(cheques.chequeDate)) : [],
  ]);
  return {
    replaced: replaced ? flatten(replaced) : null,
    replacement: replacement ? flatten(replacement) : null,
    series: series.map(flatten),
  };
}

/* ------------------------------------------------------------------ entering */

export interface ChequeInput {
  direction: Direction;
  personName: string;
  phone?: string | null;
  chequeNo: string;
  /** Received cheques only. Our own take the bank of the account they are drawn on. */
  bank: string;
  accountId?: string | null;
  amount: number;
  chequeDate: IsoDate;
  givenOn: IsoDate;
  reference: string | null;
  note: string | null;
  replacesId?: string | null;
  /** Set by an import that brings in cheques already on their way. */
  progress?: Partial<Omit<ChequeState, "direction" | "chequeDate">> & { status: Status };
  passedToName?: string | null;
}

/** Which of these are in the register already, or come twice in the same list, by position. Changes nothing. */
export async function findKnown(
  member: Member, inputs: Pick<ChequeInput, "direction" | "personName" | "chequeNo" | "accountId">[],
): Promise<number[]> {
  const db = await getDb();
  const [names, main] = await Promise.all([listNames(member), mainAccount(db, member)]);
  const ids = new Map(names.map((person) => [nameKey(person.name), person.id]));
  return findDuplicates(db, member, inputs.map(({ direction, personName, chequeNo, accountId }) => ({
    direction, chequeNo, accountId: direction === "issued" ? (accountId ?? main.id) : null,
    personId: ids.get(nameKey(personName)) ?? `new ${nameKey(personName)}`,
  })));
}

export interface CreateOptions {
  allowDuplicates?: boolean;
  /** Marks the cheques as handed over together. */
  asSeries?: boolean;
  action?: "create" | "import";
}

export async function createCheques(member: Member, inputs: ChequeInput[], options: CreateOptions = {}): Promise<Cheque[]> {
  requirePermission(member, "cheques.write");
  // An import keeps its batch even for one line, so that it can be taken back.
  const batchId = inputs.length > 1 || options.action === "import" ? newId() : null;
  const db = await getDb();

  return db.transaction(async (tx) => {
    const main = await mainAccount(tx, member);
    const accountCache = new Map([[main.id, main]]);
    const peopleCache = new Map<string, string>();
    const personId = async (name: string, kind: "customer" | "supplier", phone?: string | null) => {
      const key = `${kind}:${nameKey(name)}`;
      let id = peopleCache.get(key);
      if (!id) {
        id = (await ensurePerson(tx, member, name, kind, phone, batchId ?? undefined)).id;
        peopleCache.set(key, id);
      }
      return id;
    };

    const rows: (typeof cheques.$inferInsert)[] = [];
    for (const input of inputs) {
      const own = input.direction === "issued";
      const accountId = input.accountId ?? (own || input.progress?.depositedOn ? main.id : null);
      if (accountId && !accountCache.has(accountId)) accountCache.set(accountId, await requireAccount(tx, member, accountId));
      const account = accountId ? accountCache.get(accountId)! : null;
      rows.push({
        id: newId(),
        businessId: member.business.id,
        direction: input.direction,
        personId: await personId(input.personName, own ? "supplier" : "customer", input.phone),
        accountId,
        chequeNo: input.chequeNo,
        bank: own ? account!.bank || account!.name : input.bank,
        amount: input.amount,
        chequeDate: input.chequeDate,
        givenOn: input.givenOn,
        reference: input.reference,
        note: input.note,
        status: own ? "issued" : "in_hand",
        ...input.progress,
        ...(input.passedToName ? { passedToId: await personId(input.passedToName, "supplier") } : {}),
        replacesId: input.replacesId ?? null,
        seriesId: options.asSeries ? batchId : null,
        createdBy: member.user.id,
        createdAt: new Date(),
      });
    }

    if (!options.allowDuplicates) {
      const taken = await findDuplicates(tx, member, rows);
      if (taken.length > 0) {
        const numbers = taken.map((index) => rows[index]!.chequeNo);
        const first = numbers.slice(0, 3).join(", ");
        throw new UserError(
          numbers.length === 1
            ? `Cheque ${first} from ${inputs[taken[0]!]!.direction === "issued" ? "this account" : inputs[taken[0]!]!.personName} is already in your register.`
            : `${numbers.length} of these are already in your register: ${first}${numbers.length > 3 ? " and more" : ""}.`,
          undefined,
          "duplicate",
        );
      }
    }

    if (inputs[0]?.replacesId) await requireCheque(tx, member, inputs[0].replacesId);

    const saved: Cheque[] = [];
    for (let i = 0; i < rows.length; i += 100) saved.push(...(await tx.insert(cheques).values(rows.slice(i, i + 100)).returning()));
    await record(
      tx, member,
      saved.map((cheque, index): HistoryEntry => ({
        subject: "cheque", subjectId: cheque.id, subjectLabel: chequeLabel(cheque.chequeNo, inputs[index]!.personName.trim()),
        action: options.action ?? "create", batchId,
      })),
    );
    return saved;
  });
}

type DuplicateKey = Pick<typeof cheques.$inferInsert, "direction" | "personId" | "accountId" | "chequeNo">;

/**
 * The same number from the same person, or from the same account of ours. The bank is left out on purpose:
 * one person types "HBL", the next "Habib Bank", and a cheque counted twice is money that will not arrive.
 */
function duplicateKey(row: DuplicateKey): string {
  const source = row.direction === "issued" ? row.accountId : row.personId;
  return `${row.direction}|${source}|${row.chequeNo.toLowerCase().replace(/^0+(?=.)/, "")}`;
}

async function findDuplicates(tx: Executor, member: Member, rows: DuplicateKey[]): Promise<number[]> {
  const existing = new Set<string>();
  const personIds = [...new Set(rows.map((row) => row.personId))];
  const columns = { direction: cheques.direction, personId: cheques.personId, accountId: cheques.accountId, chequeNo: cheques.chequeNo };
  const mine = eq(cheques.businessId, member.business.id);
  if (rows.some((row) => row.direction === "received")) {
    for (let i = 0; i < personIds.length; i += 200) {
      const found = await tx.select(columns).from(cheques).where(and(mine, inArray(cheques.personId, personIds.slice(i, i + 200))));
      found.forEach((row) => existing.add(duplicateKey(row)));
    }
  }
  if (rows.some((row) => row.direction === "issued")) {
    const found = await tx.select(columns).from(cheques).where(and(mine, eq(cheques.direction, "issued")));
    found.forEach((row) => existing.add(duplicateKey(row)));
  }
  const taken: number[] = [];
  rows.forEach((row, index) => {
    const key = duplicateKey(row);
    if (existing.has(key)) taken.push(index);
    existing.add(key);
  });
  return taken;
}

async function requireCheque(tx: Executor, member: Member, id: string): Promise<ChequeRow> {
  const row = await selectRows(tx).where(and(eq(cheques.id, id), eq(cheques.businessId, member.business.id))).get();
  if (!row) throw new UserError(NOT_FOUND);
  return flatten(row);
}

/* ------------------------------------------------------------------ changing */

const CHANGED_MEANWHILE = "Someone else changed this cheque a moment ago. Check it again, then make your change.";

/** Saves only if nobody else has changed the cheque since it was read. */
async function saveCheque(tx: Executor, before: Cheque, patch: Partial<Cheque>): Promise<void> {
  const result = await tx
    .update(cheques)
    .set({ ...patch, version: before.version + 1 })
    .where(and(eq(cheques.id, before.id), eq(cheques.version, before.version)));
  if (result.rowsAffected === 0) throw new UserError(CHANGED_MEANWHILE);
}

export type ChequeEdit = Omit<ChequeInput, "direction" | "progress" | "passedToName" | "replacesId">;

export async function editCheque(member: Member, id: string, version: number, input: ChequeEdit): Promise<void> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const before = await requireCheque(tx, member, id);
    if (before.version !== version) throw new UserError(CHANGED_MEANWHILE);
    const own = before.direction === "issued";
    const person = await ensurePerson(tx, member, input.personName, own ? "supplier" : "customer", input.phone);
    const account = own ? await requireAccount(tx, member, input.accountId ?? "") : null;
    const firstEvent = [before.depositedOn, before.clearedOn, before.bouncedOn].filter((day) => day !== null).sort()[0];
    if (firstEvent && input.chequeDate > firstEvent) {
      throw new UserError("The bank already acted on this cheque before that date.", { chequeDate: "Too late for what has happened since" });
    }
    const patch: Partial<Cheque> = {
      personId: person.id, chequeNo: input.chequeNo, bank: own ? account!.bank || account!.name : input.bank, amount: input.amount,
      chequeDate: input.chequeDate, givenOn: input.givenOn, reference: input.reference, note: input.note,
      ...(own ? { accountId: account!.id } : {}),
    };
    const changes = diff<Cheque>(before, patch, {
      personId: { from: before.personName, to: person.name },
      accountId: { from: before.accountName, to: account?.name ?? null },
    });
    if (changes.length === 0) return;
    await saveCheque(tx, before, patch);
    await record(tx, member, {
      subject: "cheque", subjectId: id, subjectLabel: chequeLabel(input.chequeNo, person.name), action: "edit", changes,
    });
  });
}

export type StepInput = ChequeStep extends infer S ? (S extends { type: "pass_on" } ? { type: "pass_on"; on: IsoDate; toName: string } : S) : never;

/** Moves a cheque along: deposited, cleared, bounced, passed on and so on. */
export async function takeStep(member: Member, id: string, input: StepInput, version?: number): Promise<void> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  await db.transaction((tx) => stepInside(tx, member, id, input, { version }));
}

async function stepInside(
  tx: Executor, member: Member, id: string, input: StepInput, options: { version?: number; batchId?: string | null } = {},
): Promise<void> {
  const before = await requireCheque(tx, member, id);
  if (options.version !== undefined && before.version !== options.version) throw new UserError(CHANGED_MEANWHILE);

  const labels: Parameters<typeof diff<Cheque>>[2] = {};
  let step: ChequeStep;
  if (input.type === "pass_on") {
    const supplier = await ensurePerson(tx, member, input.toName, "supplier");
    if (supplier.id === before.personId) {
      throw new UserError("That is the customer who gave you this cheque.", { toName: "Choose a supplier" });
    }
    labels.passedToId = { from: before.passedToName, to: supplier.name };
    step = { type: "pass_on", on: input.on, toId: supplier.id };
  } else {
    step = input;
  }
  if ((step.type === "deposit" || step.type === "present_again") && step.accountId) {
    const account = await requireAccount(tx, member, step.accountId);
    labels.accountId = { from: before.accountName, to: account.name };
  }
  if (step.type === "take_back") labels.passedToId = { from: before.passedToName, to: null };

  const result = applyStep(before, step, member.today);
  if (!result.ok) throw new UserError(result.error);
  const patch = result.patch as Partial<Cheque>;
  await saveCheque(tx, before, patch);
  await record(tx, member, {
    subject: "cheque", subjectId: id, subjectLabel: chequeLabel(before.chequeNo, before.personName),
    action: step.type, changes: diff<Cheque>(before, patch, labels), batchId: options.batchId ?? null,
  });
}

const UNDOABLE = ["deposit", "pass_on", "take_back", "hold", "clear", "bounce", "present_again", "settle", "pay_supplier", "give_back", "cancel"];

/** The step that Undo would take back, if there is one. */
export async function lastStep(tx: Executor, member: Member, chequeId: string) {
  return tx
    .select()
    .from(history)
    .where(
      and(
        eq(history.businessId, member.business.id), eq(history.subject, "cheque"), eq(history.subjectId, chequeId),
        inArray(history.action, UNDOABLE), isNull(history.undoneAt),
      ),
    )
    .orderBy(desc(history.id))
    .limit(1)
    .get();
}

/** Puts a cheque back to how it was before the last step. The history keeps both the step and the undo. */
export async function undoLastStep(member: Member, id: string, version: number): Promise<void> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const before = await requireCheque(tx, member, id);
    if (before.version !== version) throw new UserError(CHANGED_MEANWHILE);
    const step = await lastStep(tx, member, id);
    if (!step) throw new UserError("There is nothing to undo.");
    const patch = Object.fromEntries(step.changes.map((change) => [change.field, change.from])) as Partial<Cheque>;
    await saveCheque(tx, before, patch);
    await tx.update(history).set({ undoneAt: new Date() }).where(eq(history.id, step.id));
    await record(tx, member, {
      subject: "cheque", subjectId: id, subjectLabel: chequeLabel(before.chequeNo, before.personName), action: "undo",
      changes: step.changes.map((change) => ({
        field: change.field, from: change.to, to: change.from, fromLabel: change.toLabel, toLabel: change.fromLabel,
      })),
    });
  });
}

export async function deleteCheque(member: Member, id: string): Promise<void> {
  requirePermission(member, "cheques.delete");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const cheque = await requireCheque(tx, member, id);
    await tx.delete(photos).where(eq(photos.chequeId, id));
    await tx.delete(cheques).where(eq(cheques.id, id));
    // Enough to type it in again if it was deleted by mistake.
    const kept = { amount: cheque.amount, chequeDate: cheque.chequeDate, bank: cheque.bank, status: cheque.status };
    await record(tx, member, {
      subject: "cheque", subjectId: id, subjectLabel: chequeLabel(cheque.chequeNo, cheque.personName), action: "delete",
      changes: Object.entries(kept).map(([field, from]) => ({ field, from, to: null })),
    });
  });
}

/** The little that a step button has to know. */
export function toStepCheque(cheque: ChequeRow): StepCheque {
  const { id, version, direction, chequeNo, personName, passedToName, accountId } = cheque;
  return { id, version, direction, chequeNo, personName, passedToName, accountId, due: dueDate(cheque) };
}

/* ------------------------------------------------------------------ the bank run */

/** Cheques in hand that can go to the bank on the given day, including any that should have gone already. */
export async function readyToDeposit(member: Member, day: IsoDate): Promise<ChequeRow[]> {
  const db = await getDb();
  const rows = await selectRows(db)
    .where(and(eq(cheques.businessId, member.business.id), eq(cheques.status, "in_hand"), lte(dueOn, day)))
    .orderBy(asc(cheques.bank), asc(cheques.chequeNo));
  return rows.map(flatten).filter((cheque) => day <= lastValidDay(cheque.chequeDate, member.business.validityMonths));
}

/** Marks a whole deposit slip at once. If one cheque cannot go in, none do. */
export async function depositMany(member: Member, ids: string[], on: IsoDate, accountId: string): Promise<void> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  const batchId = ids.length > 1 ? newId() : null;
  await db.transaction(async (tx) => {
    for (const id of ids) await stepInside(tx, member, id, { type: "deposit", on, accountId }, { batchId });
  });
}

/* ------------------------------------------------------------------ looking ahead */

/** What the screens need to know about a cheque that is still on its way. */
export type AheadCheque = Pick<
  ChequeRow,
  "id" | "direction" | "status" | "chequeNo" | "personId" | "personName" | "bank" | "amount" | "chequeDate" | "holdUntil" | "passedToName"
>;

export interface Outlook {
  accounts: AccountNow[];
  lines: CoverLine[];
  cheques: AheadCheque[];
}

/** Every cheque that can still move money, with the day it should. Give an account to look at that one alone. */
export async function lookAhead(member: Member, accountId?: string): Promise<Outlook> {
  const db = await getDb();
  const [allAccounts, open] = await Promise.all([
    listAccounts(member),
    selectRows(db)
      .where(
        and(
          eq(cheques.businessId, member.business.id),
          or(inArray(cheques.status, OPEN_STATUSES), eq(cheques.supplierClaim, "open")),
        ),
      )
      .orderBy(asc(dueOn), asc(cheques.chequeNo)),
  ]);
  const main = allAccounts.find((account) => account.isMain) ?? allAccounts[0];
  // A cheque with no account yet will go to the main one.
  const rows = open.map(flatten).filter((cheque) => !accountId || (cheque.accountId ?? main?.id) === accountId);
  const lines = toCoverLines(rows, {
    today: member.today, calendar: member.calendar,
    clearingDays: member.business.clearingDays, validityMonths: member.business.validityMonths,
  });
  return {
    accounts: accountId ? allAccounts.filter((account) => account.id === accountId) : allAccounts,
    lines,
    cheques: rows.map((cheque) => ({
      id: cheque.id, direction: cheque.direction, status: cheque.status, chequeNo: cheque.chequeNo, personId: cheque.personId,
      personName: cheque.personName, bank: cheque.bank, amount: cheque.amount, chequeDate: cheque.chequeDate,
      holdUntil: cheque.holdUntil, passedToName: cheque.passedToName,
    })),
  };
}

export interface BouncedList {
  /** Customers who still owe us for a cheque that came back. */
  owedToUs: ChequeRow[];
  /** Suppliers we owe, because a cheque we passed on came back or our own did. */
  weOwe: ChequeRow[];
}

export async function openBounces(member: Member): Promise<BouncedList> {
  const db = await getDb();
  const rows = (
    await selectRows(db)
      .where(and(eq(cheques.businessId, member.business.id), or(eq(cheques.status, "bounced"), eq(cheques.supplierClaim, "open"))))
      .orderBy(asc(cheques.bouncedOn))
  ).map(flatten);
  return {
    owedToUs: rows.filter((cheque) => cheque.direction === "received" && cheque.status === "bounced"),
    weOwe: rows.filter((cheque) => cheque.supplierClaim === "open" || (cheque.direction === "issued" && cheque.status === "bounced")),
  };
}

export interface TodayList {
  /** Today, until everything that can go in today has gone in. Then the next day the bank is open. */
  depositDay: IsoDate;
  toDeposit: ChequeRow[];
  /** While today's deposit is still open: what comes on top of it next time. */
  nextDay: IsoDate;
  dueNext: ChequeRow[];
  /** The day has passed and nobody has said whether these cleared. */
  unanswered: ChequeRow[];
  /** In hand, and close to the last day a bank will take them, or past it. */
  goingStale: ChequeRow[];
}

const STALE_WARNING_DAYS = 21;

export async function forToday(member: Member): Promise<TodayList> {
  const db = await getDb();
  const nextDay = nextBankingDay(member.today, member.calendar);
  const rows = (
    await selectRows(db)
      .where(and(eq(cheques.businessId, member.business.id), inArray(cheques.status, OPEN_STATUSES)))
      .orderBy(asc(dueOn), asc(cheques.chequeNo))
  ).map(flatten);

  const rules = { today: member.today, calendar: member.calendar, clearingDays: member.business.clearingDays, validityMonths: member.business.validityMonths };
  const lastDay = (cheque: ChequeRow) => lastValidDay(cheque.chequeDate, member.business.validityMonths);
  const expected = (cheque: ChequeRow) => {
    // When the answer was due, worked out as if we had asked on the day the cheque went in.
    const from = cheque.status === "deposited" ? cheque.depositedOn! : dueDate(cheque);
    return toCoverLines([cheque], { ...rules, today: from })[0]?.day ?? from;
  };
  const readyBy = (day: IsoDate) => rows.filter((cheque) => cheque.status === "in_hand" && dueDate(cheque) <= day && day <= lastDay(cheque));
  const readyNow = isBankingDay(member.today, member.calendar) ? readyBy(member.today) : [];
  const readyNext = readyBy(nextDay);
  const goesToday = readyNow.length > 0;
  return {
    depositDay: goesToday ? member.today : nextDay,
    toDeposit: goesToday ? readyNow : readyNext,
    nextDay,
    dueNext: goesToday ? readyNext.filter((cheque) => dueDate(cheque) > member.today) : [],
    unanswered: rows.filter((cheque) => cheque.status !== "in_hand" && expected(cheque) <= member.today),
    goingStale: rows.filter((cheque) => cheque.status === "in_hand" && lastDay(cheque) <= addDays(member.today, STALE_WARNING_DAYS)),
  };
}


/** The numbers beside the Deposit list and Bounced tabs. */
export async function tabCounts(member: Member): Promise<{ deposit: number; bounced: number }> {
  const [today, bounces] = await Promise.all([readToday(member), readBounces(member)]);
  const bounced = new Set([...bounces.owedToUs, ...bounces.weOwe].map((cheque) => cheque.id));
  return { deposit: today.toDeposit.length, bounced: bounced.size };
}

// The page frame and the page itself often need the same lists. These run once per request.
export const readToday = cache(forToday);
export const readBounces = cache(openBounces);
