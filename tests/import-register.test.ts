import { beforeAll, describe, expect, it } from "vitest";
import { newBusiness, withRole } from "./support/setup";
import { addDays } from "@/lib/dates";
import type { ImportRow } from "@/lib/import";
import { createCheques, listCheques, openBounces, takeStep } from "@/server/cheques";
import { listHistory } from "@/server/history";
import { checkImport, importCheques, listImports, undoImport } from "@/server/import";
import type { Member } from "@/server/member";
import { listNames } from "@/server/people";

let owner: Member;
let number = 0;

beforeAll(async () => {
  owner = await newBusiness();
});

const row = (changes: Partial<ImportRow> = {}): ImportRow => ({
  direction: "received", chequeNo: String(700_000 + ++number), personName: "Noor Cloth House", bank: "HBL", chequeDate: addDays(owner.today, 20), amount: 50_000_00,
  status: "in_hand", givenOn: null, reference: null, holdUntil: null, passedTo: null, depositedOn: null, clearedOn: null, bouncedOn: null, settledOn: null,
  phone: null, note: null, ...changes,
});

const latest = async () => (await listImports(owner))[0]!;

describe("importing a file", () => {
  it("brings in cheques at every stage", async () => {
    const past = addDays(owner.today, -40);
    const result = await importCheques(owner, [
      row({ personName: "Karim Stores" }),
      row({ personName: "Karim Stores", chequeDate: past, status: "cleared" }),
      row({ personName: "Karim Stores", chequeDate: past, status: "bounced", passedTo: "Karim Supplier", bank: "" }),
      row({ personName: "Karim Mills", direction: "issued", status: "issued", bank: "" }),
    ], null);
    expect(result).toEqual({ saved: 4, skipped: 0 });

    const { rows } = await listCheques(owner, { search: "Karim" });
    expect(rows.map((cheque) => cheque.status).sort()).toEqual(["bounced", "cleared", "in_hand", "issued"]);
    expect(rows.find((cheque) => cheque.status === "cleared")!.accountId).toBeTruthy();
    const bounced = (await openBounces(owner)).owedToUs.find((cheque) => cheque.personName === "Karim Stores")!;
    expect(bounced).toMatchObject({ passedToName: "Karim Supplier", supplierClaim: "open", depositedOn: null });

    const { groups } = await listHistory(owner, { page: 1, subject: "cheque" });
    expect(groups[0]).toMatchObject({ count: 4, row: { action: "import" } });
  });

  it("leaves out what is there already, however the bank is written", async () => {
    await createCheques(owner, [{ ...row({ chequeNo: "0088112" }), givenOn: owner.today }]);
    const rows = [row({ chequeNo: "88112", bank: "Habib Bank" }), row({ chequeNo: "88113" }), row({ chequeNo: "88113" })];
    expect(await checkImport(owner, rows, null)).toEqual([0, 2]);
    expect(await importCheques(owner, rows, null)).toEqual({ saved: 1, skipped: 2 });
    expect(await importCheques(owner, rows, null)).toEqual({ saved: 0, skipped: 3 });
  });

  it("works the lines out again instead of trusting the browser", async () => {
    await expect(importCheques(owner, [row(), row({ status: "cleared" })], null)).rejects.toThrow("has not come yet");
    await expect(importCheques(owner, [row({ direction: "issued" })], null)).rejects.toThrow("cannot be \u201cin hand\u201d");
    await expect(importCheques(await withRole(owner, "viewer"), [row()], null)).rejects.toThrow();
    await withRole(owner, "owner");
  });
});

describe("taking an import back", () => {
  it("removes the cheques and the names that came with them", async () => {
    await importCheques(owner, [row({ personName: "Wrong File One" }), row({ personName: "Noor Cloth House" })], null);
    const batch = await latest();
    expect(batch).toMatchObject({ total: 2, untouched: 2, by: owner.user.name });
    expect(await undoImport(owner, batch.batchId)).toEqual({ removed: 2, kept: 0 });

    const names = (await listNames(owner)).map((person) => person.name);
    expect(names).not.toContain("Wrong File One");
    expect(names).toContain("Noor Cloth House");
    expect((await latest()).batchId).not.toBe(batch.batchId);
    await expect(undoImport(owner, batch.batchId)).rejects.toThrow("already been taken back");
    const { groups } = await listHistory(owner, { page: 1, subject: "business" });
    expect(groups[0]!.row).toMatchObject({ action: "import_undo", changes: [{ from: 2 }] });
  });

  it("keeps cheques that have moved on since", async () => {
    await importCheques(owner, [row({ personName: "Half Used" }), row({ personName: "Half Used" })], null);
    const batch = await latest();
    const { rows } = await listCheques(owner, { search: "Half Used" });
    await takeStep(owner, rows[0]!.id, { type: "hold", until: addDays(rows[0]!.chequeDate, 5) }, 1);
    expect(await undoImport(owner, batch.batchId)).toEqual({ removed: 1, kept: 1 });
    expect((await listCheques(owner, { search: "Half Used" })).total).toBe(1);
    expect(await latest()).toMatchObject({ batchId: batch.batchId, total: 1, untouched: 0 });
  });

  it("is for whoever imported it, or an owner", async () => {
    await importCheques(owner, [row()], null);
    const { batchId } = await latest();
    const colleague: Member = { ...owner, role: "staff", user: { ...owner.user, id: "someone-else" } };
    await expect(undoImport(colleague, batchId)).rejects.toThrow("Only an owner");
    expect(await undoImport({ ...owner, role: "staff" }, batchId)).toMatchObject({ removed: 1 });
  });
});
