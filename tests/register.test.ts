import { beforeAll, describe, expect, it } from "vitest";
import { getDb, newBusiness, withRole } from "./support/setup";
import { addDays, type IsoDate } from "@/lib/dates";
import { buildSeries } from "@/lib/series";
import { listAccounts, setBalance } from "@/server/accounts";
import {
  createCheques, deleteCheque, depositMany, editCheque, forToday, getCheque, getRelated, listCheques, lookAhead, openBounces, readyToDeposit,
  takeStep, undoLastStep, type ChequeInput,
} from "@/server/cheques";
import { cheques } from "@/server/db/schema";
import { historyOf, listHistory } from "@/server/history";
import type { Member } from "@/server/member";
import { listPeople, savePerson } from "@/server/people";

let owner: Member;
let today: IsoDate;
let mainId: string;

beforeAll(async () => {
  owner = await newBusiness();
  today = owner.today;
  mainId = (await listAccounts(owner))[0]!.id;
});

let number = 5000;
const input = (changes: Partial<ChequeInput> = {}): ChequeInput => ({
  direction: "received", personName: "Noor Cloth House", chequeNo: String(++number), bank: "Meezan Bank", amount: 100_000_00,
  chequeDate: addDays(today, -10), givenOn: addDays(today, -40), reference: null, note: null, ...changes,
});
const add = async (changes: Partial<ChequeInput> = {}, member = owner) => (await createCheques(member, [input(changes)]))[0]!;
const read = async (id: string) => (await getCheque(owner, id))!;

describe("entering cheques", () => {
  it("adds the customer the first time and finds them after that, however the name is typed", async () => {
    const first = await add({ personName: "Madina Garments" });
    const second = await add({ personName: "  madina   GARMENTS " });
    expect(second.personId).toBe(first.personId);
    expect((await listPeople(owner)).filter((person) => person.nameKey === "madina garments")).toHaveLength(1);
  });

  it("saves twelve monthly cheques as one series", async () => {
    const rows = buildSeries({ chequeNo: "000101", date: "2027-01-31" }, 12);
    const saved = await createCheques(owner, rows.map((row) => input({ chequeNo: row.chequeNo, chequeDate: row.date, personName: "Rent tenant" })), { asSeries: true });
    expect(saved).toHaveLength(12);
    expect(new Set(saved.map((cheque) => cheque.seriesId)).size).toBe(1);
    expect((await getRelated(owner, saved[0]!)).series.map((cheque) => cheque.chequeNo)).toEqual(rows.map((row) => row.chequeNo));

    const { groups } = await listHistory(owner, { page: 1, subject: "cheque" });
    expect(groups[0]).toMatchObject({ count: 12, row: { action: "create" } });
  });

  it("warns about a cheque that is already there, and saves it if told to", async () => {
    const cheque = await add({ chequeNo: "0007788" });
    await expect(add({ chequeNo: "7788" })).rejects.toMatchObject({ code: "duplicate" });
    await expect(add({ chequeNo: "7788", bank: "Meezan" })).rejects.toMatchObject({ code: "duplicate" });
    await expect(add({ chequeNo: "0007788", personName: "Someone else" })).resolves.toBeTruthy();
    await expect(createCheques(owner, [input({ chequeNo: "0007788" })], { allowDuplicates: true })).resolves.toHaveLength(1);
    expect((await read(cheque.id)).status).toBe("in_hand");
  });

  it("saves all of a batch or none of it", async () => {
    const before = (await listCheques(owner, {})).total;
    await expect(createCheques(owner, [input({ chequeNo: "9001" }), input({ chequeNo: "9002" }), input({ chequeNo: "9001" })])).rejects.toThrow("already in your register");
    expect((await listCheques(owner, {})).total).toBe(before);
  });

  it("the database itself refuses nonsense", async () => {
    const cheque = await add();
    const db = await getDb();
    const { eq } = await import("drizzle-orm");
    await expect(db.update(cheques).set({ status: "issued" }).where(eq(cheques.id, cheque.id))).rejects.toThrow();
    await expect(db.update(cheques).set({ amount: 0 }).where(eq(cheques.id, cheque.id))).rejects.toThrow();
  });
});

