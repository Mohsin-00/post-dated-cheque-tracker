import Link from "next/link";
import { SETTLED_HOW_LABEL } from "@/lib/cheque";
import { formatDate } from "@/lib/dates";
import { customerMessage, supplierMessage, type MessageContext } from "@/lib/messages";
import { formatMoney } from "@/lib/money";
import { toStepCheque, type ChequeRow } from "@/server/cheques";
import { ShareButton } from "./share";
import { StepButton } from "./steps";

/** Customer, us, supplier: who had the cheque and when. The line turns red once it has come back. */
export function Trail({ cheque, businessName }: { cheque: ChequeRow; businessName: string }) {
  const cameBack = cheque.bouncedOn !== null && ["bounced", "settled"].includes(cheque.status);
  const reason = cheque.bounceReason ? `, ${cheque.bounceReason.toLowerCase()}` : "";
  const last = cheque.passedToName
    ? { name: cheque.passedToName, words: `had it from ${formatDate(cheque.passedOn!)}` }
    : cheque.accountName && cheque.depositedOn
      ? { name: cheque.accountName, words: `deposited ${formatDate(cheque.depositedOn)}` }
      : null;
  return (
    <ol className={`trail ${cameBack ? "came-back" : ""}`}>
      <li><b>{cheque.personName}</b><span className="soft">wrote it{cheque.bank && `, ${cheque.bank}`}</span></li>
      <li><b>{businessName}</b><span className="soft">received {formatDate(cheque.givenOn)}</span></li>
      {last && <li><b>{last.name}</b><span className="soft">{last.words}</span></li>}
      {cameBack && <li><b className="short">Came back</b><span className="soft">{formatDate(cheque.bouncedOn!)}{reason}</span></li>}
      {cheque.status === "cleared" && <li><b>Cleared</b><span className="soft">{formatDate(cheque.clearedOn!)}</span></li>}
    </ol>
  );
}

/** After a bounce: who owes whom. Each debt is closed on its own. */
export function Debts({
  cheque, context, writable, needsNewCheque = false, accounts,
}: {
  cheque: ChequeRow;
  context: MessageContext;
  writable: boolean;
  /** Paid with a new cheque that is not in the register yet. */
  needsNewCheque?: boolean;
  /** Given on the list of bounced cheques, where presenting it again is offered here too. */
  accounts?: { id: string; name: string }[];
}) {
  const amount = formatMoney(cheque.amount, context.money);
  const own = cheque.direction === "issued";
  const theirs = cheque.status === "bounced" || cheque.status === "settled";
  const step = toStepCheque(cheque);
  if (!theirs && cheque.supplierClaim === "none") return null;
  return (
    <div className="debts">
      {theirs && cheque.status === "bounced" && (
        <div className="debt">
          <strong>{own ? `You owe ${cheque.personName} ${amount}` : `${cheque.personName} owes you ${amount}`}</strong>
          <span className="row">
            {writable && (
              <>
                <StepButton type="settle" cheque={step} className="button small" />
                {accounts && <StepButton type="present_again" cheque={step} accounts={accounts} className="button small" />}
                {!own && <Link className="button small" href={`/cheques/new?replaces=${cheque.id}`}>Enter a new cheque</Link>}
              </>
            )}
            {accounts && (
              <ShareButton
                name={cheque.personName} phone={cheque.personPhone}
                message={own ? supplierMessage(cheque, cheque.personName, context) : customerMessage(cheque, cheque.personName, context)}
              />
            )}
          </span>
        </div>
      )}
      {theirs && cheque.status === "settled" && (
        <div className="debt closed">
          <span>
            {own ? `You paid ${cheque.personName}` : `${cheque.personName} paid you`} {amount} by {SETTLED_HOW_LABEL[cheque.settledHow!].toLowerCase()} on {formatDate(cheque.settledOn!)}.
          </span>
          {cheque.settledHow === "new_cheque" && needsNewCheque && writable && (
            <Link className="button small" href={`/cheques/new?replaces=${cheque.id}`}>Enter the new cheque</Link>
          )}
        </div>
      )}
      {cheque.supplierClaim === "open" && (
        <div className="debt">
          <strong>You owe {cheque.passedToName} {amount}</strong>
          <span className="row">
            {writable && <StepButton type="pay_supplier" cheque={step} className="button small" />}
            <ShareButton name={cheque.passedToName!} phone={cheque.passedToPhone} message={supplierMessage(cheque, cheque.passedToName!, context)} />
          </span>
        </div>
      )}
      {cheque.supplierClaim === "paid" && (
        <div className="debt closed">
          <span>You paid {cheque.passedToName} {amount} by {SETTLED_HOW_LABEL[cheque.supplierPaidHow!].toLowerCase()} on {formatDate(cheque.supplierPaidOn!)}.</span>
        </div>
      )}
    </div>
  );
}
