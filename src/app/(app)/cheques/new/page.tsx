import type { Metadata } from "next";
import { ChequeForm } from "@/components/cheque-form";
import { EntryNav, ViewerNote } from "@/components/entry-nav";
import { emptyCheque } from "@/lib/entry";
import { toInputValue } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getCheque } from "@/server/cheques";
import { entryOptions } from "@/server/entry";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Add a cheque" };

export default async function NewChequePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const member = await requireMember();
  const { replaces, type, name } = await searchParams;
  const [options, old] = await Promise.all([entryOptions(member), replaces ? getCheque(member, replaces) : null]);
  const initial = emptyCheque(type === "issued" ? "issued" : "received", member.today);
  if (name) initial.personName = name;
  if (old) {
    Object.assign(initial, {
      direction: old.direction, personName: old.personName, bank: old.bank, accountId: old.accountId ?? "",
      amount: toInputValue(old.amount, member.money.currency), reference: old.reference ?? "",
    });
  }
  return (
    <div className="page entry-page">
      <header className="page-head">
        <div>
          <h1>{old ? `New cheque in place of ${old.chequeNo}` : "Add a cheque"}</h1>
          <p className="lead">Copy it across as you see it on the paper.</p>
        </div>
        {!old && <EntryNav current="one" />}
      </header>
      {can(member.role, "cheques.write") ? (
        <ChequeForm options={options} initial={initial} replaces={old ? { id: old.id, chequeNo: old.chequeNo } : undefined} />
      ) : (
        <ViewerNote />
      )}
    </div>
  );
}
