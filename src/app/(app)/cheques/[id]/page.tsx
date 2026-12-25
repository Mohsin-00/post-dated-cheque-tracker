import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteChequeAction, undoAction } from "@/app/actions/cheques";
import { Debts, Trail } from "@/components/bounce";
import { ChequeFace } from "@/components/cheque-face";
import { ActionButton } from "@/components/form";
import { Timeline } from "@/components/history-list";
import { PhotoPanel } from "@/components/photos";
import { ShareButton } from "@/components/share";
import { StatusMark } from "@/components/status";
import { StepButton } from "@/components/steps";
import { bankingDayFrom } from "@/lib/calendar";
import { dueDate, lastValidDay, possibleSteps, SETTLED_HOW_LABEL } from "@/lib/cheque";
import { formatDate, formatDay, relativeDay } from "@/lib/dates";
import { customerMessage, supplierMessage } from "@/lib/messages";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { getCheque, getRelated, lastStep, toStepCheque, type ChequeRow } from "@/server/cheques";
import { getDb } from "@/server/db";
import { historyOf } from "@/server/history";
import type { Member } from "@/server/member";
import { listNames } from "@/server/people";
import { listPhotos } from "@/server/photos";
import { requireMember } from "@/server/session";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const member = await requireMember();
  const cheque = await getCheque(member, (await params).id);
  return { title: cheque ? `Cheque ${cheque.chequeNo}` : "Not found" };
}

const STAMP: Partial<Record<ChequeRow["status"], { text: string; tone: "red" | "ink" }>> = {
  cleared: { text: "Cleared", tone: "ink" },
  bounced: { text: "Bounced", tone: "red" },
  settled: { text: "Paid", tone: "ink" },
  returned: { text: "Given back", tone: "ink" },
  cancelled: { text: "Cancelled", tone: "ink" },
};

