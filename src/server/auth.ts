import "server-only";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { COUNTRIES, type CountryCode } from "@/lib/countries";
import { todayIn } from "@/lib/dates";
import type { Role } from "@/lib/permissions";
import { forgetAttempts, limitAttempts } from "./attempts";
import { getDb, type Executor } from "./db";
import { accounts, businesses, holidays, invites, memberships, sessions, users, type Business, type User } from "./db/schema";
import { UserError } from "./errors";
import { record } from "./history";
import { hashPassword, verifyPassword } from "./password";
import { hashSecret, newId, newSessionToken } from "./secrets";

export const SESSION_DAYS = 30;

/** Where a new session points. The token goes into the cookie and is not kept anywhere else. */
export interface NewSession {
  token: string;
  expiresAt: Date;
}

export async function startSession(tx: Executor, userId: string, businessId: string, hours = SESSION_DAYS * 24): Promise<NewSession> {
  const token = newSessionToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + hours * 3_600_000);
  await tx.delete(sessions).where(lt(sessions.expiresAt, now));
  await tx.insert(sessions).values({ tokenHash: hashSecret(token), userId, businessId, createdAt: now, expiresAt });
  return { token, expiresAt };
}

export async function endSession(token: string): Promise<void> {
  const db = await getDb();
  await db.delete(sessions).where(eq(sessions.tokenHash, hashSecret(token)));
}

const cleanEmail = (email: string) => email.trim().toLowerCase();

async function createUser(tx: Executor, input: { name: string; email: string; passwordHash: string }): Promise<User> {
  const email = cleanEmail(input.email);
  const taken = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).get();
  if (taken) {
    throw new UserError("There is already an account with this email. Sign in instead.", { email: "Already has an account" });
  }
  return tx
    .insert(users)
    .values({ id: newId(), name: input.name, email, passwordHash: input.passwordHash, createdAt: new Date() })
    .returning()
    .get();
}

/** A new business starts with its country's usual settings and one bank account, ready to use. */
export async function createBusiness(
  tx: Executor, owner: User, input: { name: string; country: CountryCode; isDemo?: boolean },
): Promise<Business> {
  const country = COUNTRIES[input.country];
  const now = new Date();
  const business = await tx
    .insert(businesses)
    .values({
      id: newId(), name: input.name, country: input.country, currency: country.currency, grouping: country.grouping,
      timeZone: country.timeZone, dialCode: country.dialCode, closedWeekdays: country.closedWeekdays,
      clearingDays: 2, validityMonths: country.validityMonths, isDemo: input.isDemo ?? false, createdAt: now,
    })
    .returning()
    .get();
  await tx.insert(memberships).values({ businessId: business.id, userId: owner.id, role: "owner", createdAt: now });
  await tx.insert(accounts).values({
    id: newId(), businessId: business.id, name: "Current account", bank: "", balance: 0,
    balanceOn: todayIn(country.timeZone, now), isMain: true, createdAt: now,
  });
  if (country.holidays.length > 0) {
    await tx.insert(holidays).values(country.holidays.map(([day, name]) => ({ businessId: business.id, day, name })));
  }
  await record(tx, { user: owner, business }, {
    subject: "business", subjectId: business.id, subjectLabel: business.name, action: "create",
  });
  return business;
}

export interface SignUpInput {
  name: string;
  email: string;
  password: string;
  businessName: string;
  country: CountryCode;
}

export async function signUp(input: SignUpInput): Promise<NewSession & { userId: string; businessId: string }> {
  const passwordHash = await hashPassword(input.password);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const user = await createUser(tx, { name: input.name, email: input.email, passwordHash });
    const business = await createBusiness(tx, user, { name: input.businessName, country: input.country });
    return { ...(await startSession(tx, user.id, business.id)), userId: user.id, businessId: business.id };
  });
}

// Checked when the email is unknown, so that a wrong email takes as long as a wrong password.
let decoy: Promise<string> | undefined;

const WRONG = "That email and password do not match.";

export async function signIn(input: { email: string; password: string }, address: string): Promise<NewSession> {
  const email = cleanEmail(input.email);
  const byEmail = `sign-in:${email}`;
  await limitAttempts(byEmail, 8, 15);
  await limitAttempts(`sign-in-from:${address}`, 40, 15);

  const db = await getDb();
  const user = await db.select().from(users).where(eq(users.email, email)).get();
  decoy ??= hashPassword(newSessionToken());
  const matches = await verifyPassword(input.password, user?.passwordHash ?? (await decoy));
  if (!user || !matches) throw new UserError(WRONG);

  const place = await db
    .select({ businessId: memberships.businessId })
    .from(memberships)
    .where(eq(memberships.userId, user.id))
    .orderBy(memberships.createdAt)
    .limit(1)
    .get();
  if (!place) throw new UserError("You are not part of any register now. Ask the owner for a new invite link.");
  await forgetAttempts(byEmail);
  return startSession(db, user.id, place.businessId);
}