describe("a cheque passed on that bounces", () => {
  it("can be traced from the supplier back to the customer", async () => {
    const { id } = await add({ personName: "Javed & Sons", chequeNo: "638131" });
    await takeStep(owner, id, { type: "pass_on", on: addDays(today, -12), toName: "Shalimar Packaging" });
    await takeStep(owner, id, { type: "bounce", on: addDays(today, -7), reason: "Not enough funds" });

    // The supplier rings up with only the number.
    const { rows } = await listCheques(owner, { search: "638131" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ personName: "Javed & Sons", passedToName: "Shalimar Packaging", status: "bounced", supplierClaim: "open" });

    const bounces = await openBounces(owner);
    expect(bounces.owedToUs.map((cheque) => cheque.id)).toContain(id);
    expect(bounces.weOwe.map((cheque) => cheque.id)).toContain(id);
    expect((await lookAhead(owner)).lines).toContainEqual(expect.objectContaining({ id: `owed:${id}`, kind: "owed" }));

    await takeStep(owner, id, { type: "pay_supplier", on: today, how: "cash" });
    const after = await openBounces(owner);
    expect(after.weOwe.map((cheque) => cheque.id)).not.toContain(id);
    expect(after.owedToUs.map((cheque) => cheque.id)).toContain(id);
  });

  it("cannot be passed back to the customer it came from", async () => {
    const { id } = await add({ personName: "Hamza Fabrics" });
    await expect(takeStep(owner, id, { type: "pass_on", on: today, toName: "hamza fabrics" })).rejects.toThrow("customer who gave you");
  });
});

describe("the bank balance", () => {
  it("follows cheques that clear after the day it was checked", async () => {
    const shop = await newBusiness();
    const account = (await listAccounts(shop))[0]!;
    await setBalance(shop, account.id, 500_000_00, addDays(shop.today, -5));
    const now = async () => (await listAccounts(shop))[0]!.balanceNow;

    const paidIn = await add({ amount: 80_000_00 }, shop);
    await takeStep(shop, paidIn.id, { type: "deposit", on: addDays(shop.today, -4), accountId: account.id });
    expect(await now()).toBe(500_000_00);
    await takeStep(shop, paidIn.id, { type: "clear", on: addDays(shop.today, -2) });
    expect(await now()).toBe(580_000_00);

    const ours = await add({ direction: "issued", personName: "Ravi Dyeing", amount: 30_000_00 }, shop);
    await takeStep(shop, ours.id, { type: "clear", on: addDays(shop.today, -1) });
    expect(await now()).toBe(550_000_00);

    // Already part of the figure that was typed in.
    const earlier = await add({ amount: 9_000_00 }, shop);
    await takeStep(shop, earlier.id, { type: "deposit", on: addDays(shop.today, -9), accountId: account.id });
    await takeStep(shop, earlier.id, { type: "clear", on: addDays(shop.today, -7) });
    expect(await now()).toBe(550_000_00);

    // Paid the supplier, not us.
    const third = await add({ amount: 44_000_00 }, shop);
    await takeStep(shop, third.id, { type: "pass_on", on: addDays(shop.today, -4), toName: "Ravi Dyeing" });
    await takeStep(shop, third.id, { type: "clear", on: addDays(shop.today, -1) });
    expect(await now()).toBe(550_000_00);

    const version = (await getCheque(shop, paidIn.id))!.version;
    await undoLastStep(shop, paidIn.id, version);
    expect(await now()).toBe(470_000_00);
  });
});

