import "server-only";
import { and, eq } from "drizzle-orm";
import { holidayDates, type BankCalendar } from "@/lib/calendar";
import { todayIn, type IsoDate } from "@/lib/dates";
import type { MoneyStyle } from "@/lib/money";
import { can, type Permission, type Role } from "@/lib/permissions";
import type { Executor } from "./db";
import { businesses, holidays, memberships, users, type Business } from "./db/schema";
import { UserError } from "./errors";

/** A signed-in person at work in one business. Every read and write in the app starts from one of these. */
export interface Member {
  user: { id: string; name: string; email: string };
  business: Business;
  role: Role;
  today: IsoDate;
  calendar: BankCalendar;
  money: MoneyStyle;
}

/** Null when the person is no longer part of the business, so removing someone takes effect at once. */
export async function loadMember(db: Executor, userId: string, businessId: string): Promise<Member | null> {
  const row = await db
    .select({ user: { id: users.id, name: users.name, email: users.email }, business: businesses, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.userId, userId), eq(memberships.businessId, businessId)))
    .get();
  if (!row) return null;

  const closed = await db.select({ day: holidays.day }).from(holidays).where(eq(holidays.businessId, businessId));
  const today = todayIn(row.business.timeZone);
  return {
    ...row,
    today,
    calendar: { closedWeekdays: row.business.closedWeekdays, holidays: holidayDates(closed.map((holiday) => holiday.day), today) },
    money: { currency: row.business.currency, grouping: row.business.grouping },
  };
}

export function requirePermission(member: Member, permission: Permission): void {
  if (!can(member.role, permission)) {
    throw new UserError("Your role does not allow this. Ask the owner of the register.");
  }
}
