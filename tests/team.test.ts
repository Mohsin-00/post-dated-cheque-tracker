import { describe, expect, it } from "vitest";
import { getDb, loadMember, newBusiness, withRole } from "./support/setup";
import { changePassword, findInvite, joinAsNewUser, signIn, signUp } from "@/server/auth";
import { sessions, users } from "@/server/db/schema";
import { hashPassword, verifyPassword } from "@/server/password";
import { hashSecret } from "@/server/secrets";
import { saveSettings } from "@/server/settings";
import { changeRole, createInvite, listOpenInvites, listTeam, removeFromTeam } from "@/server/team";

const password = "a decent password";

async function join(code: string, email: string) {
  await joinAsNewUser(code, { name: "Hina", email, password });
}

describe("passwords and signing in", () => {
  it("stores a salted hash, never the password", async () => {
    const [a, b] = await Promise.all([hashPassword(password), hashPassword(password)]);
    expect(a).not.toBe(b);
    expect(a).not.toContain(password);
    expect(await verifyPassword(password, a)).toBe(true);
    expect(await verifyPassword("wrong", a)).toBe(false);
    expect(await verifyPassword(password, "none")).toBe(false);
  });

  it("signs in with any spelling of the email, and says the same thing for a wrong email or password", async () => {
    await signUp({ name: "Sana", email: "Sana@Example.com", password, businessName: "Shop", country: "PK" });
    const { token } = await signIn({ email: " sana@example.COM ", password }, "test");
    const db = await getDb();
    const stored = await db.select().from(sessions);
    expect(stored.map((session) => session.tokenHash)).toContain(hashSecret(token));
    expect(JSON.stringify(stored)).not.toContain(token);

    const wrong = "That email and password do not match.";
    await expect(signIn({ email: "sana@example.com", password: "nope" }, "test")).rejects.toThrow(wrong);
    await expect(signIn({ email: "nobody@example.com", password }, "test")).rejects.toThrow(wrong);
    await expect(signUp({ name: "Other", email: "sana@example.com", password, businessName: "Shop", country: "PK" })).rejects.toThrow("already an account");
  });

  it("makes someone guessing passwords wait", async () => {
    const tries = [];
    for (let i = 0; i < 9; i++) tries.push(await signIn({ email: "guess@example.com", password: `guess ${i}` }, "guesser").catch((error) => error.message));
    expect(tries[0]).toContain("do not match");
    expect(tries[8]).toContain("Too many tries");
  });

  it("signs out other devices when the password changes", async () => {
    const { userId } = await signUp({ name: "Ali", email: "ali@example.com", password, businessName: "Shop", country: "PK" });
    const here = await signIn({ email: "ali@example.com", password }, "test");
    await expect(changePassword(userId, { current: "wrong", next: "another password" }, here.token)).rejects.toThrow("not right");
    await changePassword(userId, { current: password, next: "another password" }, here.token);
    const { eq } = await import("drizzle-orm");
    const left = await (await getDb()).select().from(sessions).where(eq(sessions.userId, userId));
    expect(left.map((session) => session.tokenHash)).toEqual([hashSecret(here.token)]);
  });
});

describe("the team", () => {
  it("joins with the role on the invite, once", async () => {
    const owner = await newBusiness();
    const code = await createInvite(owner, { forName: "Hina", role: "staff" });
    expect(await findInvite(code)).toMatchObject({ role: "staff", businessName: owner.business.name });
    expect(await findInvite("wrong code")).toBeNull();

    await join(code, "hina@example.com");
    const team = await listTeam(owner);
    expect(team.map((person) => person.role)).toEqual(["owner", "staff"]);
    expect(await listOpenInvites(owner)).toEqual([]);

    await expect(join(code, "second@example.com")).rejects.toThrow("has been used");
    const { eq } = await import("drizzle-orm");
    const leftover = await (await getDb()).select().from(users).where(eq(users.email, "second@example.com"));
    expect(leftover, "no account is left behind by a failed join").toEqual([]);
  });

  it("cuts someone off the moment they are removed", async () => {
    const owner = await newBusiness();
    await join(await createInvite(owner, { forName: "Hina", role: "staff" }), "removed@example.com");
    const staff = (await listTeam(owner)).find((person) => person.role === "staff")!;
    await removeFromTeam(owner, staff.id);
    expect(await loadMember(await getDb(), staff.id, owner.business.id)).toBeNull();
    await expect(signIn({ email: "removed@example.com", password }, "test")).rejects.toThrow("not part of any register");
  });

  it("always keeps one owner", async () => {
    const owner = await newBusiness();
    await expect(changeRole(owner, owner.user.id, "staff")).rejects.toThrow("at least one owner");
    await expect(removeFromTeam(owner, owner.user.id)).rejects.toThrow("at least one owner");
  });

  it("is run by the owner only", async () => {
    const staff = await withRole(await newBusiness(), "staff");
    await expect(createInvite(staff, { forName: "Friend", role: "owner" })).rejects.toThrow("Your role does not allow this");
    await expect(changeRole(staff, staff.user.id, "owner")).rejects.toThrow("Your role does not allow this");
    await expect(saveSettings(staff, { ...staff.business })).rejects.toThrow("Your role does not allow this");
  });
});
