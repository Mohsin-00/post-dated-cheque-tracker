import "server-only";
import { COUNTRIES } from "@/lib/countries";
import type { EntryOptions } from "@/lib/entry";
import { listAccounts } from "./accounts";
import type { Member } from "./member";
import { listNames } from "./people";

/** Suggestions for the entry forms. */
export async function entryOptions(member: Member): Promise<EntryOptions> {
  const [people, accounts] = await Promise.all([listNames(member), listAccounts(member)]);
  return {
    people: people.map(({ name, phone, isCustomer, isSupplier }) => ({ name, phone, isCustomer, isSupplier })),
    banks: COUNTRIES[member.business.country].banks,
    accounts: accounts.map(({ id, name, bank }) => ({ id, name, bank })),
    validityMonths: member.business.validityMonths,
  };
}
