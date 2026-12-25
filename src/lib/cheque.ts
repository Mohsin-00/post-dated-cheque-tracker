import { addDays, addMonths, type IsoDate } from "./dates";

export type Direction = "received" | "issued";

export const STATUSES = [
  "in_hand", "deposited", "passed_on", "issued", "cleared", "bounced", "settled", "returned", "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  in_hand: "In hand",
  deposited: "At the bank",
  passed_on: "Passed on",
  issued: "Not cashed yet",
  cleared: "Cleared",
  bounced: "Bounced",
  settled: "Bounced, then paid",
  returned: "Given back",
  cancelled: "Cancelled",
};

export const STATUSES_FOR: Record<Direction, Status[]> = {
  received: ["in_hand", "deposited", "passed_on", "cleared", "bounced", "settled", "returned"],
  issued: ["issued", "cleared", "bounced", "settled", "cancelled"],
};

/** Statuses where the money has not moved yet. */
export const OPEN_STATUSES: Status[] = ["in_hand", "deposited", "passed_on", "issued"];

export const BOUNCE_REASONS = [
  "Not enough funds",
  "Account closed or blocked",
  "Signature does not match",
  "Payment stopped",
  "Out of date",
  "Words and figures differ",
  "Other",
] as const;

export const SETTLED_HOW = ["cash", "transfer", "new_cheque"] as const;
export type SettledHow = (typeof SETTLED_HOW)[number];

export const SETTLED_HOW_LABEL: Record<SettledHow, string> = {
  cash: "Cash",
  transfer: "Bank transfer",
  new_cheque: "New cheque",
};

/**
 * A cheque passed on to a supplier leaves a second debt when it bounces: the customer owes us,
 * and we owe the supplier. The supplier's side is tracked on its own.
 */
export type SupplierClaim = "none" | "open" | "paid";

/** The part of a cheque that changes as it moves along. */
export interface ChequeState {
  direction: Direction;
  status: Status;
  chequeDate: IsoDate;
  holdUntil: IsoDate | null;
  holdCount: number;
  accountId: string | null;
  depositedOn: IsoDate | null;
  clearedOn: IsoDate | null;
  bouncedOn: IsoDate | null;
  bounceCount: number;
  bounceReason: string | null;
  passedToId: string | null;
  passedOn: IsoDate | null;
  supplierClaim: SupplierClaim;
  supplierPaidOn: IsoDate | null;
  supplierPaidHow: SettledHow | null;
  settledOn: IsoDate | null;
  settledHow: SettledHow | null;
  closedOn: IsoDate | null;
}

export type ChequeStep =
  | { type: "deposit"; on: IsoDate; accountId: string }
  | { type: "pass_on"; on: IsoDate; toId: string }
  | { type: "take_back" }
  | { type: "hold"; until: IsoDate }
  | { type: "clear"; on: IsoDate }
  | { type: "bounce"; on: IsoDate; reason: string }
  /** Received: we deposit it again, or the supplier we passed it to does. Issued: the supplier tries again. */
  | { type: "present_again"; on: IsoDate; by: "us" | "supplier"; accountId?: string | null }
  | { type: "settle"; on: IsoDate; how: SettledHow }
  | { type: "pay_supplier"; on: IsoDate; how: SettledHow }
  | { type: "give_back"; on: IsoDate }
  | { type: "cancel"; on: IsoDate };

export type StepType = ChequeStep["type"];

/** The day the cheque should go to the bank: its own date, or later if we agreed to wait. */
export function dueDate(cheque: Pick<ChequeState, "chequeDate" | "holdUntil">): IsoDate {
  return cheque.holdUntil && cheque.holdUntil > cheque.chequeDate ? cheque.holdUntil : cheque.chequeDate;
}

/** The last day a bank will accept the cheque. */
export function lastValidDay(chequeDate: IsoDate, validityMonths: number): IsoDate {
  return addDays(addMonths(chequeDate, validityMonths), -1);
}

/** What can happen next. The screens show these as buttons, and the server accepts nothing else. */
export function possibleSteps(cheque: ChequeState): StepType[] {
  const steps: StepType[] = [];
  if (cheque.direction === "received") {
    if (cheque.status === "in_hand") steps.push("deposit", "pass_on", "hold", "give_back");
    if (cheque.status === "deposited") steps.push("clear", "bounce");
    if (cheque.status === "passed_on") steps.push("clear", "bounce", "take_back");
    if (cheque.status === "bounced") steps.push("settle", "present_again");
    if (cheque.supplierClaim === "open") steps.push("pay_supplier");
  } else {
    if (cheque.status === "issued") steps.push("clear", "bounce", "hold", "cancel");
    if (cheque.status === "bounced") steps.push("settle", "present_again");
  }
  return steps;
}

