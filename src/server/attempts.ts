import "server-only";
import { eq, lt, sql } from "drizzle-orm";
import { getDb } from "./db";
import { attempts } from "./db/schema";
import { UserError } from "./errors";

/**
 * Allows a limited number of tries per key in a window of time, then asks the person to wait.
 * Kept in the database so that it still counts when the app runs on several servers.
 */
export async function limitAttempts(key: string, max: number, windowMinutes: number): Promise<void> {
  const db = await getDb();
  const now = new Date();
  const resetsAt = new Date(now.getTime() + windowMinutes * 60_000);
  await db.delete(attempts).where(lt(attempts.resetsAt, now));
  const row = await db
    .insert(attempts)
    .values({ key, count: 1, resetsAt })
    .onConflictDoUpdate({ target: attempts.key, set: { count: sql`${attempts.count} + 1` } })
    .returning()
    .get();
  if (row.count > max) {
    const minutes = Math.max(1, Math.ceil((row.resetsAt.getTime() - now.getTime()) / 60_000));
    throw new UserError(`Too many tries. Wait ${minutes} ${minutes === 1 ? "minute" : "minutes"} and try again.`);
  }
}

export async function forgetAttempts(key: string): Promise<void> {
  const db = await getDb();
  await db.delete(attempts).where(eq(attempts.key, key));
}
