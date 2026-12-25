import "server-only";
import { and, eq } from "drizzle-orm";
import { holidayDates, type HolidayDay } from "@/lib/calendar";
import type { IsoDate } from "@/lib/dates";
import type { CurrencyCode, Grouping } from "@/lib/money";
import { getDb } from "./db";
import { businesses, cheques, holidays } from "./db/schema";
import { UserError } from "./errors";
import { diff, record } from "./history";
import { requirePermission, type Member } from "./member";

export interface SettingsInput {
  name: string;
  currency: CurrencyCode;
  grouping: Grouping;
  closedWeekdays: number[];
  clearingDays: number;
  validityMonths: number;
}

export async function saveSettings(member: Member, input: SettingsInput): Promise<void> {
  requirePermission(member, "settings.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const before = member.business;
    if (input.currency !== before.currency) {
      const used = await tx.select({ id: cheques.id }).from(cheques).where(eq(cheques.businessId, before.id)).limit(1).get();
      if (used) throw new UserError("The currency cannot change once there are cheques in the register.", { currency: "Already in use" });
    }
    const flat = { ...before, closedWeekdays: before.closedWeekdays.join() };
    const changes = diff(flat, { ...input, closedWeekdays: input.closedWeekdays.join() });
    if (changes.length === 0) return;
    await tx.update(businesses).set(input).where(eq(businesses.id, before.id));
    await record(tx, member, { subject: "business", subjectId: before.id, subjectLabel: input.name, action: "edit", changes });
  });
}

/** The next one first. Single days that have passed come last. */
export async function listHolidays(member: Member): Promise<{ day: HolidayDay; name: string; next: IsoDate | null }[]> {
  const db = await getDb();
  const rows = await db.select({ day: holidays.day, name: holidays.name }).from(holidays).where(eq(holidays.businessId, member.business.id));
  return rows
    .map((row) => ({ ...row, next: [...holidayDates([row.day], member.today)].find((date) => date >= member.today) ?? null }))
    .sort((a, b) => (a.next ?? `9${a.day}`).localeCompare(b.next ?? `9${b.day}`));
}

export async function addHoliday(member: Member, input: { day: IsoDate; name: string; yearly: boolean }): Promise<void> {
  requirePermission(member, "settings.manage");
  if (!input.yearly && member.calendar.holidays.has(input.day)) {
    throw new UserError("That day is already on the list.", { day: "Already on the list" });
  }
  const day = input.yearly ? input.day.slice(5) : input.day;
  const db = await getDb();
  await db.transaction(async (tx) => {
    const added = await tx
      .insert(holidays)
      .values({ businessId: member.business.id, day, name: input.name })
      .onConflictDoNothing()
      .returning()
      .get();
    if (!added) throw new UserError("That day is already on the list.", { day: "Already on the list" });
    await record(tx, member, {
      subject: "business", subjectId: member.business.id, subjectLabel: input.name, action: "holiday_add", changes: [{ field: "day", from: null, to: day }],
    });
  });
}

export async function removeHoliday(member: Member, day: HolidayDay): Promise<void> {
  requirePermission(member, "settings.manage");
  const db = await getDb();
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(holidays)
      .where(and(eq(holidays.businessId, member.business.id), eq(holidays.day, day)))
      .returning()
      .get();
    if (!removed) return;
    await record(tx, member, {
      subject: "business", subjectId: member.business.id, subjectLabel: removed.name, action: "holiday_remove", changes: [{ field: "day", from: day, to: null }],
    });
  });
}
