import { sql } from "drizzle-orm";
import {
  blob, check, index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import type { Direction, SettledHow, Status, SupplierClaim } from "@/lib/cheque";
import type { CountryCode } from "@/lib/countries";
import type { CurrencyCode, Grouping } from "@/lib/money";
import type { Role } from "@/lib/permissions";

/*
 * Conventions
 *  - Amounts are whole numbers of the smallest unit of the currency.
 *  - Days are 'YYYY-MM-DD' text. Moments are milliseconds.
 *  - Every table that belongs to a business has business_id, and every query filters on it.
 */

const moment = (name: string) => integer(name, { mode: "timestamp_ms" });

export const businesses = sqliteTable("businesses", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  country: text("country").$type<CountryCode>().notNull(),
  currency: text("currency").$type<CurrencyCode>().notNull(),
  grouping: text("grouping").$type<Grouping>().notNull(),
  timeZone: text("time_zone").notNull(),
  dialCode: text("dial_code").notNull(),
  closedWeekdays: text("closed_weekdays", { mode: "json" }).$type<number[]>().notNull(),
  clearingDays: integer("clearing_days").notNull(),
  validityMonths: integer("validity_months").notNull(),
  isDemo: integer("is_demo", { mode: "boolean" }).notNull().default(false),
  createdAt: moment("created_at").notNull(),
});

export const holidays = sqliteTable(
  "holidays",
  {
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    name: text("name").notNull(),
  },
  (table) => [primaryKey({ columns: [table.businessId, table.day] })],
);

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: moment("created_at").notNull(),
});

export const memberships = sqliteTable(
  "memberships",
  {
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<Role>().notNull(),
    createdAt: moment("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.businessId, table.userId] }),
    index("memberships_user").on(table.userId),
    check("memberships_role", sql`${table.role} in ('owner', 'staff', 'viewer')`),
  ],
);

/** The cookie holds a random token. Only its hash is stored, so a copy of the database opens nothing. */
export const sessions = sqliteTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    createdAt: moment("created_at").notNull(),
    expiresAt: moment("expires_at").notNull(),
  },
  (table) => [index("sessions_user").on(table.userId)],
);

export const invites = sqliteTable(
  "invites",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull().unique(),
    role: text("role").$type<Role>().notNull(),
    forName: text("for_name").notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: moment("created_at").notNull(),
    expiresAt: moment("expires_at").notNull(),
    usedAt: moment("used_at"),
  },
  (table) => [index("invites_business").on(table.businessId)],
);

/** Counts recent failures per email or address, to slow down guessing. */
export const attempts = sqliteTable("attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetsAt: moment("resets_at").notNull(),
});

/** Our own bank accounts. The balance is true at the end of balance_on; later cheques are added to it. */
export const accounts = sqliteTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    bank: text("bank").notNull(),
    lastDigits: text("last_digits"),
    balance: integer("balance").notNull(),
    balanceOn: text("balance_on").notNull(),
    overdraft: integer("overdraft").notNull().default(0),
    isMain: integer("is_main", { mode: "boolean" }).notNull().default(false),
    createdAt: moment("created_at").notNull(),
  },
  (table) => [index("accounts_business").on(table.businessId)],
);

/** Customers and suppliers. The same shop is often both. */
export const people = sqliteTable(
  "people",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Lower case, single spaces: "Noor  Cloth" and "noor cloth" are one person. */
    nameKey: text("name_key").notNull(),
    isCustomer: integer("is_customer", { mode: "boolean" }).notNull().default(false),
    isSupplier: integer("is_supplier", { mode: "boolean" }).notNull().default(false),
    phone: text("phone"),
    note: text("note"),
    createdAt: moment("created_at").notNull(),
  },
  (table) => [uniqueIndex("people_name").on(table.businessId, table.nameKey)],
);

