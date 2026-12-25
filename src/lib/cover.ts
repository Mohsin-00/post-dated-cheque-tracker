import { addBankingDays, bankingDayFrom, nextBankingDay, type BankCalendar } from "./calendar";
import { dueDate, lastValidDay, type Direction, type Status, type SupplierClaim } from "./cheque";
import { daysBetween, type IsoDate } from "./dates";

/**
 * "If these two cheques bounce, can I still cover my own?"
 *
 * Start from the money in the bank, add every cheque expected to come in, take away every cheque
 * we have written, and walk forward day by day. A cheque that bounces either never arrives, or,
 * if it was passed on to a supplier, has to be paid to that supplier out of our own account.
 */

export type LineKind =
  /** A customer's cheque that will be paid into our account. */
  | "incoming"
  /** A customer's cheque we passed on. It costs nothing unless it bounces. */
  | "passed_on"
  /** Our own cheque. */
  | "own"
  /** Money already owed to a supplier because a passed-on cheque bounced. */
  | "owed";

export interface CoverLine {
  id: string;
  kind: LineKind;
  /** The day the money moves. */
  day: IsoDate;
  amount: number;
}

export interface CoverDay {
  day: IsoDate;
  start: number;
  out: number;
  in: number;
  /** After paying out, before anything arrives. The number that has to stay above the floor. */
  lowest: number;
  end: number;
}

export interface CoverResult {
  covered: boolean;
  days: CoverDay[];
  /** The tightest point ahead. Null when nothing goes out. */
  tightest: { day: IsoDate; balance: number } | null;
  /** How much is missing at the worst point. Zero when covered. */
  shortBy: number;
  firstShortDay: IsoDate | null;
  /** Our own cheques, and money owed, that could not be paid on their day. */
  unpaid: string[];
}

export interface CoverSituation {
  today: IsoDate;
  balance: number;
  /** How far below zero the bank lets us go. */
  overdraft: number;
  lines: CoverLine[];
}

const NONE: ReadonlySet<string> = new Set();

export function checkCover(situation: CoverSituation, bounced: ReadonlySet<string> = NONE): CoverResult {
  const floor = -situation.overdraft;
  const byDay = new Map<IsoDate, { out: CoverLine[]; in: number }>();
  const on = (day: IsoDate) => {
    let entry = byDay.get(day);
    if (!entry) byDay.set(day, (entry = { out: [], in: 0 }));
    return entry;
  };

  for (const line of situation.lines) {
    const bounces = bounced.has(line.id);
    if (line.kind === "incoming" && !bounces) on(line.day).in += line.amount;
    if (line.kind === "passed_on" && bounces) on(line.day).out.push(line);
    if (line.kind === "own" || line.kind === "owed") on(line.day).out.push(line);
  }

  const days: CoverDay[] = [];
  const unpaid: string[] = [];
  let balance = situation.balance;
  let tightest: CoverResult["tightest"] = null;
  let firstShortDay: IsoDate | null = null;

  for (const day of [...byDay.keys()].sort()) {
    const entry = byDay.get(day)!;
    const start = balance;
    // Money going out is counted before money coming in, because a bank may see it first.
    // Smaller amounts first, so that as many cheques as possible are paid.
    entry.out.sort((a, b) => a.amount - b.amount || (a.id < b.id ? -1 : 1));
    for (const line of entry.out) {
      balance -= line.amount;
      if (balance < floor) {
        unpaid.push(line.id);
        firstShortDay ??= day;
      }
    }
    const lowest = balance;
    if (entry.out.length > 0 && (tightest === null || lowest < tightest.balance)) tightest = { day, balance: lowest };
    balance += entry.in;
    days.push({ day, start, out: start - lowest, in: entry.in, lowest, end: balance });
  }

  const shortBy = tightest ? Math.max(0, floor - tightest.balance) : 0;
  return { covered: shortBy === 0, days, tightest, shortBy, firstShortDay, unpaid };
}

export interface WeakSpots {
  /** Cheques that leave us short if they bounce on their own. */
  alone: string[];
  /** Pairs that are harmless one at a time but leave us short together. */
  pairs: [string, string][];
}

/**
 * Finds the cheques we cannot afford to lose. Only meaningful while everything is covered.
 * The likeliest come first: `risk` says how doubtful a cheque is, from 0 to 1.
 */