export default async function ChequePage({ params }: Props) {
  const member = await requireMember();
  const { id } = await params;
  const cheque = await getCheque(member, id);
  if (!cheque) notFound();

  const [rows, related, photos, accounts, names, undoable] = await Promise.all([
    historyOf(member, "cheque", id), getRelated(member, cheque), listPhotos(member, id), listAccounts(member), listNames(member),
    getDb().then((db) => lastStep(db, member, id)),
  ]);
  const { business, today, calendar, money } = member;
  const own = cheque.direction === "issued";
  const due = dueDate(cheque);
  const writable = can(member.role, "cheques.write");
  const context = { businessName: business.name, money, today, calendar };
  const lastDay = lastValidDay(cheque.chequeDate, business.validityMonths);

  // A bank will not act on a cheque before its date, so those steps wait until then.
  const early = today < cheque.chequeDate;
  const steps = possibleSteps(cheque).filter((step) => !(early && ["deposit", "clear", "bounce"].includes(step)));
  const main = steps.filter((step) => !["settle", "pay_supplier"].includes(step));
  const choices = {
    accounts: accounts.map((account) => ({ id: account.id, name: account.name })),
    suppliers: names.filter((person) => person.isSupplier && person.id !== cheque.personId).map((person) => person.name),
  };

  return (
    <div className="page">
      <Link href="/cheques" className="crumb">All cheques</Link>
      <header className="page-head">
        <div>
          <h1>Cheque {cheque.chequeNo}</h1>
          <p className="lead">
            {own ? "To" : "From"} <Link href={`/people/${cheque.personId}`}>{cheque.personName}</Link>. <DueWords cheque={cheque} member={member} />
          </p>
        </div>
        <div className="row">
          <ShareButton
            name={cheque.personName} phone={cheque.personPhone}
            message={own ? supplierMessage(cheque, cheque.personName, context) : customerMessage(cheque, cheque.personName, context)}
          />
          {writable && <Link href={`/cheques/${id}/edit`} className="button small">Change</Link>}
        </div>
      </header>

      <div className="cheque-page">
        <div>
          <ChequeFace
            bank={cheque.bank} date={cheque.chequeDate} payTo={own ? cheque.personName : business.name}
            from={own ? business.name : cheque.personName} amount={cheque.amount} chequeNo={cheque.chequeNo} money={money} stamp={STAMP[cheque.status]}
          />

          {writable && (main.length > 0 || undoable) && (
            <div className="step-row">
              {main.map((step, index) => (
                <StepButton key={step} type={step} cheque={toStepCheque(cheque)} {...choices} className={index === 0 && !early ? "button primary" : "button"} />
              ))}
              {undoable && (
                <ActionButton action={undoAction} values={{ id, version: cheque.version }} className="text-button">Undo the last step</ActionButton>
              )}
            </div>
          )}
          {early && cheque.status === "in_hand" && (
            <p className="soft" style={{ marginTop: 12 }}>It can go to the bank from {formatDay(bankingDayFrom(due, calendar), today)}.</p>
          )}
          {cheque.status === "in_hand" && lastDay < today && (
            <p className="note problem" style={{ marginTop: 16 }}>Banks stopped accepting this cheque after {formatDate(lastDay)}. Ask {cheque.personName} for a new one.</p>
          )}

          <Debts cheque={cheque} context={context} writable={writable} needsNewCheque={!related.replacement} />

          {!own && (
            <section className="section">
              <div className="section-head"><h2>Where it has been</h2></div>
              <Trail cheque={cheque} businessName={business.name} />
            </section>
          )}

          <PhotoPanel chequeId={id} photos={photos} writable={writable} isDemo={business.isDemo} />

          {related.series.length > 1 && (
            <section className="section">
              <div className="section-head"><h2>Handed over together</h2></div>
              <table className="ledger folds">
                <tbody>
                  {related.series.map((item) => (
                    <tr key={item.id} aria-current={item.id === id ? "true" : undefined}>
                      <td className="c-name num">{item.id === id ? <strong>{item.chequeNo}</strong> : <Link href={`/cheques/${item.id}`} className="opens">{item.chequeNo}</Link>}</td>
                      <td className="c-more">{formatDate(dueDate(item))}</td>
                      <td className="c-side"><StatusMark status={item.status} /></td>
                      <td className="c-amount end num">{formatMoney(item.amount, money)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <aside className="stack" style={{ "--gap": "34px" } as React.CSSProperties}>
          <dl className="facts">
            <dt>Status</dt><dd><StatusMark status={cheque.status} /></dd>
            <dt>{own ? "Given to them" : "Received"}</dt><dd>{formatDate(cheque.givenOn)}</dd>
            {cheque.accountName && <><dt>{own ? "Our account" : "Deposited in"}</dt><dd>{cheque.accountName}</dd></>}
            {due !== cheque.chequeDate && <><dt>Agreed to wait</dt><dd>until {formatDate(due)}</dd></>}
            {cheque.reference && <><dt>Bill or invoice</dt><dd>{cheque.reference}</dd></>}
            {cheque.bounceCount > 0 && <><dt>Bounced</dt><dd>{cheque.bounceCount === 1 ? "once" : `${cheque.bounceCount} times`}{cheque.bounceReason ? `, ${cheque.bounceReason.toLowerCase()}` : ""}</dd></>}
            {related.replaced && <><dt>In place of</dt><dd><Link href={`/cheques/${related.replaced.id}`}>{related.replaced.chequeNo}</Link></dd></>}
            {related.replacement && <><dt>Replaced by</dt><dd><Link href={`/cheques/${related.replacement.id}`}>{related.replacement.chequeNo}</Link></dd></>}
            {cheque.note && <><dt>Note</dt><dd>{cheque.note}</dd></>}
          </dl>
          <section>
            <div className="section-head"><h2>History</h2></div>
            <Timeline rows={rows} money={money} timeZone={business.timeZone} />
          </section>
          {can(member.role, "cheques.delete") && (
            <div>
              <ActionButton
                action={deleteChequeAction} values={{ id }} className="text-button danger"
                confirm={{ title: `Delete cheque ${cheque.chequeNo}?`, text: "Use this for a cheque entered by mistake. Its photos are deleted too, and this cannot be undone.", yes: "Delete" }}
              >
                Delete this cheque
              </ActionButton>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function DueWords({ cheque, member }: { cheque: ChequeRow; member: Member }) {
  const due = dueDate(cheque);
  const open = ["in_hand", "issued", "passed_on"].includes(cheque.status);
  if (open) return <>Due {relativeDay(due, member.today)}, {formatDay(due, member.today)}.</>;
  if (cheque.status === "deposited") return <>Deposited {formatDate(cheque.depositedOn!)}, waiting for the bank.</>;
  if (cheque.status === "cleared") return <>Cleared {formatDate(cheque.clearedOn!)}.</>;
  if (cheque.status === "bounced") return <>Bounced {formatDate(cheque.bouncedOn!)}.</>;
  if (cheque.status === "settled") return <>Bounced, then paid by {SETTLED_HOW_LABEL[cheque.settledHow!].toLowerCase()} on {formatDate(cheque.settledOn!)}.</>;
  return <>Dated {formatDate(cheque.chequeDate)}.</>;
}
