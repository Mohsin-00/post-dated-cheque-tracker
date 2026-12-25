import "server-only";
import { and, asc, count, eq, or } from "drizzle-orm";
import { summariseRecord, type CustomerRecord } from "@/lib/record";
import { OPEN_STATUSES } from "@/lib/cheque";
import { getDb, type Executor } from "./db";
import { cheques, people, type Person } from "./db/schema";
import { NOT_FOUND, UserError } from "./errors";
import { diff, record } from "./history";
import { requirePermission, type Member } from "./member";
import { newId } from "./secrets";

export type PersonKind = "customer" | "supplier";

export function nameKey(name: string): string {
  return tidyName(name).toLowerCase();
}

export function tidyName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ");
}

/** Finds someone by name or adds them. Someone who starts selling to us as well becomes both. */
export async function ensurePerson(
  tx: Executor, member: Member, name: string, kind: PersonKind, phone?: string | null, batchId?: string,
): Promise<Person> {
  const key = nameKey(name);
  const flag = kind === "customer" ? { isCustomer: true } : { isSupplier: true };
  const found = await tx
    .select()
    .from(people)
    .where(and(eq(people.businessId, member.business.id), eq(people.nameKey, key)))
    .get();

  if (found) {
    const patch: Partial<Person> = {};
    if (!found[kind === "customer" ? "isCustomer" : "isSupplier"]) Object.assign(patch, flag);
    if (phone && !found.phone) patch.phone = phone;
    if (Object.keys(patch).length === 0) return found;
    return tx.update(people).set(patch).where(eq(people.id, found.id)).returning().get();
  }

  const person = await tx
    .insert(people)
    .values({ id: newId(), businessId: member.business.id, name: tidyName(name), nameKey: key, phone: phone || null, createdAt: new Date(), ...flag })
    .returning()
    .get();
  await record(tx, member, {
    subject: "person", subjectId: person.id, subjectLabel: person.name, action: "create", batchId: batchId ? `${batchId}:people` : null,
  });
  return person;
}

export async function getPerson(member: Member, id: string): Promise<Person | null> {
  const db = await getDb();
  const person = await db.select().from(people).where(and(eq(people.id, id), eq(people.businessId, member.business.id))).get();
  return person ?? null;
}

/** Names for the suggestions shown while typing. */
export async function listNames(member: Member): Promise<Pick<Person, "id" | "name" | "phone" | "isCustomer" | "isSupplier">[]> {
  const db = await getDb();
  return db
    .select({ id: people.id, name: people.name, phone: people.phone, isCustomer: people.isCustomer, isSupplier: people.isSupplier })
    .from(people)
    .where(eq(people.businessId, member.business.id))
    .orderBy(asc(people.nameKey));
}

export interface PersonInput {
  name: string;
  phone: string | null;
  note: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
}

export async function savePerson(member: Member, id: string | null, input: PersonInput): Promise<Person> {
  requirePermission(member, "people.write");
  if (!input.isCustomer && !input.isSupplier) {
    throw new UserError("Say whether this is a customer, a supplier or both.", { isCustomer: "Tick at least one" });
  }
  const db = await getDb();
  return db.transaction(async (tx) => {
    const key = nameKey(input.name);
    const same = await tx
      .select({ id: people.id })
      .from(people)
      .where(and(eq(people.businessId, member.business.id), eq(people.nameKey, key)))
      .get();
    if (same && same.id !== id) {
      throw new UserError("You already have someone with this name.", { name: "This name is taken" });
    }
    const values = { ...input, name: tidyName(input.name), nameKey: key };

    if (id === null) {
      const person = await tx
        .insert(people)
        .values({ id: newId(), businessId: member.business.id, createdAt: new Date(), ...values })
        .returning()
        .get();
      await record(tx, member, { subject: "person", subjectId: person.id, subjectLabel: person.name, action: "create" });
      return person;
    }

    const before = await tx.select().from(people).where(and(eq(people.id, id), eq(people.businessId, member.business.id))).get();
    if (!before) throw new UserError(NOT_FOUND);
    const changes = diff(before, { name: values.name, phone: values.phone, note: values.note, isCustomer: values.isCustomer, isSupplier: values.isSupplier });
    if (changes.length === 0) return before;
    const person = await tx.update(people).set(values).where(eq(people.id, id)).returning().get();
    await record(tx, member, { subject: "person", subjectId: id, subjectLabel: person.name, action: "edit", changes });
    return person;
  });
}

export async function deletePerson(member: Member, id: string): Promise<void> {
  requirePermission(member, "cheques.delete");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const person = await tx.select().from(people).where(and(eq(people.id, id), eq(people.businessId, member.business.id))).get();
    if (!person) throw new UserError(NOT_FOUND);
    const used = await tx
      .select({ total: count() })
      .from(cheques)
      .where(and(eq(cheques.businessId, member.business.id), or(eq(cheques.personId, id), eq(cheques.passedToId, id))))
      .get();
    if (used && used.total > 0) throw new UserError(`${person.name} has cheques in the register, so the name has to stay.`);
    await tx.delete(people).where(eq(people.id, id));
    await record(tx, member, { subject: "person", subjectId: id, subjectLabel: person.name, action: "delete" });
  });
}

export interface PersonSummary extends Person {
  record: CustomerRecord;
  /** Their cheques we still hold or wait on. */
  openIn: { count: number; amount: number };
  /** Our cheques they have not cashed yet. */
  openOut: { count: number; amount: number };
}

/** Everyone, with how their cheques have turned out. One query, counted here. */
export async function listPeople(member: Member): Promise<PersonSummary[]> {
  const db = await getDb();
  const [everyone, all] = await Promise.all([
    db.select().from(people).where(eq(people.businessId, member.business.id)).orderBy(asc(people.nameKey)),
    db
      .select({
        personId: cheques.personId, direction: cheques.direction, status: cheques.status, amount: cheques.amount,
        chequeDate: cheques.chequeDate, bounceCount: cheques.bounceCount, holdCount: cheques.holdCount,
      })
      .from(cheques)
      .where(eq(cheques.businessId, member.business.id)),
  ]);
  const byPerson = Map.groupBy(all, (cheque) => cheque.personId);
  return everyone.map((person) => {
    const theirs = byPerson.get(person.id) ?? [];
    const received = theirs.filter((cheque) => cheque.direction === "received");
    const total = (list: typeof theirs) => {
      const open = list.filter((cheque) => OPEN_STATUSES.includes(cheque.status));
      return { count: open.length, amount: open.reduce((sum, cheque) => sum + cheque.amount, 0) };
    };
    return {
      ...person,
      record: summariseRecord(received),
      openIn: total(received),
      openOut: total(theirs.filter((cheque) => cheque.direction === "issued")),
    };
  });
}
