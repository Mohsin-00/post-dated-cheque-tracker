import type { Metadata } from "next";
import Link from "next/link";
import { Debts, Trail } from "@/components/bounce";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { readBounces } from "@/server/cheques";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Bounced cheques" };

export default async function BouncedPage() {
  const member = await requireMember();
  const { business, money, today, calendar } = member;
  const [{ owedToUs, weOwe }, accounts] = await Promise.all([readBounces(member), listAccounts(member)]);
  // One cheque can be on both sides: its customer owes us and we owe the supplier we gave it to.
  const cases = [...new Map([...owedToUs, ...weOwe].map((cheque) => [cheque.id, cheque])).values()].sort((a, b) => (a.bouncedOn! < b.bouncedOn! ? -1 : 1));
  const total = (list: typeof cases) => formatMoney(list.reduce((sum, cheque) => sum + cheque.amount, 0), money);
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Bounced cheques</h1>
          {cases.length > 0 && (
            <p className="lead">
              {owedToUs.length > 0 && <>Customers owe you {total(owedToUs)}. </>}
              {weOwe.length > 0 && <>You owe suppliers {total(weOwe)}.</>}
            </p>
          )}
        </div>
        <Link href="/cheques?status=settled">Paid after bouncing</Link>
      </header>
      {cases.length === 0 && (
        <div className="empty">
          <h2>Nothing to follow up</h2>
          <p className="soft">When a cheque comes back, open it and press Bounced. It stays on this page until everyone has been paid, including a supplier you passed it on to.</p>
        </div>
      )}
      {cases.map((cheque) => (
        <article key={cheque.id} className="case">
          <header>
            <h2><Link href={`/cheques/${cheque.id}`}>Cheque {cheque.chequeNo}</Link></h2>
            <span className="num">{formatMoney(cheque.amount, money)}</span>
          </header>
          <Trail cheque={cheque} businessName={business.name} />
          <Debts
            cheque={cheque} writable={can(member.role, "cheques.write")} context={{ businessName: business.name, money, today, calendar }}
            accounts={accounts.map(({ id, name }) => ({ id, name }))}
          />
        </article>
      ))}
    </div>
  );
}
