import "server-only";
import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Role } from "@/lib/permissions";
import { getDb, type Executor } from "./db";
import { invites, memberships, sessions, users } from "./db/schema";
import { UserError } from "./errors";
import { record } from "./history";
import { requirePermission, type Member } from "./member";
import { hashSecret, newId, newInviteCode } from "./secrets";

export const INVITE_DAYS = 7;

export async function listTeam(member: Member) {
  const db = await getDb();
  return db
    .select({ id: users.id, name: users.name, email: users.email, role: memberships.role, joinedAt: memberships.createdAt })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.businessId, member.business.id))
    // Owners first, then everyone in the order they joined.
    .orderBy(sql`${memberships.role} <> 'owner'`, asc(memberships.createdAt), asc(users.name));
}

export async function listOpenInvites(member: Member) {
  const db = await getDb();
  return db
    .select({ id: invites.id, forName: invites.forName, role: invites.role, expiresAt: invites.expiresAt })
    .from(invites)
    .where(and(eq(invites.businessId, member.business.id), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
    .orderBy(desc(invites.createdAt));
}

/** Returns the code once. Only its hash is stored, so it cannot be shown again. */
export async function createInvite(member: Member, input: { forName: string; role: Role }): Promise<string> {
  requirePermission(member, "team.manage");
  const code = newInviteCode();
  const now = new Date();
  const db = await getDb();
  await db.transaction(async (tx) => {
    const id = newId();
    await tx.insert(invites).values({
      id, businessId: member.business.id, codeHash: hashSecret(code), role: input.role, forName: input.forName,
      createdBy: member.user.id, createdAt: now, expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000),
    });
    await record(tx, member, {
      subject: "team", subjectId: id, subjectLabel: input.forName, action: "invite", changes: [{ field: "role", from: null, to: input.role }],
    });
  });
  return code;
}

export async function cancelInvite(member: Member, id: string): Promise<void> {
  requirePermission(member, "team.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(invites)
      .where(and(eq(invites.id, id), eq(invites.businessId, member.business.id), isNull(invites.usedAt)))
      .returning()
      .get();
    if (!removed) throw new UserError("That invite has already been used or cancelled.");
    await record(tx, member, { subject: "team", subjectId: id, subjectLabel: removed.forName, action: "invite_cancel" });
  });
}

async function requireAnotherOwner(tx: Executor, member: Member): Promise<void> {
  const owners = await tx
    .select({ total: count() })
    .from(memberships)
    .where(and(eq(memberships.businessId, member.business.id), eq(memberships.role, "owner")))
    .get();
  if ((owners?.total ?? 0) < 2) throw new UserError("A register needs at least one owner. Make someone else an owner first.");
}

async function requireColleague(tx: Executor, member: Member, userId: string) {
  const row = await tx
    .select({ name: users.name, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.businessId, member.business.id), eq(memberships.userId, userId)))
    .get();
  if (!row) throw new UserError("That person is no longer part of this register.");
  return row;
}

export async function changeRole(member: Member, userId: string, role: Role): Promise<void> {
  requirePermission(member, "team.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const person = await requireColleague(tx, member, userId);
    if (person.role === role) return;
    if (person.role === "owner") await requireAnotherOwner(tx, member);
    await tx
      .update(memberships)
      .set({ role })
      .where(and(eq(memberships.businessId, member.business.id), eq(memberships.userId, userId)));
    await record(tx, member, {
      subject: "team", subjectId: userId, subjectLabel: person.name, action: "role", changes: [{ field: "role", from: person.role, to: role }],
    });
  });
}

/** Takes someone out of the register and signs them out of it. What they did stays in the history. */
export async function removeFromTeam(member: Member, userId: string): Promise<void> {
  requirePermission(member, "team.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const person = await requireColleague(tx, member, userId);
    if (person.role === "owner") await requireAnotherOwner(tx, member);
    await tx.delete(memberships).where(and(eq(memberships.businessId, member.business.id), eq(memberships.userId, userId)));
    await tx.delete(sessions).where(and(eq(sessions.businessId, member.business.id), eq(sessions.userId, userId)));
    await record(tx, member, { subject: "team", subjectId: userId, subjectLabel: person.name, action: "remove" });
  });
}
