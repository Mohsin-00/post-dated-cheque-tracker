import type { Metadata } from "next";
import Link from "next/link";
import { ChequeTable } from "@/components/cheque-table";
import { nextBankingDay } from "@/lib/calendar";
import { STATUS_LABEL, STATUSES, STATUSES_FOR } from "@/lib/cheque";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listCheques, PAGE_SIZE } from "@/server/cheques";
import { readFilter, type Search } from "@/server/filters";
import { getPerson } from "@/server/people";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Cheques" };

function link(search: Search, changes: Search): string {
  const values = Object.entries({ ...search, ...changes }).filter(([, value]) => value) as [string, string][];
  const query = new URLSearchParams(values).toString();
  return query ? `/cheques?${query}` : "/cheques";
}

export default async function ChequesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const member = await requireMember();
  const search = await searchParams;
  const filter = readFilter(search);
  const page = Math.max(1, Math.floor(Number(search.page)) || 1);
  const [{ rows, total, amount }, person] = await Promise.all([
    listCheques(member, filter, page), filter.personId ? getPerson(member, filter.personId) : null,
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const narrowed = Boolean(filter.search || filter.from || filter.to || filter.direction || (filter.status && filter.status !== "open"));
  const isEmpty = total === 0 && (await listCheques(member, {})).total === 0;
  const statuses = filter.direction ? STATUSES_FOR[filter.direction] : STATUSES;
  const exportQuery = link({ ...search, page: undefined }, {}).replace("/cheques", "");

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{person ? `Cheques, ${person.name}` : "Cheques"}</h1>
          {person && <p className="lead"><Link href="/cheques">Show everyone&rsquo;s</Link></p>}
        </div>
        {total > 0 && (
          <div className="row">
            <a className="button small" href={`/api/export/xlsx${exportQuery}`} download>Excel</a>
            <a className="button small" href={`/api/export/pdf${exportQuery}`} download>PDF</a>
            <a className="button small" href={`/api/export/csv${exportQuery}`} download>CSV</a>
          </div>
        )}
      </header>

      <form className="filters" action="/cheques">
        <nav className="choice" aria-label="Whose cheques">
          <Link href={link(search, { type: undefined, status: undefined, page: undefined })} aria-current={filter.direction ? undefined : "true"}>All</Link>
          <Link href={link(search, { type: "received", status: undefined, page: undefined })} aria-current={filter.direction === "received" ? "true" : undefined}>From customers</Link>
          <Link href={link(search, { type: "issued", status: undefined, page: undefined })} aria-current={filter.direction === "issued" ? "true" : undefined}>Our own</Link>
        </nav>
        {filter.direction && <input type="hidden" name="type" value={filter.direction} />}
        {person && <input type="hidden" name="person" value={person.id} />}
        <div className="field grow">
          <label htmlFor="q">Find</label>
          <input id="q" className="input" type="search" name="q" defaultValue={search.q} placeholder="Number, name, bank or amount" />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" className="input" name="status" defaultValue={filter.status ?? "all"} key={filter.status ?? "all"}>
            <option value="open">Still open</option>
            <option value="all">All cheques</option>
            {statuses.map((status) => <option key={status} value={status}>{STATUS_LABEL[status]}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">Due from</label>
          <input id="from" className="input" type="date" name="from" defaultValue={filter.from} />
        </div>
        <div className="field">
          <label htmlFor="to">Due until</label>
          <input id="to" className="input" type="date" name="to" defaultValue={filter.to} />
        </div>
        <button type="submit" className="button">Show</button>
      </form>

      {rows.length === 0 ? (
        <div className="empty">
          <h2>{isEmpty ? "No cheques yet" : narrowed ? "No cheque matches" : "Nothing is open"}</h2>
          <p className="soft">
            {isEmpty
              ? "Add the cheques you are holding and the ones you have written. You can type them in or bring in an Excel file."
              : narrowed
                ? "Try part of the number, or look through all cheques."
                : "Every cheque in the register has cleared or been dealt with."}
          </p>
          {!isEmpty ? (
            <Link href="/cheques?status=all">Show all cheques</Link>
          ) : (
            can(member.role, "cheques.write") && (
              <div className="row">
                <Link href="/cheques/new" className="button primary">Add a cheque</Link>
                <Link href="/import" className="button">Import from Excel</Link>
              </div>
            )
          )}
        </div>
      ) : (
        <>
          <ChequeTable rows={rows} money={member.money} bankDay={nextBankingDay(member.today, member.calendar)} />
          <footer className="table-foot">
            <span>
              {total} {filter.status === "open" ? "open " : ""}{total === 1 ? "cheque" : "cheques"}
              {filter.direction ? `, ${formatMoney(amount, member.money)} in all` : ""}
              {". "}
              <Link href={link(search, { sort: filter.newestFirst ? undefined : "newest", page: undefined })}>
                {filter.newestFirst ? "Show oldest first" : "Show latest first"}
              </Link>
            </span>
            {pages > 1 && (
              <nav className="pager" aria-label="Pages">
                {page > 1 && <Link href={link(search, { page: String(page - 1) })}>Earlier page</Link>}
                <span>Page {page} of {pages}</span>
                {page < pages && <Link href={link(search, { page: String(page + 1) })}>Next page</Link>}
              </nav>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
