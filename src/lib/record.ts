import type { Status } from "./cheque";
import type { IsoDate } from "./dates";

/**
 * How a customer's cheques have turned out.
 *  - on time: cleared the first time, on the date written on it
 *  - late: cleared, but only after the customer asked us to wait
 *  - bounced: came back at least once, even if it was paid in the end
 */
export type Outcome = "on_time" | "late" | "bounced" | "open";

export interface RecordCheque {
  status: Status;
  bounceCount: number;
  holdCount: number;
  chequeDate: IsoDate;
  amount: number;
}

export interface CustomerRecord {
  onTime: number;
  late: number;
  bounced: number;
  open: number;
  /** Cheques with a known result. */
  finished: number;
  /** 0 to 100, or null until there is something to judge. */
  onTimeRate: number | null;
  bouncedAmount: number;
  /** Oldest first. The last few results, for the strip shown beside a name. */
  recent: Exclude<Outcome, "open">[];
}

export function outcomeOf(cheque: Pick<RecordCheque, "status" | "bounceCount" | "holdCount">): Outcome | null {
  if (cheque.bounceCount > 0) return "bounced";
  if (cheque.status === "cleared") return cheque.holdCount > 0 ? "late" : "on_time";
  if (cheque.status === "returned" || cheque.status === "cancelled") return null;
  return "open";
}

export function summariseRecord(cheques: readonly RecordCheque[], recentCount = 12): CustomerRecord {
  const record: CustomerRecord = {
    onTime: 0, late: 0, bounced: 0, open: 0, finished: 0, onTimeRate: null, bouncedAmount: 0, recent: [],
  };
  const inOrder = [...cheques].sort((a, b) => (a.chequeDate < b.chequeDate ? -1 : a.chequeDate > b.chequeDate ? 1 : 0));
  for (const cheque of inOrder) {
    const outcome = outcomeOf(cheque);
    if (outcome === null) continue;
    if (outcome === "open") {
      record.open++;
      continue;
    }
    record.finished++;
    if (outcome === "on_time") record.onTime++;
    if (outcome === "late") record.late++;
    if (outcome === "bounced") {
      record.bounced++;
      record.bouncedAmount += cheque.amount;
    }
    record.recent.push(outcome);
  }
  record.recent = record.recent.slice(-recentCount);
  if (record.finished > 0) record.onTimeRate = Math.round((record.onTime / record.finished) * 100);
  return record;
}
