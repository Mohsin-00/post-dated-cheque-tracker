"use client";

import { useState, type ReactNode } from "react";
import { checkCover } from "@/lib/cover";
import { formatDay, formatDayMonth } from "@/lib/dates";
import { EXAMPLE_TICKED, type FrontExample } from "@/lib/front-example";
import { BalanceChart, type Movement } from "./balance-chart";
import { useRegister } from "./money";

const THESE = ["", "this cheque", "these two cheques", "these three cheques", "all four cheques"];

/** The headline asks the question, the boxes below it change the question, and the answer is worked out for real. */
export function FrontCheck({ example, children }: { example: FrontExample; children: ReactNode }) {
  const { today, money } = useRegister();
  const { balance, held, written, lines } = example;
  const [bounced, setBounced] = useState<ReadonlySet<string>>(() => new Set(EXAMPLE_TICKED));
  const situation = { today, balance, overdraft: 0, lines };
  const base = checkCover(situation);
  const now = checkCover(situation, bounced);
  const count = bounced.size;
  const names = new Map([...held, ...written].map((cheque) => [cheque.id, cheque.name]));

  function toggle(id: string) {
    const next = new Set(bounced);
    if (!next.delete(id)) next.add(id);
    setBounced(next);
  }

  const movements = (day: string): Movement[] =>
    lines
      .filter((line) => line.day === day && !bounced.has(line.id))
      .map((line) => ({ text: names.get(line.id)!, amount: line.amount, out: line.kind === "own" }));

  const unpaid = now.unpaid.map((id) => names.get(id)!);

  return (
    <>
      <h1>
        {count === 0 ? <>If <mark>every cheque</mark> clears,</> : <>If <mark>{THESE[count]}</mark> {count === 1 ? "bounces" : "bounce"},</>}
        <br />
        {" "}can I still cover my own?
      </h1>
      {children}

      <div className="try">
        <div className="try-stub">
          <div className="try-line strong"><span>In the bank today</span><span className="num">{money(balance)}</span></div>
          <fieldset>
            <legend>Cheques you are holding <span>Tick any that worry you</span></legend>
            <div className="risk-list">
              {held.map((cheque) => (
                <label key={cheque.id} className="risk">
                  <input type="checkbox" checked={bounced.has(cheque.id)} onChange={() => toggle(cheque.id)} />
                  <span>{cheque.name} <span className="soft nowrap">{formatDayMonth(cheque.date)}</span></span>
                  <span className="amount num">{money(cheque.amount)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="try-own">
            <h2>Cheques you have written</h2>
            {written.map((cheque) => (
              <div key={cheque.id} className="try-line">
                <span>{cheque.name} <span className="soft nowrap">{formatDayMonth(cheque.date)}</span></span>
                <span className="num">{money(cheque.amount)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="try-answer">
          <div className={`answer ${now.covered ? "" : "is-short"}`} role="status">
            <strong className="yes-no">{now.covered ? "Yes" : "No"}</strong>
            <p>
              {now.covered ? (
                <>On your tightest day, {formatDay(now.tightest!.day, today)}, there would still be <b>{money(now.tightest!.balance)}</b> in the account.</>
              ) : (
                <>You would be <b>{money(now.shortBy)} short</b> on {formatDay(now.firstShortDay!, today)}, and the bank would send back your cheque to {unpaid.join(" and ")}.</>
              )}
            </p>
          </div>
          <BalanceChart
            days={now.days} compare={count > 0 ? base.days : undefined} start={balance} floor={0} tightest={now.tightest} movements={movements}
            label="Money in the bank over the next weeks. Use the left and right arrow keys to move through the days."
          />
          <p className="legend">
            {count > 0 ? (
              <>
                <span><i />Your balance, day by day</span>
                <span><i className="context" />If every cheque clears</span>
              </>
            ) : <span><i />Your balance, day by day</span>}
          </p>
        </div>
      </div>
    </>
  );
}
