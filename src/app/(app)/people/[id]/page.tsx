import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deletePersonAction } from "@/app/actions/register";
import { ChequeTable } from "@/components/cheque-table";
import { ActionButton } from "@/components/form";
import { PersonButton } from "@/components/person-form";
import { RecordKey, RecordStrip } from "@/components/record";
import { ShareButton } from "@/components/share";
import { nextBankingDay } from "@/lib/calendar";
import { OPEN_STATUSES } from "@/lib/cheque";
import { statementMessage } from "@/lib/messages";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { summariseRecord } from "@/lib/record";
import { listCheques, PAGE_SIZE } from "@/server/cheques";
import { getPerson } from "@/server/people";
import { requireMember } from "@/server/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const member = await requireMember();
  const person = await getPerson(member, (await params).id);
  return { title: person?.name ?? "Not found" };
}

export default async function PersonPage({ params }: Props) {
  const member = await requireMember();
  const { id } = await params;
  const person = await getPerson(member, id);
  if (!person) notFound();
  const { money, today, calendar, business } = member;
  const { rows, total } = await listCheques(member, { personId: id, newestFirst: true });
  const received = rows.filter((cheque) => cheque.personId === id && cheque.direction === "received");
  const issued = rows.filter((cheque) => cheque.personId === id && cheque.direction === "issued");
  const passed = rows.filter((cheque) => cheque.passedToId === id);
  const record = summariseRecord(received, 24);
  const sum = (list: typeof rows) => formatMoney(list.reduce((all, cheque) => all + cheque.amount, 0), money);
  const openIn = received.filter((cheque) => OPEN_STATUSES.includes(cheque.status));
  const openOut = issued.filter((cheque) => cheque.status === "issued");
  const owed = received.filter((cheque) => cheque.status === "bounced");
  const kind = [person.isCustomer && "Customer", person.isSupplier && "supplier"].filter(Boolean).join(" and ");

  return (
    <div className="page">
      <Link href={person.isCustomer ? "/people" : "/people?type=suppliers"} className="crumb">Customers and suppliers</Link>
      <header className="page-head">
        <div>
          <h1>{person.name}</h1>
          <p className="lead">{kind.charAt(0).toUpperCase() + kind.slice(1)}{person.phone && `, ${person.phone}`}</p>
        </div>
        <div className="row">
          {received.length > 0 && (
            <>
              <ShareButton
                name={person.name} phone={person.phone} title="Send a statement on WhatsApp"
                message={statementMessage(received.toReversed(), person.name, { businessName: business.name, money, today, calendar })}
              >
                Statement
              </ShareButton>
              <a className="button small" href={`/api/export/pdf?person=${id}&status=all`} download>PDF</a>
            </>
          )}
          {can(member.role, "people.write") && <PersonButton person={person} className="button small">Change</PersonButton>}
        </div>
      </header>

      {person.note && <p className="note" style={{ marginBottom: 24 }}>{person.note}</p>}

      {person.isCustomer && (record.finished > 0 || record.open > 0) && (
        <section className="record">
          {record.finished === 0 ? (
            <p>None of their cheques has come due yet.</p>
          ) : (
            <>
              <div>
                <p className="score">{record.onTime} of {record.finished} cheques cleared on time</p>
                <p>
                  {record.late > 0 && `${record.late} late. `}
                  {record.bounced > 0 ? <span className="short">{record.bounced} bounced, {formatMoney(record.bouncedAmount, money)} in all.</span> : "None has ever bounced."}
                </p>
              </div>
              <RecordStrip recent={record.recent} large />
              <RecordKey />
            </>
          )}
        </section>
      )}

      <dl className="tally">
        {openIn.length > 0 && <div><dt>Their cheques still to clear</dt><dd>{sum(openIn)} <span className="soft">in {openIn.length}</span></dd></div>}
        {owed.length > 0 && <div><dt>They owe you for bounced cheques</dt><dd className="short">{sum(owed)}</dd></div>}
        {openOut.length > 0 && <div><dt>Your cheques they have not cashed</dt><dd>{sum(openOut)} <span className="soft">in {openOut.length}</span></dd></div>}
        {passed.length > 0 && <div><dt>Customers&rsquo; cheques you passed on to them</dt><dd>{sum(passed)} <span className="soft">in {passed.length}</span></dd></div>}
      </dl>

      <section className="section">
        <div className="section-head">
          <h2>Cheques</h2>
          {can(member.role, "cheques.write") && (
            <Link href={`/cheques/new?${new URLSearchParams({ name: person.name, ...(!person.isCustomer && { type: "issued" }) })}`}>Add a cheque</Link>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="soft">No cheques yet.</p>
        ) : (
          <>
            <ChequeTable rows={rows.slice(0, PAGE_SIZE)} money={money} bankDay={nextBankingDay(today, calendar)} showName={passed.length > 0} />
            {total > PAGE_SIZE && <p className="table-foot"><Link href={`/cheques?person=${id}&status=all&page=2`}>Show the other {total - PAGE_SIZE}</Link></p>}
          </>
        )}
      </section>

      {rows.length === 0 && can(member.role, "cheques.delete") && (
        <div className="section">
          <ActionButton
            action={deletePersonAction} values={{ id }} className="text-button danger"
            confirm={{ title: `Delete ${person.name}?`, text: "There are no cheques under this name. This cannot be undone.", yes: "Delete" }}
          >
            Delete {person.name}
          </ActionButton>
        </div>
      )}
    </div>
  );
}
