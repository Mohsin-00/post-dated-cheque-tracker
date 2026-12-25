/*
 * For someone who has forgotten their password. The app sends no email, so whoever runs it does this:
 *
 *   npm run user:password -- name@example.com
 *
 * It prints a new password to pass on. They can change it themselves under Settings, My account.
 */
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@libsql/client";
import { hashPassword } from "../src/server/password.ts";

for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Whose password? npm run user:password -- name@example.com");
  process.exit(1);
}

const url = process.env.DATABASE_URL || "file:data/register.db";
if (url.startsWith("file:") && !existsSync(url.slice("file:".length))) {
  console.error(`There is no register at ${url.slice("file:".length)}. Start the app once to create it.`);
  process.exit(1);
}

const letters = "23456789abcdefghjkmnpqrstuvwxyz";
const password = Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("")).join("-");

const db = createClient({ url, authToken: process.env.DATABASE_AUTH_TOKEN });
const [user] = (await db.execute({ sql: "select id, name from users where email = ?", args: [email] })).rows;
if (!user) {
  console.error(`Nobody has signed up with ${email}.`);
  process.exit(1);
}
await db.batch(
  [
    { sql: "update users set password_hash = ? where id = ?", args: [await hashPassword(password), user.id!] },
    { sql: "delete from sessions where user_id = ?", args: [user.id!] },
  ],
  "write",
);
db.close();
console.log(`New password for ${user.name}: ${password}`);
console.log("They have been signed out everywhere.");
