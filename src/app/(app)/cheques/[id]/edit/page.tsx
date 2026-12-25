import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChequeForm } from "@/components/cheque-form";
import { ViewerNote } from "@/components/entry-nav";
import { toInputValue } from "@/lib/money";
import { can } from "@/lib/permissions";
import { getCheque } from "@/server/cheques";
import { entryOptions } from "@/server/entry";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Change a cheque" };

export default async function EditChequePage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requireMember();
  const { id } = await params;
  const cheque = await getCheque(member, id);
  if (!cheque) notFound();
  return (
    <div className="page entry-page">
      <Link href={`/cheques/${id}`} className="crumb">Back to the cheque</Link>
      <header className="page-head"><h1>Change cheque {cheque.chequeNo}</h1></header>
      {can(member.role, "cheques.write") ? (
        <ChequeForm
          options={await entryOptions(member)} edit={{ id, version: cheque.version }}
          initial={{
            direction: cheque.direction, personName: cheque.personName, phone: cheque.personPhone ?? "", bank: cheque.bank,
            accountId: cheque.accountId ?? "", chequeNo: cheque.chequeNo, amount: toInputValue(cheque.amount, member.money.currency),
            chequeDate: cheque.chequeDate, givenOn: cheque.givenOn, reference: cheque.reference ?? "", note: cheque.note ?? "",
          }}
        />
      ) : (
        <ViewerNote />
      )}
    </div>
  );
}
