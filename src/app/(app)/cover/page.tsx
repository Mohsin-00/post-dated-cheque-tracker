import type { Metadata } from "next";
import Link from "next/link";
import { BalanceButton } from "@/components/balance";
import { CoverCheck } from "@/components/cover-check";
import { checkCover, findWeakSpots } from "@/lib/cover";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { lookAhead } from "@/server/cheques";
import { listPeople } from "@/server/people";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Cover check" };

export default async function CoverPage({ searchParams }: { searchParams: Promise<{ account?: string; bounce?: string }> }) {
  const member = await requireMember();
  const search = await searchParams;
  const all = await listAccounts(member);
  const chosen = all.find((account) => account.id === search.account);
  const [outlook, people] = await Promise.all([lookAhead(member, chosen?.id), listPeople(member)]);
  const balance = outlook.accounts.reduce((sum, account) => sum + account.balanceNow, 0);
  const overdraft = outlook.accounts.reduce((sum, account) => sum + account.overdraft, 0);
  const situation = { today: member.today, balance, overdraft, lines: outlook.lines };
  const records = Object.fromEntries(people.map((person) => [person.id, { bounced: person.record.bounced, finished: person.record.finished }]));
  const owner = new Map(outlook.cheques.map((cheque) => [cheque.id, cheque.personId]));
  const risk = (id: string) => {
    const { bounced, finished } = records[owner.get(id)!]!;
    return finished > 0 ? bounced / finished : 0;
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>If these cheques bounce, can I still cover my own?</h1>
          <p className="lead">
            Counted from {formatMoney(balance, member.money)} in {chosen ? chosen.name : all.length > 1 ? "all your accounts" : "the bank"} today
            {overdraft > 0 && `, with an overdraft of ${formatMoney(overdraft, member.money)}`}.
          </p>
        </div>
        <div className="row">
          {all.length > 1 && (
            <nav className="choice" aria-label="Account">
              <Link href="/cover" aria-current={chosen ? undefined : "true"}>All accounts</Link>
              {all.map((account) => (
                <Link key={account.id} href={`/cover?account=${account.id}`} aria-current={account.id === chosen?.id ? "true" : undefined}>{account.name}</Link>
              ))}
            </nav>
          )}
          {can(member.role, "balance.write") && (
            <BalanceButton label="Update balance" className="button" accounts={outlook.accounts.map(({ id, name, balanceNow }) => ({ id, name, balanceNow }))} />
          )}
        </div>
      </header>
      {outlook.cheques.length === 0 ? (
        <div className="empty">
          <h2>Nothing to check yet</h2>
          <p className="soft">Add the cheques you are holding and the ones you have written, and the answer appears here.</p>
          <Link href="/cheques/new" className="button primary">Add a cheque</Link>
        </div>
      ) : (
        <CoverCheck
          key={chosen?.id ?? "all"}
          balance={balance} overdraft={overdraft} lines={outlook.lines} cheques={outlook.cheques}
          records={records}
          phones={Object.fromEntries(people.map((person) => [person.id, person.phone]))}
          weak={checkCover(situation).covered ? findWeakSpots(situation, 4, risk) : null}
          ticked={search.bounce?.split(",") ?? []}
        />
      )}
    </div>
  );
}
