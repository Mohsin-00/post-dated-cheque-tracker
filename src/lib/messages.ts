import { bankingDayFrom, nextBankingDay, type BankCalendar } from "./calendar";
import { dueDate, type Direction, type Status, type SupplierClaim } from "./cheque";
import { formatDate, formatLongDate, type IsoDate } from "./dates";
import { formatMoney, type MoneyStyle } from "./money";

/* The WhatsApp messages. Each one can be changed by the person before it is sent. */

export interface MessageContext {
  businessName: string;
  money: MoneyStyle;
  today: IsoDate;
  calendar: BankCalendar;
}

export interface MessageCheque {
  direction: Direction;
  status: Status;
  chequeNo: string;
  bank: string;
  amount: number;
  chequeDate: IsoDate;
  holdUntil: IsoDate | null;
  bouncedOn: IsoDate | null;
  bounceReason: string | null;
  supplierClaim: SupplierClaim;
}

export function whatsAppLink(number: string | null, text: string): string {
  return `https://wa.me/${number ?? ""}?text=${encodeURIComponent(text)}`;
}

const letter = (to: string, body: string, from: string) => `Dear ${to},\n\n${body}\n\nThank you,\n${from}`;

function title(cheque: MessageCheque, money: MoneyStyle): string {
  return `cheque no. ${cheque.chequeNo}${cheque.bank && ` of ${cheque.bank}`} for ${formatMoney(cheque.amount, money).replace("\u00a0", " ")}, dated ${formatDate(cheque.chequeDate)}`;
}

function reasonWords(reason: string | null): string {
  return reason && reason !== "Other" ? ` The bank gave this reason: ${reason.toLowerCase()}.` : "";
}

/** To the customer who wrote a cheque to us. */
export function customerMessage(cheque: MessageCheque, name: string, context: MessageContext): string {
  const { businessName, money, today, calendar } = context;
  if (cheque.status === "bounced") {
    const when = cheque.bouncedOn ? ` on ${formatDate(cheque.bouncedOn)}` : "";
    return letter(name, `Your ${title(cheque, money)}, came back unpaid${when}.${reasonWords(cheque.bounceReason)} Please tell us when you can pay it, or send a new cheque.`, businessName);
  }
  if (cheque.status === "in_hand") {
    const due = dueDate(cheque);
    const day = due > today ? bankingDayFrom(due, calendar) : nextBankingDay(today, calendar);
    return letter(name, `We will deposit your ${title(cheque, money)}, on ${formatLongDate(day)}. Please keep the amount ready in your account.`, businessName);
  }
  if (cheque.status === "cleared") return letter(name, `Your ${title(cheque, money)}, has cleared.`, businessName);
  if (cheque.status === "settled") return letter(name, `We have received your payment for ${title(cheque, money)}. This is now settled.`, businessName);
  return letter(name, `This is about your ${title(cheque, money)}.`, businessName);
}

/** To a supplier: about a cheque we passed on, or one of our own. */
export function supplierMessage(cheque: MessageCheque, name: string, context: MessageContext): string {
  const { businessName, money } = context;
  if (cheque.direction === "received") {
    if (cheque.supplierClaim === "open") {
      return letter(name, `We know that ${title(cheque, money)}, came back unpaid. We will settle the amount with you ourselves.`, businessName);
    }
    if (cheque.supplierClaim === "paid") return letter(name, `We have paid you for ${title(cheque, money)}, which came back unpaid.`, businessName);
    return letter(name, `We have given you ${title(cheque, money)}. Please tell us when it clears.`, businessName);
  }
  if (cheque.status === "bounced") {
    return letter(name, `Our ${title(cheque, money)}, was not paid. We are sorry about this and will settle it with you.`, businessName);
  }
  const wait = cheque.holdUntil && cheque.holdUntil > cheque.chequeDate ? ` As agreed, please deposit it on or after ${formatDate(cheque.holdUntil)}.` : "";
  return letter(name, `We have given you our ${title(cheque, money)}.${wait}`, businessName);
}

/** Asking a supplier for a few more days before one of our own cheques goes in. */
export function waitMessage(cheque: MessageCheque, name: string, until: IsoDate, { businessName, money }: Pick<MessageContext, "businessName" | "money">): string {
  return letter(name, `Could you please hold our ${title(cheque, money)}, and deposit it on or after ${formatLongDate(until)}? The full amount will be in the account by then.`, businessName);
}

/** Everything still open with one customer. */
export function statementMessage(
  cheques: Pick<MessageCheque, "chequeNo" | "bank" | "amount" | "chequeDate" | "status">[], name: string, context: MessageContext,
): string {
  const { businessName, money, today } = context;
  const line = (cheque: (typeof cheques)[number]) =>
    `${cheque.chequeNo}${cheque.bank && `, ${cheque.bank}`}, ${formatDate(cheque.chequeDate)}: ${formatMoney(cheque.amount, money).replace("\u00a0", " ")}`;
  const total = (list: typeof cheques) => formatMoney(list.reduce((sum, cheque) => sum + cheque.amount, 0), money).replace("\u00a0", " ");
  const bounced = cheques.filter((cheque) => cheque.status === "bounced");
  const waiting = cheques.filter((cheque) => ["in_hand", "deposited", "passed_on"].includes(cheque.status));
  const parts: string[] = [];
  if (bounced.length > 0) parts.push(`Came back unpaid:\n${bounced.map(line).join("\n")}\nTotal ${total(bounced)}`);
  if (waiting.length > 0) parts.push(`Still to clear:\n${waiting.map(line).join("\n")}\nTotal ${total(waiting)}`);
  if (parts.length === 0) parts.push("There are no open cheques between us.");
  return letter(name, `Your cheques with us on ${formatDate(today)}.\n\n${parts.join("\n\n")}`, businessName);
}

export function depositMessage(
  cheques: Pick<MessageCheque, "chequeNo" | "bank" | "amount">[], names: string[], day: IsoDate, account: string, context: MessageContext,
): string {
  const { businessName, money } = context;
  const amount = (minor: number) => formatMoney(minor, money).replace("\u00a0", " ");
  const lines = cheques.map((cheque, index) => `${index + 1}. ${cheque.chequeNo}${cheque.bank && `, ${cheque.bank}`}, ${names[index]}: ${amount(cheque.amount)}`);
  const total = cheques.reduce((sum, cheque) => sum + cheque.amount, 0);
  const count = cheques.length === 1 ? "1 cheque" : `${cheques.length} cheques`;
  return `${businessName}\nBank deposit for ${formatLongDate(day)}\nInto: ${account}\n\n${lines.join("\n")}\n\nTotal: ${count}, ${amount(total)}`;
}

export function inviteMessage(link: string, by: string, businessName: string, role: string): string {
  return `${by} has invited you to the cheque register of ${businessName}, as ${role.toLowerCase()}.\n\nOpen this link to join:\n${link}\n\nIt works once and runs out after 7 days.`;
}