describe("undo and history", () => {
  it("takes steps back one at a time and keeps a note of everything", async () => {
    const { id } = await add();
    await takeStep(owner, id, { type: "deposit", on: addDays(today, -5), accountId: mainId });
    await takeStep(owner, id, { type: "bounce", on: addDays(today, -3), reason: "Other" });
    await undoLastStep(owner, id, (await read(id)).version);
    expect(await read(id)).toMatchObject({ status: "deposited", bounceCount: 0, bouncedOn: null, bounceReason: null });
    await undoLastStep(owner, id, (await read(id)).version);
    expect(await read(id)).toMatchObject({ status: "in_hand", depositedOn: null, accountId: null });
    await expect(undoLastStep(owner, id, (await read(id)).version)).rejects.toThrow("nothing to undo");

    const actions = (await historyOf(owner, "cheque", id)).map((row) => row.action);
    expect(actions).toEqual(["undo", "undo", "bounce", "deposit", "create"]);
  });

  it("says what an edit changed, with names instead of ids", async () => {
    const { id, version } = await add({ amount: 250_000_00 });
    const same = input({ chequeNo: (await read(id)).chequeNo, amount: 205_000_00, personName: "City Curtain Centre" });
    await editCheque(owner, id, version, same);
    const [edit] = await historyOf(owner, "cheque", id);
    expect(edit).toMatchObject({ action: "edit", userName: owner.user.name });
    expect(edit!.changes).toContainEqual({ field: "amount", from: 250_000_00, to: 205_000_00 });
    expect(edit!.changes).toContainEqual(expect.objectContaining({ field: "personId", fromLabel: "Noor Cloth House", toLabel: "City Curtain Centre" }));
  });

  it("stops two people from overwriting each other", async () => {
    const { id, version } = await add();
    await takeStep(owner, id, { type: "deposit", on: today, accountId: mainId }, version);
    await expect(takeStep(owner, id, { type: "give_back", on: today }, version)).rejects.toThrow("Someone else changed this cheque");
    await expect(editCheque(owner, id, version, input())).rejects.toThrow("Someone else changed this cheque");
  });
});

describe("the bank run", () => {
  it("lists what can go in, and leaves out cheques that are too early or too old", async () => {
    const shop = await newBusiness();
    const due = await add({ chequeDate: today, chequeNo: "1" }, shop);
    const overdue = await add({ chequeDate: addDays(today, -20), chequeNo: "2" }, shop);
    await add({ chequeDate: addDays(today, 30), chequeNo: "3" }, shop);
    await add({ chequeDate: addDays(today, -400), chequeNo: "4" }, shop);
    const held = await add({ chequeDate: today, chequeNo: "5" }, shop);
    await takeStep(shop, held.id, { type: "hold", until: addDays(today, 40) });

    const { depositDay, toDeposit, goingStale } = await forToday(shop);
    expect(toDeposit.map((cheque) => cheque.id).sort()).toEqual([due.id, overdue.id].sort());
    expect(goingStale.map((cheque) => cheque.chequeNo)).toEqual(["4"]);
    expect((await readyToDeposit(shop, depositDay)).map((cheque) => cheque.id).sort()).toEqual([due.id, overdue.id].sort());

    const account = (await listAccounts(shop))[0]!.id;
    await depositMany(shop, [due.id, overdue.id], today, account);
    expect((await listCheques(shop, { status: "deposited" })).total).toBe(2);
    const { groups } = await listHistory(shop, { page: 1 });
    expect(groups[0]).toMatchObject({ count: 2, row: { action: "deposit" } });
  });

  it("stays on today until today's cheques have gone in", async () => {
    // A Monday, a Friday and the Monday after it.
    const [monday, friday, after] = ["2027-03-01", "2027-03-05", "2027-03-08"];
    const shop = { ...(await newBusiness()), today: monday };
    const now = await add({ chequeDate: "2027-02-28", chequeNo: "1" }, shop);
    const next = await add({ chequeDate: "2027-03-02", chequeNo: "2" }, shop);
    const weekend = await add({ chequeDate: "2027-03-06", chequeNo: "3" }, shop);
    const ids = (list: { id: string }[]) => list.map((cheque) => cheque.id);

    let list = await forToday(shop);
    expect([list.depositDay, ids(list.toDeposit)]).toEqual([monday, [now.id]]);
    expect([list.nextDay, ids(list.dueNext)]).toEqual(["2027-03-02", [next.id]]);

    await depositMany(shop, [now.id], monday, (await listAccounts(shop))[0]!.id);
    list = await forToday(shop);
    expect([list.depositDay, ids(list.toDeposit), list.dueNext]).toEqual(["2027-03-02", [next.id], []]);

    // The bank is closed on Saturday, so nothing can go in that day.
    list = await forToday({ ...shop, today: "2027-03-06" });
    expect([list.depositDay, ids(list.toDeposit)]).toEqual([after, [next.id, weekend.id]]);
    expect((await forToday({ ...shop, today: friday })).depositDay).toBe(friday);
  });

  it("deposits all of a slip or none of it", async () => {
    const good = await add();
    const early = await add({ chequeDate: addDays(today, 5) });
    await expect(depositMany(owner, [good.id, early.id], today, mainId)).rejects.toThrow("before the date");
    expect((await read(good.id)).status).toBe("in_hand");
  });
});

