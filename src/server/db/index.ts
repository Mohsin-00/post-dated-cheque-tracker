import "server-only";
import fs from "node:fs";
import path from "node:path";
import { createClient, type ResultSet } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import * as schema from "./schema";

export type Database = LibSQLDatabase<typeof schema>;
/** The database or an open transaction. Functions that take one can be joined into one all-or-nothing change. */
export type Executor = BaseSQLiteDatabase<"async", ResultSet, typeof schema>;

const DEFAULT_URL = "file:data/register.db";

async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL || DEFAULT_URL;
  const isFile = url.startsWith("file:");
  if (isFile && process.env.VERCEL) throw new Error("Vercel does not keep files. Set DATABASE_URL to a hosted database, see the README.");
  if (isFile) fs.mkdirSync(path.dirname(path.resolve(url.slice("file:".length))), { recursive: true });

  const client = createClient({
    url,
    authToken: process.env.DATABASE_AUTH_TOKEN,
    // Wait for another write to finish instead of failing at once.
    ...(isFile ? { timeout: 5_000 } : {}),
  });
  if (isFile) await client.execute("PRAGMA journal_mode = WAL");

  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  return db;
}

// Kept on globalThis so that reloading code in development does not open a new connection each time.
const cache = globalThis as unknown as { __register?: Promise<Database> };

/** Opens the database on first use and brings its tables up to date. */
export function getDb(): Promise<Database> {
  cache.__register ??= connect().catch((error) => {
    cache.__register = undefined;
    throw error;
  });
  return cache.__register;
}
