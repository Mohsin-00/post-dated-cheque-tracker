import { bankingDayFrom, type BankCalendar } from "./calendar";
import { toCoverLines, type CoverCheque, type CoverLine } from "./cover";
import { addDays, type IsoDate } from "./dates";

/*
 * The small sum at the top of the front page: four customers' cheques, two of our own.
 * Any one of the four can bounce. Some pairs cannot. Days are counted from today, so it never goes stale.
 */

const BALANCE = 520_000_00;

const HELD = [
  { id: "madina", name: "Madina Garments", inDays: 1, amount: 295_000_00 },
  { id: "javed", name: "Javed & Sons", inDays: 8, amount: 240_000_00 },
  { id: "noor", name: "Noor Cloth House", inDays: 13, amount: 140_000_00 },
  { id: "curtain", name: "City Curtain Centre", inDays: 16, amount: 385_000_00 },
];

const WRITTEN = [
  { id: "dyeing", name: "Ravi Dyeing Works", inDays: 9, amount: 330_000_00 },
  { id: "thread", name: "Indus Thread Mills", inDays: 26, amount: 850_000_00 },
];

/** The two that are ticked when the page opens. */
export const EXAMPLE_TICKED = ["madina", "javed"];

export interface ExampleCheque {
  id: string;
  name: string;
  date: IsoDate;
  amount: number;
}

export interface FrontExample {
  balance: number;
  held: ExampleCheque[];
  written: ExampleCheque[];
  lines: CoverLine[];
}

export function frontExample(today: IsoDate, calendar: BankCalendar): FrontExample {
  const dated = ({ inDays, ...cheque }: (typeof HELD)[number]): ExampleCheque => ({ ...cheque, date: bankingDayFrom(addDays(today, inDays), calendar) });
  const held = HELD.map(dated);
  const written = WRITTEN.map(dated);
  const cheque = ({ id, amount, date }: ExampleCheque, own: boolean): CoverCheque => ({
    id, amount, chequeDate: date, direction: own ? "issued" : "received", status: own ? "issued" : "in_hand",
    holdUntil: null, depositedOn: null, supplierClaim: "none",
  });
  const lines = toCoverLines(
    [...held.map((item) => cheque(item, false)), ...written.map((item) => cheque(item, true))],
    { today, calendar, clearingDays: 2, validityMonths: 6 },
  );
  return { balance: BALANCE, held, written, lines };
}
