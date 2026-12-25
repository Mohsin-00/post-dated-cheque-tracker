import type { Metadata } from "next";
import Link from "next/link";
import { PersonButton } from "@/components/person-form";
import { RecordKey, RecordStrip } from "@/components/record";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listPeople, nameKey, type PersonSummary } from "@/server/people";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Customers and suppliers" };

const SORTS: Record<string, (a: PersonSummary, b: PersonSummary) => number> = {
  bounced: (a, b) => b.record.bounced / (b.record.finished || 1) - a.record.bounced / (a.record.finished || 1) || b.record.bounced - a.record.bounced,
  amount: (a, b) => b.openIn.amount + b.openOut.amount - a.openIn.amount - a.openOut.amount,
};

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ type?: string; sort?: string; q?: string }> }) {
  const member = await requireMember();
  const { type, sort, q } = await searchParams;
  const suppliers = type === "suppliers";
  const all = await listPeople(member);
  const wanted = q ? nameKey(q) : "";
  const list = all.filter((person) => (suppliers ? person.isSupplier : person.isCustomer) && person.nameKey.includes(wanted));
  const order = sort ? SORTS[sort] : undefined;
  if (order) list.sort(order);
  const { money } = member;
  const writable = can(member.role, "people.write");
  const link = (next: string | undefined) => `/people?${new URLSearchParams({ ...(suppliers && { type: "suppliers" }), ...(q && { q }), ...(next && { sort: next }) })}`;
  const heading = (label: string, key?: string) =>
    sort === key ? <span aria-current="true">{label} {key ? "\u2193" : ""}</span> : <Link href={link(key)}>{label}</Link>;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Customers and suppliers</h1>
        {writable && <PersonButton supplier={suppliers}>Add a name</PersonButton>}
      </header>
      <form className="filters" action="/people">
        <nav className="choice" aria-label="Who to show">
          <Link href="/people" aria-current={suppliers ? undefined : "true"}>Customers</Link>
          <Link href="/people?type=suppliers" aria-current={suppliers ? "true" : undefined}>Suppliers</Link>
        </nav>
        {suppliers && <input type="hidden" name="type" value="suppliers" />}
        <div className="field grow" style={{ maxWidth: 340 }}>
          <label htmlFor="q">Find</label>
          <input id="q" className="input" type="search" name="q" defaultValue={q} />
        </div>
        <button type="submit" className="button">Show</button>
      </form>

      {list.length === 0 ? (
        <div className="empty">
          <h2>{q ? "Nobody by that name" : suppliers ? "No suppliers yet" : "No customers yet"}</h2>
          <p className="soft">{q ? "Try part of the name." : "Names are added by themselves when you enter a cheque."}</p>
        </div>
      ) : suppliers ? (
        <table className="ledger folds">
          <thead><tr><th>{heading("Name")}</th><th>Phone</th><th className="end">{heading("Our cheques, not cashed yet", "amount")}</th></tr></thead>
          <tbody>
            {list.map((person) => (
              <tr key={person.id}>
                <td className="c-name"><Link href={`/people/${person.id}`} className="opens">{person.name}</Link></td>
                <td className="c-more">{person.phone}</td>
                <td className="end num c-amount">
                  {person.openOut.count > 0 ? formatMoney(person.openOut.amount, money) : <span className="soft">none</span>}
                  {person.openOut.count > 0 && <span className="sub">{person.openOut.count === 1 ? "1 cheque" : `${person.openOut.count} cheques`}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          <table className="ledger folds">
            <thead>
              <tr>
                <th>{heading("Name")}</th><th>Last cheques</th><th>On time</th><th>{heading("Bounced", "bounced")}</th><th className="end">{heading("Still to clear", "amount")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((person) => {
                const { record, openIn } = person;
                return (
                  <tr key={person.id}>
                    <td className="c-name"><Link href={`/people/${person.id}`} className="opens">{person.name}</Link></td>
                    <td className="c-more"><RecordStrip recent={record.recent} /></td>
                    <td className="hide-small">{record.finished > 0 ? `${record.onTime} of ${record.finished}` : ""}</td>
                    <td className="c-side">
                      {record.bounced > 0 ? <span className="short">{record.bounced}<span className="only-small"> bounced</span>, {formatMoney(record.bouncedAmount, money)}</span> : <span className="soft hide-small">none</span>}
                    </td>
                    <td className="end num c-amount">
                      {openIn.count > 0 ? formatMoney(openIn.amount, money) : <span className="soft">none</span>}
                      {openIn.count > 0 && <span className="sub hide-small">{openIn.count === 1 ? "1 cheque" : `${openIn.count} cheques`}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="table-foot"><RecordKey /></div>
        </>
      )}
    </div>
  );
}
