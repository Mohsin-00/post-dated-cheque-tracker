import { describe, expect, it } from "vitest";
import { getDb, loadMember, newBusiness } from "./support/setup";
import { checkCover, findWeakSpots } from "@/lib/cover";
import { addDays } from "@/lib/dates";
import { holidayDates } from "@/lib/calendar";
import { COUNTRIES } from "@/lib/countries";
import { forToday, listCheques, lookAhead, openBounces } from "@/server/cheques";
import { businesses, sessions, users } from "@/server/db/schema";
import { startDemo, switchDemoRole } from "@/server/demo";
import { buildDemo, DEMO_ACCOUNTS } from "@/server/demo-data";
import { listHistory } from "@/server/history";
import { listPeople } from "@/server/people";
import { hashSecret } from "@/server/secrets";
import { toCoverLines } from "@/lib/cover";

describe("the demo shop", () => {
  it("tells the same story on any day of the year: covered, but not if two cheques bounce", () => {
    const balance = DEMO_ACCOUNTS.reduce((sum, account) => sum + account.balance, 0);
    const problems: string[] = [];
    for (let offset = 0; offset < 370; offset++) {
      const today = addDays("2026-12-20", offset);
      const calendar = { closedWeekdays: COUNTRIES.PK.closedWeekdays, holidays: holidayDates(COUNTRIES.PK.holidays.map(([day]) => day), today) };
      const cheques = buildDemo(today, calendar).map((demo) => ({ ...demo.state, id: demo.chequeNo, amount: demo.amount }));
      const situation = { today, balance, overdraft: 0, lines: toCoverLines(cheques, { today, calendar, clearingDays: 2, validityMonths: 6 }) };
      const base = checkCover(situation);
      const spots = findWeakSpots(situation);
      if (!base.covered) problems.push(`${today}: short by ${base.shortBy / 100}`);
      else if (spots.alone.length > 0) problems.push(`${today}: ${spots.alone} breaks it alone`);
      else if (spots.pairs.length === 0) problems.push(`${today}: no pair breaks it, ${base.tightest!.balance / 100} left`);
    }
    expect(problems).toEqual([]);
  });

  it("opens a full register, separate for each visitor", async () => {
    const db = await getDb();
    const real = await newBusiness();
    const [first, second] = [await startDemo("a"), await startDemo("b")];
    const open = async (token: string) => {
      const { eq } = await import("drizzle-orm");
      const session = (await db.select().from(sessions).where(eq(sessions.tokenHash, hashSecret(token))).get())!;
      return (await loadMember(db, session.userId, session.businessId))!;
    };
    const owner = await open(first.token);
    expect(owner).toMatchObject({ role: "owner", business: { isDemo: true } });
    expect((await open(second.token)).business.id).not.toBe(owner.business.id);

    const { total } = await listCheques(owner, {});
    expect(total).toBeGreaterThan(40);
    expect((await listCheques(real, {})).total).toBe(0);

    const today = await forToday(owner);
    expect(today.toDeposit.length + today.dueNext.length).toBeGreaterThanOrEqual(3);
    expect(today.unanswered.length).toBeGreaterThanOrEqual(1);
    const bounces = await openBounces(owner);
    expect(bounces.owedToUs).toHaveLength(1);
    expect(bounces.weOwe[0]).toMatchObject({ personName: "Javed & Sons", passedToName: "Shalimar Packaging" });
    expect((await lookAhead(owner)).lines.filter((line) => line.kind === "passed_on")).toHaveLength(1);

    const javed = (await listPeople(owner)).find((person) => person.name === "Javed & Sons")!;
    expect(javed.record.bounced).toBe(2);
    expect((await listHistory(owner, { page: 1 })).groups.length).toBeGreaterThan(10);

    await switchDemoRole(owner, "viewer", first.token);
    expect((await open(first.token)).role).toBe("viewer");
    await expect(switchDemoRole(real, "viewer", first.token)).rejects.toThrow("Only the demo");
  });

  it("clears away demos from yesterday and leaves real registers alone", async () => {
    const db = await getDb();
    const real = await newBusiness();
    await startDemo("c");
    const { eq } = await import("drizzle-orm");
    await db.update(businesses).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) });
    await startDemo("d");
    const demos = await db.select().from(businesses).where(eq(businesses.isDemo, true));
    expect(demos).toHaveLength(1);
    expect(await loadMember(db, real.user.id, real.business.id)).not.toBeNull();
    const demoUsers = (await db.select().from(users)).filter((user) => user.email.endsWith("@demo.invalid"));
    expect(demoUsers).toHaveLength(3);
  });
});