export const cheques = sqliteTable(
  "cheques",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    direction: text("direction").$type<Direction>().notNull(),
    /** Who wrote it to us, or who we wrote it to. */
    personId: text("person_id").notNull().references(() => people.id, { onDelete: "restrict" }),
    /** Received: where it was deposited. Issued: the account it is drawn on. */
    accountId: text("account_id").references(() => accounts.id, { onDelete: "restrict" }),
    chequeNo: text("cheque_no").notNull(),
    bank: text("bank").notNull(),
    amount: integer("amount").notNull(),
    chequeDate: text("cheque_date").notNull(),
    /** The day it changed hands. */
    givenOn: text("given_on").notNull(),
    reference: text("reference"),
    note: text("note"),

    status: text("status").$type<Status>().notNull(),
    holdUntil: text("hold_until"),
    holdCount: integer("hold_count").notNull().default(0),
    depositedOn: text("deposited_on"),
    clearedOn: text("cleared_on"),
    bouncedOn: text("bounced_on"),
    bounceCount: integer("bounce_count").notNull().default(0),
    bounceReason: text("bounce_reason"),
    passedToId: text("passed_to_id").references(() => people.id, { onDelete: "restrict" }),
    passedOn: text("passed_on"),
    supplierClaim: text("supplier_claim").$type<SupplierClaim>().notNull().default("none"),
    supplierPaidOn: text("supplier_paid_on"),
    supplierPaidHow: text("supplier_paid_how").$type<SettledHow>(),
    settledOn: text("settled_on"),
    settledHow: text("settled_how").$type<SettledHow>(),
    closedOn: text("closed_on"),

    /** The bounced cheque this one was given in place of. */
    replacesId: text("replaces_id").references((): AnySQLiteColumn => cheques.id, { onDelete: "set null" }),
    /** Cheques entered together share a series. */
    seriesId: text("series_id"),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: moment("created_at").notNull(),
    /** Goes up by one on every change, so two people cannot overwrite each other unseen. */
    version: integer("version").notNull().default(1),
  },
  (table) => [
    index("cheques_by_date").on(table.businessId, table.status, table.chequeDate),
    index("cheques_by_number").on(table.businessId, table.chequeNo),
    index("cheques_by_person").on(table.businessId, table.personId),
    index("cheques_by_passed_to").on(table.businessId, table.passedToId),
    check("cheques_amount", sql`${table.amount} > 0`),
    check("cheques_direction", sql`${table.direction} in ('received', 'issued')`),
    check(
      "cheques_status",
      sql`(${table.direction} = 'received' and ${table.status} in ('in_hand', 'deposited', 'passed_on', 'cleared', 'bounced', 'settled', 'returned'))
        or (${table.direction} = 'issued' and ${table.status} in ('issued', 'cleared', 'bounced', 'settled', 'cancelled'))`,
    ),
  ],
);

/** Photos are stored here, not in a public folder, so each one is checked against the reader's business. */
export const photos = sqliteTable(
  "photos",
  {
    id: text("id").primaryKey(),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    chequeId: text("cheque_id").notNull().references(() => cheques.id, { onDelete: "cascade" }),
    side: text("side").$type<"front" | "back">().notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    data: blob("data", { mode: "buffer" }).notNull(),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: moment("created_at").notNull(),
  },
  (table) => [index("photos_cheque").on(table.chequeId)],
);

export type HistorySubject = "cheque" | "person" | "account" | "team" | "business";

export interface HistoryChange {
  field: string;
  from: string | number | boolean | null;
  to: string | number | boolean | null;
  /** Names for fields that hold an id, as they were at the time. */
  fromLabel?: string | null;
  toLabel?: string | null;
}

/** Who changed what. Rows are only ever added; undoing a step marks the old row and adds a new one. */
export const history = sqliteTable(
  "history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    businessId: text("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" }),
    userId: text("user_id"),
    /** Kept as text so the record still reads right after someone leaves. */
    userName: text("user_name").notNull(),
    subject: text("subject").$type<HistorySubject>().notNull(),
    subjectId: text("subject_id").notNull(),
    subjectLabel: text("subject_label").notNull(),
    action: text("action").notNull(),
    changes: text("changes", { mode: "json" }).$type<HistoryChange[]>().notNull(),
    /** Rows written by one click, such as twelve cheques or an import. */
    batchId: text("batch_id"),
    undoneAt: moment("undone_at"),
    createdAt: moment("created_at").notNull(),
  },
  (table) => [
    index("history_business").on(table.businessId, table.id),
    index("history_subject").on(table.businessId, table.subject, table.subjectId),
  ],
);

export type Business = typeof businesses.$inferSelect;
export type User = typeof users.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Cheque = typeof cheques.$inferSelect;
export type HistoryRow = typeof history.$inferSelect;
