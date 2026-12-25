import Link from "next/link";
import { formatMoment } from "@/lib/dates";
import { historyDetails, historyTitle } from "@/lib/history-text";
import type { MoneyStyle } from "@/lib/money";
import type { HistoryRow } from "@/server/db/schema";

function Changes({ row, money }: { row: HistoryRow; money: MoneyStyle }) {
  const details = historyDetails(row, money);
  if (details.length === 0) return null;
  return (
    <ul className="changes">
      {details.map((detail) => (
        <li key={detail.label}>
          {detail.label}: {detail.to ? <><s>{detail.from}</s> now {detail.to}</> : detail.from}
        </li>
      ))}
    </ul>
  );
}

/** What has happened to one cheque, latest first. */
export function Timeline({ rows, money, timeZone }: { rows: HistoryRow[]; money: MoneyStyle; timeZone: string }) {
  return (
    <ol className="timeline">
      {rows.map((row) => (
        <li key={row.id}>
          <span className={row.undoneAt ? "undone" : undefined}>{historyTitle(row, money)}</span>
          <Changes row={row} money={money} />
          <div className="soft small">{row.userName}, {formatMoment(row.createdAt, timeZone)}</div>
        </li>
      ))}
    </ol>
  );
}

const HREF: Partial<Record<HistoryRow["subject"], (id: string) => string>> = {
  cheque: (id) => `/cheques/${id}`,
  person: (id) => `/people/${id}`,
};

/** The whole register's history, one line per click. */
export function HistoryTable({ groups, money, timeZone }: { groups: { row: HistoryRow; count: number }[]; money: MoneyStyle; timeZone: string }) {
  return (
    <table className="ledger folds">
      <thead><tr><th>When</th><th>Who</th><th>What</th><th>About</th></tr></thead>
      <tbody>
        {groups.map(({ row, count }) => {
          const href = row.action === "delete" ? undefined : HREF[row.subject]?.(row.subjectId);
          return (
            <tr key={row.id}>
              <td className="nowrap c-more">{formatMoment(row.createdAt, timeZone)}</td>
              <td className="nowrap c-side">{row.userName}</td>
              <td className="c-name c-wide">
                <span className={row.undoneAt ? "undone" : undefined}>{historyTitle(row, money, count)}</span>
                <Changes row={row} money={money} />
              </td>
              <td className="c-wide">
                {href ? <Link href={href}>{row.subjectLabel}</Link> : row.subjectLabel}
                {count > 1 && ` and ${count - 1} more`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
