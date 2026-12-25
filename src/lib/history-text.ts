import { formatHoliday } from "./calendar";
import { SETTLED_HOW_LABEL, STATUS_LABEL, type SettledHow, type Status } from "./cheque";
import { COUNTRIES } from "./countries";
import { formatDate, isIsoDate, WEEKDAYS } from "./dates";
import { formatMoney, type MoneyStyle } from "./money";
import { ROLE_LABEL, type Role } from "./permissions";

/* Turns stored history into sentences. */

interface Change {
  field: string;
  from: string | number | boolean | null;
  to: string | number | boolean | null;
  fromLabel?: string | null;
  toLabel?: string | null;
}

export interface HistoryText {
  subject: string;
  action: string;
  changes: Change[];
}

const FIELD: Record<string, string> = {
  personId: "Name", chequeNo: "Cheque number", bank: "Bank", amount: "Amount", chequeDate: "Cheque date", givenOn: "Changed hands",
  accountId: "Account", reference: "Reference", note: "Note", status: "Status", name: "Name", phone: "Phone", isCustomer: "Customer",
  isSupplier: "Supplier", balance: "Balance", balanceOn: "Balance on", overdraft: "Overdraft limit", isMain: "Main account",
  lastDigits: "Last 4 digits", currency: "Currency", grouping: "Number style", closedWeekdays: "Bank closed on",
  clearingDays: "Clearing days", validityMonths: "Valid for", role: "Role", day: "Day",
};

const MONEY_FIELDS = new Set(["amount", "balance", "overdraft"]);

function show(field: string, value: Change["from"], label: string | null | undefined, money: MoneyStyle): string {
  if (label) return label;
  if (value === null || value === "") return "empty";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (MONEY_FIELDS.has(field)) return formatMoney(Number(value), money);
  if (field === "status") return STATUS_LABEL[value as Status] ?? String(value);
  if (field === "role") return ROLE_LABEL[value as Role] ?? String(value);
  if (field === "grouping") return value === "lakh" ? "12,50,000" : "1,250,000";
  if (field === "closedWeekdays") return String(value).split(",").map((day) => WEEKDAYS[Number(day)]).join(", ");
  if (field === "validityMonths") return `${value} months`;
  if (field === "country") return COUNTRIES[value as keyof typeof COUNTRIES]?.name ?? String(value);
  if (field === "day") return formatHoliday(String(value));
  if (isIsoDate(value)) return formatDate(value);
  return String(value);
}

/** The value a field got, as words. */
function given(row: HistoryText, field: string, money: MoneyStyle): string | null {
  const change = row.changes.find((item) => item.field === field);
  return change && change.to !== null ? show(field, change.to, change.toLabel, money) : null;
}

const paidHow = (row: HistoryText, field: string) => {
  const how = row.changes.find((change) => change.field === field)?.to as SettledHow | undefined;
  return how ? SETTLED_HOW_LABEL[how].toLowerCase() : "another way";
};

const onDay = (words: string, day: string | null) => (day ? `${words} on ${day}` : words);

export function historyTitle(row: HistoryText, money: MoneyStyle, count = 1): string {
  const to = (field: string) => given(row, field, money);
  const many = count > 1;
  if (row.subject === "cheque") {
    switch (row.action) {
      case "create": return many ? `Added ${count} cheques` : "Added a cheque";
      case "import": return many ? `Imported ${count} cheques` : "Imported a cheque";
      case "edit": return "Changed the details";
      case "delete": return "Deleted a cheque";
      case "deposit": return `${many ? `Deposited ${count} cheques` : "Deposited"}${to("accountId") ? ` in ${to("accountId")}` : ""}${to("depositedOn") ? ` on ${to("depositedOn")}` : ""}`;
      case "pass_on": return `Passed on to ${to("passedToId") ?? "a supplier"}`;
      case "take_back": return "Taken back from the supplier";
      case "hold": return `Agreed to wait until ${to("holdUntil") ?? "later"}`;
      case "clear": return onDay("Cleared", to("clearedOn"));
      case "bounce": return `${onDay("Bounced", to("bouncedOn"))}${to("bounceReason") ? `: ${to("bounceReason")!.toLowerCase()}` : ""}`;
      case "present_again": return onDay("Presented to the bank again", to("depositedOn"));
      case "settle": return `${onDay("Paid", to("settledOn"))} by ${paidHow(row, "settledHow")}`;
      case "pay_supplier": return `${onDay("Supplier paid", to("supplierPaidOn"))} by ${paidHow(row, "supplierPaidHow")}`;
      case "give_back": return "Given back to the customer";
      case "cancel": return "Cancelled";
      case "undo": return "Took back the last step";
      case "photo_add": return `Added a photo of the ${to("side") ?? "cheque"}`;
      case "photo_remove": return "Deleted a photo";
    }
  }
  if (row.subject === "person") {
    if (row.action === "create") return many ? `Added ${count} names` : "Added to customers and suppliers";
    if (row.action === "delete") return "Deleted from customers and suppliers";
    return "Changed the details";
  }
  if (row.subject === "account") {
    if (row.action === "create") return "Added a bank account";
    if (row.action === "delete") return "Deleted a bank account";
    if (row.action === "balance") return "Updated the balance";
    return "Changed a bank account";
  }
  if (row.subject === "team") {
    switch (row.action) {
      case "invite": return `Invited as ${(to("role") ?? "").toLowerCase()}`;
      case "invite_cancel": return "Cancelled an invite";
      case "join": return `Joined as ${(to("role") ?? "").toLowerCase()}`;
      case "role": return "Changed a role";
      case "remove": return "Removed from the team";
    }
  }
  if (row.subject === "business") {
    if (row.action === "create") return "Opened the register";
    if (row.action === "holiday_add") return `Added a bank holiday: ${to("day")}`;
    if (row.action === "holiday_remove") return "Removed a bank holiday";
    if (row.action === "import_undo") return `Took back an import of ${row.changes[0]?.from === 1 ? "1 cheque" : `${row.changes[0]?.from} cheques`}`;
    return "Changed the settings";
  }
  return row.action;
}

/** Before and after, for the entries where that is the point. */
export function historyDetails(row: HistoryText, money: MoneyStyle): { label: string; from: string; to: string }[] {
  if (!["edit", "balance", "role", "delete"].includes(row.action)) return [];
  return row.changes.map((change) => ({
    label: FIELD[change.field] ?? change.field,
    from: show(change.field, change.from, change.fromLabel, money),
    to: row.action === "delete" ? "" : show(change.field, change.to, change.toLabel, money),
  }));
}
