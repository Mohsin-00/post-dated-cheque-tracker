"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { dueDate } from "@/lib/cheque";
import { checkCover, findDelay, type CoverLine, type WeakSpots } from "@/lib/cover";
import { formatDate, formatDay, formatDayMonth } from "@/lib/dates";
import { waitMessage } from "@/lib/messages";
import type { AheadCheque } from "@/server/cheques";
import { BalanceChart, type Movement } from "./balance-chart";
import { useRegister } from "./money";
import { ShareButton } from "./share";

export interface CoverCheckProps {
  balance: number;
  overdraft: number;
  lines: CoverLine[];
  cheques: AheadCheque[];
  /** How often each customer's cheques have bounced so far. */
  records: Record<string, { bounced: number; finished: number }>;
  phones: Record<string, string | null>;
  /** Null when we are short even if everything clears. */
  weak: WeakSpots | null;
  ticked: string[];
}

/** The whole answer is worked out here in the browser, so it changes the moment a box is ticked. */
export function CoverCheck({ balance, overdraft, lines, cheques, records, phones, weak, ticked }: CoverCheckProps) {
  const { today, calendar, money, businessName, style } = useRegister();
  const byId = useMemo(() => new Map(cheques.map((cheque) => [cheque.id, cheque])), [cheques]);
  const risky = lines.filter((line) => line.kind === "incoming" || line.kind === "passed_on");
  const [bounced, setBounced] = useState<ReadonlySet<string>>(() => new Set(ticked.filter((id) => risky.some((line) => line.id === id))));

  const situation = useMemo(() => ({ today, balance, overdraft, lines }), [today, balance, overdraft, lines]);
  const base = useMemo(() => checkCover(situation), [situation]);
  const now = useMemo(() => checkCover(situation, bounced), [situation, bounced]);
  const delay = useMemo(() => findDelay(situation, calendar, bounced), [situation, calendar, bounced]);

  function choose(ids: Iterable<string>) {
    const next = new Set(ids);
    setBounced(next);
    // Kept in the address, so going to a cheque and back does not lose the ticks.
    const url = new URL(window.location.href);
    if (next.size > 0) url.searchParams.set("bounce", [...next].join(","));
    else url.searchParams.delete("bounce");
    window.history.replaceState(null, "", url);
  }
  function toggle(id: string) {
    const next = new Set(bounced);
    if (!next.delete(id)) next.add(id);
    choose(next);
  }

  const nameOf = (id: string) => byId.get(id)!.personName;
  const lost = risky.filter((line) => bounced.has(line.id)).reduce((sum, line) => sum + line.amount, 0);
  const suspects = risky.filter((line) => (records[byId.get(line.id)!.personId]?.bounced ?? 0) > 0).map((line) => line.id);
  const largest = [...risky].sort((a, b) => b.amount - a.amount).slice(0, 2).map((line) => line.id);

  const movements = (day: string): Movement[] =>
    lines
      .filter((line) => line.day === day && (line.kind === "passed_on" ? bounced.has(line.id) : !(line.kind === "incoming" && bounced.has(line.id))))
      .map((line) => {
        const cheque = byId.get(line.id.replace("owed:", ""))!;
        const toSupplier = line.kind === "owed" || line.kind === "passed_on";
        return { text: toSupplier ? cheque.passedToName! : cheque.personName, amount: line.amount, out: line.kind !== "incoming" };
      })
      .sort((a, b) => Number(b.out) - Number(a.out) || b.amount - a.amount);

  const delayed = delay && byId.get(delay.id)!;
  const unpaid = now.unpaid.map((id) => byId.get(id.replace("owed:", ""))!);
  const some = bounced.size > 0;
  const without = bounced.size === 1 ? `Without ${whose(nameOf([...bounced][0]!))} cheque` : `Without these ${bounced.size} cheques`;

  return (
    <div className="cover">
      <section className="cover-pick">
        {weak && risky.length > 0 && (
          <WeakSpotList
            weak={weak} choose={choose} chosen={bounced}
            describe={(id) => {
              const cheque = byId.get(id)!;
              return `${cheque.personName}, ${formatDayMonth(dueDate(cheque)).replace(" ", "\u00a0")}`;
            }}
          />
        )}

        <div className="section-head">
          <h2>Tick the ones that might bounce</h2>
          {some && <button type="button" className="text-button" onClick={() => choose([])}>Untick all</button>}
        </div>
        {risky.length === 0 ? (
          <p className="soft">You are not waiting for any customer&rsquo;s cheque.</p>
        ) : (
          <>
            {risky.length > 2 && (
              <div className="quick">
                {suspects.length > 0 && suspects.length < risky.length && (
                  <button type="button" className="button small" onClick={() => choose(suspects)}>Everyone who has bounced before</button>
                )}
                <button type="button" className="button small" onClick={() => choose(largest)}>The two largest</button>
              </div>
            )}
            <div className="risk-list">
              {risky.map((line) => {
                const cheque = byId.get(line.id)!;
                const record = records[cheque.personId];
                return (
                  <label key={line.id} className="risk">
                    <input type="checkbox" checked={bounced.has(line.id)} onChange={() => toggle(line.id)} />
                    <span>{cheque.personName}</span>
                    <span className="amount num">{money(line.amount)}</span>
                    <span className="sub">
                      {cheque.chequeNo}, {formatDate(dueDate(cheque))}
                      {cheque.passedToName && <><br />Passed on. If it bounces, you pay {cheque.passedToName}.</>}
                    </span>
                    <span className="sub end">{record && record.bounced > 0 && <span className="short">{record.bounced} of {record.finished} bounced</span>}</span>
                  </label>
                );
              })}
            </div>
          </>
        )}
      </section>

      <section className="cover-answer">
        <div className={`answer ${now.covered ? "" : "is-short"}`} role="status">
          <strong className="yes-no">{now.covered ? "Yes" : "No"}</strong>
          <p>
            {now.covered && now.tightest && (
              <>{some ? `${without}, ${money(lost)} in all, your` : "As long as every cheque clears. Your"} tightest day is {formatDay(now.tightest.day, today)}, with {money(now.tightest.balance + overdraft)} {overdraft > 0 ? "still to use" : "left"}.</>
            )}
            {now.covered && !now.tightest && "You have no cheques of your own to cover."}
            {!now.covered && (
              <>{some ? `${without} you` : "Not even if every cheque clears. You"} would be <b>{money(now.shortBy)} short</b>, starting {formatDay(now.firstShortDay!, today)}.</>
            )}
          </p>
          {unpaid.length > 0 && (
            <p className="victims">
              The bank would send back your {unpaid.length === 1 ? "cheque" : "cheques"} to {listNames([...new Set(unpaid.map((cheque) => (cheque.direction === "issued" ? cheque.personName : cheque.passedToName!)))])}.
            </p>
          )}
          {!now.covered && <a href="#fix" className="to-fix">What would fix it?</a>}
        </div>

        {!now.covered && (
          <div className="fixes" id="fix">
            <h2>What would fix it</h2>
            <ul>
              <li>
                <span>Put {money(now.shortBy)} into the account before {formatDay(now.firstShortDay!, today)}.</span>
              </li>
              {delayed && (
                <li>
                  <span>
                    Ask {delayed.personName} to wait with <Link href={`/cheques/${delayed.id}`}>your cheque {delayed.chequeNo}</Link> until {formatDay(delay.until, today)}. By then enough has come in.
                  </span>
                  <ShareButton
                    name={delayed.personName} phone={phones[delayed.personId]}
                    message={waitMessage({ ...delayed, bouncedOn: null, bounceReason: null, supplierClaim: "none" }, delayed.personName, delay.until, { businessName, money: style })}
                  >
                    Ask them
                  </ShareButton>
                </li>
              )}
            </ul>
          </div>
        )}

        <div className="chart-block">
          <div className="section-head">
            <h2>Money in the bank, day by day</h2>
            {some && (
              <p className="legend">
                <span><i />If these bounce</span>
                <span><i className="context" />If all clear</span>
              </p>
            )}
          </div>
          <BalanceChart days={now.days} compare={some ? base.days : undefined} start={balance} floor={-overdraft} tightest={now.tightest} movements={movements} />
          <details className="as-table">
            <summary>Show the days as a table</summary>
            <div className="scroll-x">
              <table className="ledger">
                <thead><tr><th>Day</th><th className="end">Out</th><th className="end">In</th><th className="end">Lowest</th><th className="end">End of day</th></tr></thead>
                <tbody>
                  {now.days.map((day) => (
                    <tr key={day.day} className={day.lowest < -overdraft ? "is-short" : undefined}>
                      <td className="nowrap">{formatDay(day.day, today)}</td>
                      <td className="end num">{day.out > 0 ? money(day.out) : ""}</td>
                      <td className="end num">{day.in > 0 ? money(day.in) : ""}</td>
                      <td className="end num">{money(day.lowest)}</td>
                      <td className="end num">{money(day.end)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      </section>
    </div>
  );
}

/** Karim Stores' cheque, Hamza's cheque */
const whose = (name: string) => `${name}\u2019${/s$/i.test(name) ? "" : "s"}`;

function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The cheques we cannot afford to lose, found by trying every one and every pair. */
function WeakSpotList({ weak, describe, choose, chosen }: { weak: WeakSpots; describe: (id: string) => string; choose: (ids: string[]) => void; chosen: ReadonlySet<string> }) {
  const { alone, pairs } = weak;
  const groups = alone.length > 0 ? alone.slice(0, 5).map((id) => [id]) : pairs;
  const isChosen = (ids: string[]) => chosen.size === ids.length && ids.every((id) => chosen.has(id));
  return (
    <div className="weak">
      <p>
        {alone.length > 0
          ? alone.length === 1 ? "One cheque would leave you short if it bounces:" : `Any one of these ${alone.length} would leave you short if it bounces:`
          : pairs.length > 0
            ? "Any one cheque can bounce and you are still covered. These would leave you short together:"
            : "Any one of these can bounce, or any two, and you are still covered."}
      </p>
      {groups.length > 0 && (
        <ul>
          {groups.map((ids) => (
            <li key={ids.join()}>
              <button type="button" aria-pressed={isChosen(ids)} onClick={() => choose(isChosen(ids) ? [] : ids)}>{ids.map(describe).join(" and ")}</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
