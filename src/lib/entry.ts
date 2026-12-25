import type { Direction } from "./cheque";
import type { IsoDate } from "./dates";

/* What the entry forms start with. Shared by the pages and the forms. */

export interface NameOption {
  name: string;
  phone: string | null;
  isCustomer: boolean;
  isSupplier: boolean;
}

export interface EntryOptions {
  people: NameOption[];
  banks: string[];
  accounts: { id: string; name: string; bank: string }[];
  validityMonths: number;
}

export interface ChequeValues {
  direction: Direction;
  personName: string;
  phone: string;
  bank: string;
  accountId: string;
  chequeNo: string;
  amount: string;
  chequeDate: string;
  givenOn: string;
  reference: string;
  note: string;
}

export function namesFor(people: NameOption[], direction: Direction): string[] {
  const first = (person: NameOption) => (direction === "received" ? person.isCustomer : person.isSupplier);
  return [...people.filter(first), ...people.filter((person) => !first(person))].map((person) => person.name);
}

export function emptyCheque(direction: Direction, today: IsoDate): ChequeValues {
  return {
    direction, personName: "", phone: "", bank: "", accountId: "", chequeNo: "", amount: "", chequeDate: "", givenOn: today, reference: "", note: "",
  };
}
