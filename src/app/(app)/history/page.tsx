import type { Metadata } from "next";
import Link from "next/link";
import { HistoryTable } from "@/components/history-list";
import type { HistorySubject } from "@/server/db/schema";
import { listHistory } from "@/server/history";
import { requireMember } from "@/server/session";
import { listTeam } from "@/server/team";

export const metadata: Metadata = { title: "History" };

const SUBJECTS: [HistorySubject, string][] = [
  ["cheque", "Cheques"], ["person", "Customers and suppliers"], ["account", "Bank accounts"], ["team", "Team"], ["business", "Settings"],
];

export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ who?: string; what?: string; page?: string }> }) {
  const member = await requireMember();
  const { who, what, page: pageText } = await searchParams;
  const page = Math.max(1, Math.floor(Number(pageText)) || 1);
  const subject = SUBJECTS.find(([key]) => key === what)?.[0];
  const [{ groups, hasMore }, team] = await Promise.all([listHistory(member, { userId: who || undefined, subject, page }), listTeam(member)]);
  const link = (to: number) => `/history?${new URLSearchParams({ ...(who && { who }), ...(subject && { what: subject }), page: String(to) })}`;
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>History</h1>
          <p className="lead">Who changed what, and when. Nobody can edit or delete these lines, not even an owner.</p>
        </div>
      </header>
      <form className="filters" action="/history">
        <div className="field">
          <label htmlFor="who">Who</label>
          <select id="who" name="who" className="input" defaultValue={who ?? ""}>
            <option value="">Everyone</option>
            {team.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="what">What</label>
          <select id="what" name="what" className="input" defaultValue={subject ?? ""}>
            <option value="">Everything</option>
            {SUBJECTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <button type="submit" className="button">Show</button>
      </form>
      {groups.length === 0 ? (
        <p className="empty soft">Nothing here{who || subject ? " for that choice" : " yet"}.</p>
      ) : (
        <>
          <HistoryTable groups={groups} money={member.money} timeZone={member.business.timeZone} />
          {(page > 1 || hasMore) && (
            <footer className="table-foot">
              <nav className="pager" aria-label="Pages">
                {page > 1 && <Link href={link(page - 1)}>Newer</Link>}
                {hasMore && <Link href={link(page + 1)}>Older</Link>}
              </nav>
            </footer>
          )}
        </>
      )}
    </div>
  );
}
