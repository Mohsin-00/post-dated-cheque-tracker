import Link from "next/link";
import { dueDate } from "@/lib/cheque";
import { formatDate, type IsoDate } from "@/lib/dates";
import { formatNumber, type MoneyStyle } from "@/lib/money";
import type { ChequeRow } from "@/server/cheques";
import { StatusMark } from "./status";

/** The register: one line per cheque, money in and money out in their own columns. */
export function ChequeTable({ rows, money, bankDay, showName = true }: { rows: ChequeRow[]; money: MoneyStyle; bankDay?: IsoDate; showName?: boolean }) {
  return (
    <table className="ledger folds">
      <thead>
        <tr>
          <th>Due</th><th>Cheque</th>{showName && <th>Name</th>}<th>Bank</th><th>Status</th><th className="end">In</th><th className="end">Out</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((cheque) => {
          const due = dueDate(cheque);
          const isDue = bankDay !== undefined && cheque.status === "in_hand" && due <= bankDay;
          const own = cheque.direction === "issued";
          const amount = formatNumber(cheque.amount, money);
          const href = `/cheques/${cheque.id}`;
          return (
            <tr key={cheque.id}>
              <td className="nowrap hide-small">
                <span className={isDue ? "due-now" : undefined}>{formatDate(due)}</span>
                {due !== cheque.chequeDate && <span className="sub">dated {formatDate(cheque.chequeDate)}</span>}
              </td>
              <td className="num hide-small"><Link href={href}>{cheque.chequeNo}</Link></td>
              <td className={showName ? "c-name" : "c-name only-small"}>
                <Link href={href} className="opens">{showName ? cheque.personName : cheque.chequeNo}</Link>
                {cheque.passedToName && <span className="sub hide-small">passed on to {cheque.passedToName}</span>}
              </td>
              <td className="hide-small">{cheque.bank}</td>
              <td className="c-side"><StatusMark status={cheque.status} /></td>
              <td className="end num hide-small">{own ? "" : amount}</td>
              <td className="end num hide-small">{own ? amount : ""}</td>
              <td className="c-amount num only-small">{own ? "\u2212" : ""}{amount}</td>
              <td className="c-more only-small"><span className={isDue ? "due-now" : undefined}>{formatDate(due)}</span>, no. {cheque.chequeNo}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