export function findWeakSpots(situation: CoverSituation, maxPairs = 5, risk: (id: string) => number = () => 0): WeakSpots {
  const risky = situation.lines
    .filter((line) => line.kind === "incoming" || line.kind === "passed_on")
    .sort((a, b) => b.amount - a.amount);

  const alone = new Set<string>();
  for (const line of risky) {
    if (!checkCover(situation, new Set([line.id])).covered) alone.add(line.id);
  }

  const found: { pair: [string, string]; day: IsoDate }[] = [];
  const rest = risky.filter((line) => !alone.has(line.id)).slice(0, 40);
  for (let i = 0; i < rest.length; i++) {
    for (let j = i + 1; j < rest.length; j++) {
      const pair: [string, string] = [rest[i]!.id, rest[j]!.id];
      const { covered, firstShortDay } = checkCover(situation, new Set(pair));
      if (!covered) found.push({ pair, day: firstShortDay! });
    }
  }
  const pairRisk = ([a, b]: [string, string]) => risk(a) + risk(b);
  found.sort((a, b) => pairRisk(b.pair) - pairRisk(a.pair) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return {
    alone: risky.filter((line) => alone.has(line.id)).map((line) => line.id).sort((a, b) => risk(b) - risk(a)),
    pairs: found.slice(0, maxPairs).map(({ pair }) => pair),
  };
}

/** Nobody will hold a cheque for longer than this because we asked nicely. */
const LONGEST_WAIT = 60;

/** Looks for one of our own cheques that would solve the problem if its supplier waited, choosing the shortest wait. */
export function findDelay(
  situation: CoverSituation,
  calendar: BankCalendar,
  bounced: ReadonlySet<string> = NONE,
): { id: string; from: IsoDate; until: IsoDate } | null {
  const now = checkCover(situation, bounced);
  if (now.covered || !now.tightest) return null;
  // Money that lands on one day is safe to spend from the next one.
  const usable = now.days.filter((day) => day.in > 0).map((day) => nextBankingDay(day.day, calendar));
  const candidates = situation.lines
    .filter((line) => line.kind === "own" && line.day <= now.tightest!.day)
    .sort((a, b) => a.amount - b.amount);

  let best: { id: string; from: IsoDate; until: IsoDate } | null = null;
  let shortest = LONGEST_WAIT + 1;
  for (const line of candidates) {
    for (const until of usable) {
      const wait = daysBetween(line.day, until);
      if (wait <= 0) continue;
      if (wait >= shortest) break;
      const lines = situation.lines.map((other) => (other.id === line.id ? { ...other, day: until } : other));
      if (checkCover({ ...situation, lines }, bounced).covered) {
        best = { id: line.id, from: line.day, until };
        shortest = wait;
        break;
      }
    }
  }
  return best;
}

export interface CoverCheque {
  id: string;
  direction: Direction;
  status: Status;
  amount: number;
  chequeDate: IsoDate;
  holdUntil: IsoDate | null;
  depositedOn: IsoDate | null;
  supplierClaim: SupplierClaim;
}

export interface CoverRules {
  today: IsoDate;
  calendar: BankCalendar;
  /** Banking days between depositing a cheque and being able to use the money. */
  clearingDays: number;
  validityMonths: number;
}

/** Turns cheques into dated money movements. Settled and cleared cheques produce none. */
export function toCoverLines(
  cheques: readonly CoverCheque[],
  { today, calendar, clearingDays, validityMonths }: CoverRules,
): CoverLine[] {
  const lines: CoverLine[] = [];
  const later = (a: IsoDate, b: IsoDate) => (a > b ? a : b);
  for (const cheque of cheques) {
    const { id, amount } = cheque;
    if (cheque.direction === "issued") {
      // The supplier can walk in on the day itself, or already has if the day is behind us.
      if (cheque.status === "issued") {
        lines.push({ id, kind: "own", amount, day: bankingDayFrom(later(dueDate(cheque), today), calendar) });
      }
      continue;
    }
    // A cheque kept past its last valid day is paper, not money.
    if (cheque.status === "in_hand" && today <= lastValidDay(cheque.chequeDate, validityMonths)) {
      // One that should have gone in already is counted from the next time the bank opens.
      const due = dueDate(cheque);
      const goesIn = due > today ? bankingDayFrom(due, calendar) : nextBankingDay(today, calendar);
      lines.push({ id, kind: "incoming", amount, day: addBankingDays(goesIn, clearingDays, calendar) });
    }
    if (cheque.status === "deposited") {
      const ready = addBankingDays(cheque.depositedOn ?? today, clearingDays, calendar);
      lines.push({ id, kind: "incoming", amount, day: later(ready, bankingDayFrom(today, calendar)) });
    }
    if (cheque.status === "passed_on") {
      const known = addBankingDays(later(dueDate(cheque), today), clearingDays, calendar);
      lines.push({ id, kind: "passed_on", amount, day: known });
    }
    if (cheque.supplierClaim === "open") {
      lines.push({ id: `owed:${id}`, kind: "owed", amount, day: bankingDayFrom(today, calendar) });
    }
  }
  return lines;
}
