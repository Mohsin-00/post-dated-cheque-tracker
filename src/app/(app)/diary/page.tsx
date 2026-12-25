import type { Metadata } from "next";
import Link from "next/link";
import { BalanceButton } from "@/components/balance";
import { StepButton } from "@/components/steps";
import { checkCover, type CoverDay } from "@/lib/cover";
import { lastValidDay } from "@/lib/cheque";
import { bankDayWords, formatDate, formatDay, formatLongDate, type IsoDate } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/money";
import { can } from "@/lib/permissions";
import { lookAhead, readBounces, readToday, toStepCheque, type AheadCheque, type Outlook } from "@/server/cheques";
import type { Member } from "@/server/member";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Diary" };

const FIRST_DAYS = 14;

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export default async function DiaryPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const member = await requireMember();
  const { money, today } = member;
  const [outlook, list, bounces, { all }] = await Promise.all([lookAhead(member), readToday(member), readBounces(member), searchParams]);
  const balance = outlook.accounts.reduce((sum, account) => sum + account.balanceNow, 0);
  const overdraft = outlook.accounts.reduce((sum, account) => sum + account.overdraft, 0);
  const cover = checkCover({ today, balance, overdraft, lines: outlook.lines });
  const isNew = outlook.cheques.length === 0 && list.toDeposit.length === 0;

  return (
    <div className="page">
      <header className="page-head">
        <h1>{formatLongDate(today)}</h1>
        <div className="row">
          <span><span className="soft">In the bank</span> <strong className="num">{formatMoney(balance, money)}</strong></span>
          {can(member.role, "balance.write") && (
            <BalanceButton accounts={outlook.accounts.map(({ id, name, balanceNow }) => ({ id, name, balanceNow }))} />
          )}
        </div>
      </header>

      {isNew ? (
        <Beginning member={member} hasBalance={balance !== 0} accounts={outlook.accounts.map(({ id, name, balanceNow }) => ({ id, name, balanceNow }))} />
      ) : (
        <>
          <Verdict cover={cover} member={member} own={outlook.lines.filter((line) => line.kind === "own" || line.kind === "owed").length} />
          <div className="diary">
            <aside className="todo-side">
              <Todo member={member} list={list} bounces={bounces} accounts={outlook.accounts.map(({ id, name }) => ({ id, name }))} />
            </aside>
            <section>
              <div className="section-head"><h2>What is ahead</h2></div>
              <Ahead outlook={outlook} days={cover.days} member={member} showAll={all === "1"} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Verdict({ cover, member, own }: { cover: ReturnType<typeof checkCover>; member: Member; own: number }) {
  const { money, today } = member;
  if (!cover.tightest) {
    return <div className="verdict"><div><strong>You have no cheques of your own to cover.</strong></div><Link className="button" href="/cover">Cover check</Link></div>;
  }
  const { day, balance } = cover.tightest;
  return (
    <div className={`verdict ${cover.covered ? "" : "is-short"}`}>
      <div>
        <strong>{cover.covered ? `You can cover ${own === 1 ? "your cheque" : `all ${own} of your cheques`}.` : `You will be ${formatMoney(cover.shortBy, money)} short.`}</strong>
        <p>
          {cover.covered
            ? `The tightest day is ${formatDay(day, today)}, with ${formatMoney(balance, money)} left. This counts on every customer's cheque clearing.`
            : `The first day you run short is ${formatDay(cover.firstShortDay!, today)}, even if every customer's cheque clears.`}
        </p>
      </div>
      <Link className="button primary" href="/cover">{cover.covered ? "What if some bounce?" : "See what would help"}</Link>
    </div>
  );
}

function Todo({ member, list, bounces, accounts }: {
  member: Member;
  list: Awaited<ReturnType<typeof readToday>>;
  bounces: Awaited<ReturnType<typeof readBounces>>;
  accounts: { id: string; name: string }[];
}) {
  const { money, today } = member;
  const writable = can(member.role, "cheques.write");
  const total = list.toDeposit.reduce((sum, cheque) => sum + cheque.amount, 0);
  const owedToUs = bounces.owedToUs.reduce((sum, cheque) => sum + cheque.amount, 0);
  const weOwe = bounces.weOwe.reduce((sum, cheque) => sum + cheque.amount, 0);
  const bounced = new Set([...bounces.owedToUs, ...bounces.weOwe].map((cheque) => cheque.id)).size;
  const quiet = list.toDeposit.length === 0 && list.unanswered.length === 0 && list.goingStale.length === 0 && bounced === 0;

  return (
    <div>
      <div className="section-head"><h2>To do</h2></div>
      {quiet && <p className="soft">Nothing today. The next cheque is on the list beside this.</p>}
      <div className="todo">
        {list.toDeposit.length > 0 && (
          <div className="todo-item">
            <h3><span className="due-now">Deposit {plural(list.toDeposit.length, "cheque")} {bankDayWords(list.depositDay, today)}</span></h3>
            <p>{formatMoney(total, money)}{list.depositDay !== today && ` for ${formatDay(list.depositDay, today)}`}.</p>
            <Link href="/deposit" className="button small">Open the deposit list</Link>
            {list.dueNext.length > 0 && (
              <p className="soft">
                <Link href={`/deposit?day=${list.nextDay}`}>{list.dueNext.length} more</Link> {bankDayWords(list.nextDay, today)}, {formatMoney(list.dueNext.reduce((sum, cheque) => sum + cheque.amount, 0), money)}.
              </p>
            )}
          </div>
        )}
        {list.unanswered.length > 0 && (
          <div className="todo-item">
            <h3>Did {list.unanswered.length === 1 ? "this" : "these"} clear?</h3>
            <ul className="answers">
              {list.unanswered.slice(0, 5).map((cheque) => (
                <li key={cheque.id}>
                  <Link href={`/cheques/${cheque.id}`}>{cheque.direction === "issued" ? `Yours to ${cheque.personName}` : cheque.personName}</Link>
                  <span className="num">{formatMoney(cheque.amount, money)}</span>
                  <span className="soft small">
                    {cheque.chequeNo}, {cheque.status === "deposited" ? `deposited ${formatDate(cheque.depositedOn!)}` : cheque.status === "passed_on" ? `with ${cheque.passedToName}` : `due ${formatDate(cheque.chequeDate)}`}
                  </span>
                  {writable && (
                    <span className="row">
                      {(["clear", "bounce"] as const).map((step) => (
                        <StepButton key={step} type={step} className="button small" accounts={accounts} cheque={toStepCheque(cheque)} />
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {list.unanswered.length > 5 && <p style={{ marginTop: 12 }}><Link href="/cheques?status=open">See all {list.unanswered.length}</Link></p>}
          </div>
        )}
        {bounced > 0 && (
          <div className="todo-item">
            <h3 className="short">{plural(bounced, "bounced cheque")} to settle</h3>
            <p>
              {owedToUs > 0 && <>Customers owe you {formatMoney(owedToUs, money)}. </>}
              {weOwe > 0 && <>You owe suppliers {formatMoney(weOwe, money)}.</>}
            </p>
            <Link href="/bounced" className="button small">Follow up</Link>
          </div>
        )}
        {list.goingStale.length > 0 && (
          <div className="todo-item">
            <h3>Running out of time</h3>
            <ul className="answers">
              {list.goingStale.slice(0, 5).map((cheque) => {
                const last = lastValidDay(cheque.chequeDate, member.business.validityMonths);
                return (
                  <li key={cheque.id}>
                    <Link href={`/cheques/${cheque.id}`}>{cheque.personName}</Link>
                    <span className="num">{formatMoney(cheque.amount, money)}</span>
                    <span className="soft small">{cheque.chequeNo}, {last < today ? `banks stopped taking it on ${formatDate(last)}` : `deposit it by ${formatDate(last)}`}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** A cash book of the days to come: in, out and what is left. */
function Ahead({ outlook, days, member, showAll }: { outlook: Outlook; days: CoverDay[]; member: Member; showAll: boolean }) {
  const { money, today } = member;
  const cheques = new Map(outlook.cheques.map((cheque) => [cheque.id, cheque]));
  const byDay = Map.groupBy(outlook.lines.filter((line) => line.kind !== "passed_on"), (line) => line.day);
  const shown = showAll ? days : days.slice(0, FIRST_DAYS);
  const number = (minor: number) => formatNumber(minor, money);
  if (days.length === 0) return <p className="soft">Nothing is due. Cheques you add will appear here on the day they move money.</p>;

  return (
    <>
      <table className="ledger folds by-day">
        <thead><tr><th>Day</th><th>Cheque</th><th className="end">In</th><th className="end">Out</th><th className="end">Left</th></tr></thead>
        {shown.map((day) => {
          const lines = byDay.get(day.day) ?? [];
          // Out before in, the same order the sum is done in.
          const ordered = [...lines].sort((a, b) => Number(a.kind === "incoming") - Number(b.kind === "incoming"));
          return (
            <tbody key={day.day}>
              <tr className="day-line only-small">
                <td>{formatDay(day.day, today)}</td>
                <td className={`end num ${day.end < 0 ? "short" : ""}`}>{number(day.end)} left</td>
              </tr>
              {ordered.map((line, index) => {
                const cheque = cheques.get(line.id.replace("owed:", ""))!;
                const isLast = index === ordered.length - 1;
                const incoming = line.kind === "incoming";
                return (
                  <tr key={line.id}>
                    <td className="nowrap hide-small">{index === 0 && <strong>{formatDay(day.day, today)}</strong>}</td>
                    <td className="c-name"><LineWords cheque={cheque} kind={line.kind} day={day.day} /></td>
                    <td className="end num hide-small">{incoming ? number(line.amount) : ""}</td>
                    <td className="end num hide-small">{incoming ? "" : number(line.amount)}</td>
                    <td className="c-amount num only-small">{incoming ? "" : "\u2212"}{number(line.amount)}</td>
                    <td className={`end num hide-small ${day.end < 0 ? "short" : ""}`}>{isLast && <strong>{number(day.end)}</strong>}</td>
                  </tr>
                );
              })}
            </tbody>
          );
        })}
      </table>
      <p className="table-foot">
        <span>
          Customers&rsquo; cheques are counted {member.business.clearingDays === 0 ? "on the day they go in" : `${plural(member.business.clearingDays, "bank day")} after they go in`}.
        </span>
        {!showAll && days.length > FIRST_DAYS && <Link href="/diary?all=1" scroll={false}>Show {days.length - FIRST_DAYS === 1 ? "1 more day" : `${days.length - FIRST_DAYS} more days`}</Link>}
      </p>
    </>
  );
}

function LineWords({ cheque, kind, day }: { cheque: AheadCheque; kind: string; day: IsoDate }) {
  const link = <Link href={`/cheques/${cheque.id}`}>{kind === "owed" ? cheque.passedToName : cheque.personName}</Link>;
  return (
    <>
      {link}
      <span className="sub">
        {kind === "owed" ? `owed for ${cheque.chequeNo}, which bounced` : `${cheque.chequeNo}${cheque.chequeDate !== day ? `, dated ${formatDate(cheque.chequeDate)}` : ""}`}
      </span>
    </>
  );
}

function Beginning({ member, hasBalance, accounts }: { member: Member; hasBalance: boolean; accounts: { id: string; name: string; balanceNow: number }[] }) {
  const writable = can(member.role, "cheques.write");
  return (
    <>
      <p className="lead" style={{ maxWidth: "60ch" }}>
        {writable
          ? "The register is empty. Three things and it can tell you whether your own cheques are covered."
          : "The register is empty. Cheques will show here once the owner or staff add them."}
      </p>
      {writable && (
        <ol className="steps-list">
          <li>
            <span><strong>Say what is in the bank today</strong><br /><span className="soft">Copy the figure from your bank&rsquo;s app. The register keeps count from there.</span></span>
            <BalanceButton accounts={accounts} label={hasBalance ? "Change it" : "Enter the balance"} className="button" />
          </li>
          <li>
            <span><strong>Add the cheques you are holding</strong><br /><span className="soft">One at a time, a year of monthly ones in one go, or from an Excel file.</span></span>
            <Link href="/cheques/new" className="button">Add cheques</Link>
          </li>
          <li>
            <span><strong>Add the cheques you have written</strong><br /><span className="soft">The ones your suppliers have not cashed yet.</span></span>
            <Link href="/cheques/new?type=issued" className="button">Add your own</Link>
          </li>
        </ol>
      )}
    </>
  );
}
