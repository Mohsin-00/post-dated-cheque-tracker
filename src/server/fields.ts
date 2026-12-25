import "server-only";
import { z } from "zod";
import { COUNTRY_CODES } from "@/lib/countries";
import { isIsoDate } from "@/lib/dates";
import { CURRENCIES, parseAmount, type CurrencyCode } from "@/lib/money";
import { ROLES } from "@/lib/permissions";

/* The kinds of value the forms send, with the words shown when one is not right. */

export const text = (problem: string, max = 80) =>
  z.string({ error: problem }).trim().min(1, problem).max(max, `Use at most ${max} characters`);

export const optionalText = (max = 80) =>
  z.string().trim().max(max, `Use at most ${max} characters`).nullish().transform((value) => value || null);

export const day = (problem = "Choose a date") => z.string({ error: problem }).refine(isIsoDate, problem);

export const optionalDay = z.string().nullish().transform((value) => (isIsoDate(value) ? value : null));

export const id = z.string().min(1).max(40);

export const optionalId = z.string().max(40).nullish().transform((value) => value || null);

export const version = z.coerce.number().int().positive();

export const tick = z.preprocess((value) => value === "on" || value === "true" || value === true, z.boolean());

export const role = z.enum(ROLES);

export const country = z.enum(COUNTRY_CODES, { error: "Choose a country" });

export const currency = z.enum(Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]]);

export const email = z.email({ error: "Enter an email address" }).max(120);

export const newPassword = z.string({ error: "Choose a password" }).min(8, "Use at least 8 characters").max(200, "That is too long");

export const chequeNo = z
  .string({ error: "Enter the cheque number" })
  .trim()
  .min(1, "Enter the cheque number")
  .max(20, "That is too long for a cheque number")
  .regex(/^[\p{L}\p{N}][\p{L}\p{N}/ -]*$/u, "Use only numbers and letters");

/** An amount above zero, as typed. Comes out in the smallest unit. */
export const amount = (code: CurrencyCode) =>
  z.union([z.string(), z.number()], { error: "Enter the amount" }).transform((value, context) => {
    const minor = parseAmount(value, code);
    if (minor === null || minor === 0) {
      context.addIssue({ code: "custom", message: value === "" ? "Enter the amount" : "Enter the amount in numbers, such as 250000" });
      return z.NEVER;
    }
    return minor;
  });

/** A bank balance: can be zero, or below zero when the account is overdrawn. */
export const balance = (code: CurrencyCode) =>
  z.string({ error: "Enter the balance" }).transform((value, context) => {
    const typed = value.trim();
    const negative = /^[-\u2212]/.test(typed);
    const minor = parseAmount(negative ? typed.slice(1) : typed, code);
    if (minor === null) {
      context.addIssue({ code: "custom", message: "Enter the balance in numbers" });
      return z.NEVER;
    }
    return negative ? -minor : minor;
  });
