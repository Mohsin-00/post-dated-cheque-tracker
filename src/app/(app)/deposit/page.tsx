import type { Metadata } from "next";
import { DepositSlip } from "@/components/deposit-slip";
import { dueDate } from "@/lib/cheque";
import { isIsoDate } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { readToday, readyToDeposit } from "@/server/cheques";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Deposit list" };

export default async function DepositPage({ searchParams }: { searchParams: Promise<{ day?: string; account?: string }> }) {
  const member = await requireMember();
  const search = await searchParams;
  const day = isIsoDate(search.day) && search.day >= member.today ? search.day : (await readToday(member)).depositDay;
  const [rows, all] = await Promise.all([readyToDeposit(member, day), listAccounts(member)]);
  const accounts = all.map(({ id, name, bank, lastDigits }) => ({ id, name, bank, lastDigits }));
  const main = all.find((account) => account.isMain) ?? all[0]!;
  return (
    <div className="page">
      <DepositSlip
        key={day}
        day={day} accounts={accounts} account={accounts.find((account) => account.id === (search.account ?? main.id)) ?? accounts[0]!}
        writable={can(member.role, "cheques.write")}
        rows={rows.map((cheque) => ({
          id: cheque.id, chequeNo: cheque.chequeNo, bank: cheque.bank, personName: cheque.personName, amount: cheque.amount,
          chequeDate: cheque.chequeDate, due: dueDate(cheque),
        }))}
      />
    </div>
  );
}