describe("finding cheques", () => {
  it("searches by number, name, bank and amount, and treats % as a plain character", async () => {
    const shop = await newBusiness();
    await createCheques(shop, [
      input({ chequeNo: "445566", personName: "Alpha 100% Cotton", bank: "Askari Bank", amount: 12_345_00 }),
      input({ chequeNo: "778899", personName: "Beta", bank: "Soneri Bank", amount: 500_00 }),
    ]);
    const found = async (search: string) => (await listCheques(shop, { search })).rows.map((cheque) => cheque.chequeNo);
    expect(await found("4455")).toEqual(["445566"]);
    expect(await found("soneri")).toEqual(["778899"]);
    expect(await found("12,345")).toEqual(["445566"]);
    expect(await found("100%")).toEqual(["445566"]);
    expect(await found("%")).toEqual(["445566"]);
    expect(await found("nothing like it")).toEqual([]);
  });
});

describe("who may do what", () => {
  it("lets a viewer look but not touch", async () => {
    const shop = await newBusiness();
    const cheque = await add({}, shop);
    const viewer = await withRole(shop, "viewer");
    expect((await listCheques(viewer, {})).total).toBe(1);
    const denied = "Your role does not allow this";
    await expect(add({}, viewer)).rejects.toThrow(denied);
    await expect(takeStep(viewer, cheque.id, { type: "give_back", on: today })).rejects.toThrow(denied);
    await expect(undoLastStep(viewer, cheque.id, 1)).rejects.toThrow(denied);
    await expect(savePerson(viewer, null, { name: "X", phone: null, note: null, isCustomer: true, isSupplier: false })).rejects.toThrow(denied);
    await expect(setBalance(viewer, "any", 1, today)).rejects.toThrow(denied);
    await expect(depositMany(viewer, [cheque.id], today, "any")).rejects.toThrow(denied);
  });

  it("lets staff work with cheques but not delete them", async () => {
    const shop = await newBusiness();
    const staff = await withRole(shop, "staff");
    const cheque = await add({}, staff);
    await expect(deleteCheque(staff, cheque.id)).rejects.toThrow("Your role does not allow this");
    await deleteCheque(await withRole(shop, "owner"), cheque.id);
    expect(await getCheque(staff, cheque.id)).toBeNull();
  });

  it("never shows or changes another business's cheques", async () => {
    const mine = await add();
    const stranger = await newBusiness();
    expect(await getCheque(stranger, mine.id)).toBeNull();
    expect((await listCheques(stranger, { search: mine.chequeNo })).total).toBe(0);
    await expect(takeStep(stranger, mine.id, { type: "give_back", on: today })).rejects.toThrow("not in your register");
    await expect(deleteCheque(stranger, mine.id)).rejects.toThrow("not in your register");
    await expect(setBalance(stranger, mainId, 0, today)).rejects.toThrow("Choose one of your bank accounts");
    await expect(add({ direction: "issued", accountId: mainId }, stranger)).rejects.toThrow("Choose one of your bank accounts");
    await expect(add({ replacesId: mine.id }, stranger)).rejects.toThrow("not in your register");
    expect(await historyOf(stranger, "cheque", mine.id)).toEqual([]);
  });
});