export async function changePassword(userId: string, input: { current: string; next: string }, keepToken: string | undefined): Promise<void> {
  await limitAttempts(`password:${userId}`, 8, 15);
  const db = await getDb();
  const user = await db.select().from(users).where(eq(users.id, userId)).get();
  if (!user || !(await verifyPassword(input.current, user.passwordHash))) {
    throw new UserError("Your current password is not right.", { current: "Not right" });
  }
  const passwordHash = await hashPassword(input.next);
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
    // Sign out every other device, in case the old password was known to someone else.
    const open = await tx.select({ tokenHash: sessions.tokenHash }).from(sessions).where(eq(sessions.userId, userId));
    const keep = keepToken ? hashSecret(keepToken) : null;
    for (const session of open) {
      if (session.tokenHash !== keep) await tx.delete(sessions).where(eq(sessions.tokenHash, session.tokenHash));
    }
  });
  await forgetAttempts(`password:${userId}`);
}

/* ------------------------------------------------------------------ joining by invite */

export interface OpenInvite {
  id: string;
  businessId: string;
  businessName: string;
  role: Role;
  forName: string;
}

export async function findInvite(code: string): Promise<OpenInvite | null> {
  const db = await getDb();
  return readInvite(db, code);
}

async function readInvite(tx: Executor, code: string): Promise<OpenInvite | null> {
  const row = await tx
    .select({ id: invites.id, businessId: invites.businessId, businessName: businesses.name, role: invites.role, forName: invites.forName })
    .from(invites)
    .innerJoin(businesses, eq(businesses.id, invites.businessId))
    .where(and(eq(invites.codeHash, hashSecret(code)), isNull(invites.usedAt), gt(invites.expiresAt, new Date())))
    .get();
  return row ?? null;
}

const INVITE_GONE = "This invite link has been used or has run out. Ask the owner for a new one.";

async function useInvite(tx: Executor, code: string, user: User): Promise<Business> {
  const invite = await readInvite(tx, code);
  if (!invite) throw new UserError(INVITE_GONE);
  const already = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.businessId, invite.businessId), eq(memberships.userId, user.id)))
    .get();
  if (already) throw new UserError("You are already part of this register.");
  // Only one person can use a link, even if two open it at the same moment.
  const claimed = await tx.update(invites).set({ usedAt: new Date() }).where(and(eq(invites.id, invite.id), isNull(invites.usedAt)));
  if (claimed.rowsAffected === 0) throw new UserError(INVITE_GONE);
  await tx.insert(memberships).values({ businessId: invite.businessId, userId: user.id, role: invite.role, createdAt: new Date() });
  const business = (await tx.select().from(businesses).where(eq(businesses.id, invite.businessId)).get())!;
  await record(tx, { user, business }, {
    subject: "team", subjectId: user.id, subjectLabel: user.name, action: "join", changes: [{ field: "role", from: null, to: invite.role }],
  });
  return business;
}

/** For someone new: makes their account and adds them to the business in one go. */
export async function joinAsNewUser(code: string, input: { name: string; email: string; password: string }): Promise<NewSession> {
  const passwordHash = await hashPassword(input.password);
  const db = await getDb();
  return db.transaction(async (tx) => {
    const user = await createUser(tx, { name: input.name, email: input.email, passwordHash });
    const business = await useInvite(tx, code, user);
    return startSession(tx, user.id, business.id);
  });
}

/** For someone who already has an account and is signed in. */
export async function joinAsExistingUser(code: string, userId: string, token: string): Promise<void> {
  const db = await getDb();
  await db.transaction(async (tx) => {
    const user = await tx.select().from(users).where(eq(users.id, userId)).get();
    if (!user) throw new UserError("Sign in again, then open the link once more.");
    const business = await useInvite(tx, code, user);
    await tx.update(sessions).set({ businessId: business.id }).where(eq(sessions.tokenHash, hashSecret(token)));
  });
}

/** The registers this person belongs to, for switching between them. */
export async function listBusinesses(userId: string): Promise<{ id: string; name: string; role: Role }[]> {
  const db = await getDb();
  return db
    .select({ id: businesses.id, name: businesses.name, role: memberships.role })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(eq(memberships.userId, userId))
    .orderBy(businesses.name);
}

export async function switchBusiness(userId: string, businessId: string, token: string): Promise<void> {
  const db = await getDb();
  const place = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.businessId, businessId)))
    .get();
  if (!place) throw new UserError("You are not part of that register.");
  await db.update(sessions).set({ businessId }).where(eq(sessions.tokenHash, hashSecret(token)));
}