export type StepResult =
  | { ok: true; patch: Partial<ChequeState> }
  | { ok: false; error: string };

const refuse = (error: string): StepResult => ({ ok: false, error });

/** Works out what a step changes. Pure, so every rule here can be tested without a database. */
export function applyStep(cheque: ChequeState, step: ChequeStep, today: IsoDate): StepResult {
  if (!possibleSteps(cheque).includes(step.type)) {
    return refuse(`This cheque is marked "${STATUS_LABEL[cheque.status]}", so that is no longer possible.`);
  }
  const isPlan = cheque.direction === "issued" && step.type === "present_again";
  if ("on" in step && step.on > today && !isPlan) return refuse("That day has not come yet.");

  switch (step.type) {
    case "deposit":
      if (step.on < cheque.chequeDate) return refuse("A bank will not take a cheque before the date written on it.");
      return { ok: true, patch: { status: "deposited", depositedOn: step.on, accountId: step.accountId } };

    case "pass_on":
      return {
        ok: true,
        patch: {
          status: "passed_on", passedToId: step.toId, passedOn: step.on,
          supplierClaim: "none", supplierPaidOn: null, supplierPaidHow: null,
        },
      };

    case "take_back":
      return { ok: true, patch: { status: "in_hand", passedToId: null, passedOn: null } };

    case "hold":
      if (step.until <= dueDate(cheque)) return refuse("Pick a day later than the one it is due now.");
      return { ok: true, patch: { holdUntil: step.until, holdCount: cheque.holdCount + 1 } };

    case "clear": {
      if (step.on < cheque.chequeDate) return refuse("It cannot clear before the date written on it.");
      if (cheque.depositedOn && cheque.status === "deposited" && step.on < cheque.depositedOn) {
        return refuse("It cannot clear before the day it was deposited.");
      }
      return { ok: true, patch: { status: "cleared", clearedOn: step.on } };
    }

    case "bounce": {
      if (step.on < cheque.chequeDate) return refuse("It cannot bounce before the date written on it.");
      if (cheque.depositedOn && cheque.status === "deposited" && step.on < cheque.depositedOn) {
        return refuse("It cannot bounce before the day it was deposited.");
      }
      const patch: Partial<ChequeState> = {
        status: "bounced", bouncedOn: step.on, bounceReason: step.reason, bounceCount: cheque.bounceCount + 1,
      };
      if (cheque.status === "passed_on") patch.supplierClaim = "open";
      return { ok: true, patch };
    }

    case "present_again":
      if (cheque.direction === "issued") {
        return { ok: true, patch: { status: "issued", holdUntil: step.on > cheque.chequeDate ? step.on : cheque.holdUntil } };
      }
      if (step.by === "supplier") {
        if (!cheque.passedToId) return refuse("This cheque was never passed on.");
        return { ok: true, patch: { status: "passed_on", depositedOn: null, supplierClaim: "none", supplierPaidOn: null, supplierPaidHow: null } };
      }
      return {
        ok: true,
        patch: { status: "deposited", depositedOn: step.on, accountId: step.accountId ?? cheque.accountId },
      };

    case "settle":
      if (cheque.bouncedOn && step.on < cheque.bouncedOn) return refuse("That is before the day it bounced.");
      return { ok: true, patch: { status: "settled", settledOn: step.on, settledHow: step.how } };

    case "pay_supplier":
      if (cheque.bouncedOn && step.on < cheque.bouncedOn) return refuse("That is before the day it bounced.");
      return { ok: true, patch: { supplierClaim: "paid", supplierPaidOn: step.on, supplierPaidHow: step.how } };

    case "give_back":
      return { ok: true, patch: { status: "returned", closedOn: step.on } };

    case "cancel":
      return { ok: true, patch: { status: "cancelled", closedOn: step.on } };
  }
}

/** What a step button needs in order to ask the right question. */
export interface StepCheque {
  id: string;
  version: number;
  direction: Direction;
  chequeNo: string;
  personName: string;
  passedToName: string | null;
  accountId: string | null;
  /** The day it is due, including any extra time that was agreed. */
  due: IsoDate;
}
