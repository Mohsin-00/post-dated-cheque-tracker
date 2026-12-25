"use server";

import { z } from "zod";
import { memberAction } from "@/server/action";
import { deleteAccount, saveAccount, setBalance } from "@/server/accounts";
import { balance, currency, day, id, optionalId, optionalText, role, text, tick } from "@/server/fields";
import type { Member } from "@/server/member";
import { deletePerson, savePerson } from "@/server/people";
import { removePhoto } from "@/server/photos";
import { siteAddress } from "@/server/session";
import { addHoliday, removeHoliday, saveSettings } from "@/server/settings";
import { cancelInvite, changeRole, createInvite, removeFromTeam } from "@/server/team";

/* People */

export const savePersonAction = memberAction(
  z.object({ id: optionalId, name: text("Enter a name"), phone: optionalText(30), note: optionalText(500), isCustomer: tick, isSupplier: tick }),
  async (member, { id: personId, ...input }) => {
    const person = await savePerson(member, personId, input);
    return { message: personId ? "Changes saved" : `${person.name} added`, goTo: personId ? undefined : `/people/${person.id}` };
  },
);

export const deletePersonAction = memberAction(z.object({ id }), async (member, input) => {
  await deletePerson(member, input.id);
  return { message: "Deleted", goTo: "/people" };
});

/* Bank accounts */

const accountFields = (member: Member) =>
  z.object({
    id: optionalId,
    name: text("Give the account a name", 40),
    bank: z.string().trim().max(60).default(""),
    lastDigits: z
      .string()
      .trim()
      .regex(/^\d{0,4}$/, "Only the last 4 digits, never the whole number")
      .nullish()
      .transform((value) => value || null),
    overdraft: balance(member.money.currency).refine((value) => value >= 0, "Enter zero or more"),
    isMain: tick,
  });

export const saveAccountAction = memberAction(accountFields, async (member, { id: accountId, ...input }) => {
  await saveAccount(member, accountId, input);
  return { message: accountId ? "Changes saved" : "Account added" };
});

export const deleteAccountAction = memberAction(z.object({ id }), async (member, input) => {
  await deleteAccount(member, input.id);
  return { message: "Account deleted" };
});

export const setBalanceAction = memberAction(
  (member) => z.object({ id, balance: balance(member.money.currency), balanceOn: day() }),
  async (member, input) => {
    await setBalance(member, input.id, input.balance, input.balanceOn);
    return { message: "Balance updated" };
  },
);

/* Settings */

export const saveSettingsAction = memberAction(
  z.object({
    name: text("Enter the name of your business"),
    currency,
    grouping: z.enum(["lakh", "thousand"]),
    clearingDays: z.coerce.number().int().min(0).max(15, "Use 15 days at most"),
    validityMonths: z.coerce.number().int().min(1, "At least 1 month").max(24, "24 months at most"),
    closedWeekdays: z
      .array(z.coerce.number().int().min(0).max(6))
      .max(6, "Banks have to open on at least one day")
      .default([])
      .transform((days) => days.sort()),
  }),
  async (member, input) => {
    await saveSettings(member, input);
    return { message: "Settings saved" };
  },
);

export const addHolidayAction = memberAction(z.object({ day: day(), name: text("Enter a name", 60), yearly: tick }), async (member, input) => {
  await addHoliday(member, input);
  return { message: "Bank holiday added" };
});

export const removeHolidayAction = memberAction(z.object({ day: z.string().max(10) }), async (member, input) => {
  await removeHoliday(member, input.day);
  return { message: "Bank holiday removed" };
});

/* Team */

export const inviteAction = memberAction(z.object({ forName: text("Enter a name", 60), role }), async (member, input) => {
  const code = await createInvite(member, input);
  return { value: `${await siteAddress()}/join/${code}` };
});

export const cancelInviteAction = memberAction(z.object({ id }), async (member, input) => {
  await cancelInvite(member, input.id);
  return { message: "Invite cancelled" };
});

export const changeRoleAction = memberAction(z.object({ userId: id, role }), async (member, input) => {
  await changeRole(member, input.userId, input.role);
  return { message: "Role changed" };
});

export const removeFromTeamAction = memberAction(z.object({ userId: id }), async (member, input) => {
  await removeFromTeam(member, input.userId);
  return { message: "Removed from the team" };
});

/* Photos. Adding one goes through /api/photos, because a picture is too large for a form post like these. */

export const removePhotoAction = memberAction(z.object({ id }), async (member, input) => {
  await removePhoto(member, input.id);
  return { message: "Photo deleted" };
});
