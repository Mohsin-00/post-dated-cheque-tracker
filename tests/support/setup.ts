import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { CountryCode } from "@/lib/countries";
import type { Role } from "@/lib/permissions";

// Each test file gets its own database file. This must be set before the database is first opened.
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cheque-register-"));
process.env.DATABASE_URL = `file:${path.join(folder, "test.db").replaceAll("\\", "/")}`;

const { signUp } = await import("@/server/auth");
const { getDb } = await import("@/server/db");
const { loadMember } = await import("@/server/member");
const { memberships } = await import("@/server/db/schema");

let counter = 0;

export async function newBusiness(country: CountryCode = "PK") {
  counter++;
  const { userId, businessId } = await signUp({
    name: `Owner ${counter}`, email: `owner${counter}@example.com`, password: "long enough", businessName: `Shop ${counter}`, country,
  });
  return (await loadMember(await getDb(), userId, businessId))!;
}

/** The same person seen with another role. */
export async function withRole(member: Awaited<ReturnType<typeof newBusiness>>, role: Role) {
  const db = await getDb();
  await db.update(memberships).set({ role }).where(eq(memberships.userId, member.user.id));
  return (await loadMember(db, member.user.id, member.business.id))!;
}

export { getDb, loadMember };
