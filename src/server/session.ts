import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { NewSession } from "./auth";
import { getDb } from "./db";
import { sessions } from "./db/schema";
import { loadMember, type Member } from "./member";
import { hashSecret } from "./secrets";

const COOKIE = "register_session";

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

/** The signed-in person, or null. Looked up once per request however many components ask. */
export const getMember = cache(async (): Promise<Member | null> => {
  const token = await sessionToken();
  if (!token) return null;
  const db = await getDb();
  const session = await db
    .select({ userId: sessions.userId, businessId: sessions.businessId })
    .from(sessions)
    .where(and(eq(sessions.tokenHash, hashSecret(token)), gt(sessions.expiresAt, new Date())))
    .get();
  return session ? loadMember(db, session.userId, session.businessId) : null;
});

/** For pages: sends anyone who is not signed in to the sign-in page. */
export async function requireMember(): Promise<Member> {
  return (await getMember()) ?? redirect("/sign-in");
}

export async function writeSessionCookie(session: NewSession): Promise<void> {
  const https = (await headers()).get("x-forwarded-proto")?.split(",")[0] === "https";
  (await cookies()).set(COOKIE, session.token, {
    httpOnly: true, sameSite: "lax", secure: https, path: "/", expires: session.expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

/** The address a request came from, as far as the proxy in front of the app reports it. */
export async function clientAddress(): Promise<string> {
  const list = await headers();
  return list.get("x-forwarded-for")?.split(",")[0]?.trim() || list.get("x-real-ip") || "unknown";
}

/** The address of this site as the visitor sees it, for links that leave the app. */
export async function siteAddress(): Promise<string> {
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost:3000";
  const protocol = list.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  return `${protocol}://${host}`;
}
