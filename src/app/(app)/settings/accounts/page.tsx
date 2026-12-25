import type { Metadata } from "next";
import { BalanceButton } from "@/components/balance";
import { AccountButton, DeleteAccountButton } from "@/components/settings-forms";
import { COUNTRIES } from "@/lib/countries";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listAccounts } from "@/server/accounts";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Bank accounts" };

export default async function AccountsPage() {
  const member = await requireMember();
  const { money, role, business } = member;
  const accounts = await listAccounts(member);
  const owner = can(role, "settings.manage");
  const { banks } = COUNTRIES[business.country];
  return (
    <>
      <ul className="lines">
        {accounts.map((account) => {
          const { id, name, bank, lastDigits, overdraft, isMain, balanceNow } = account;
          return (
            <li key={id}>
              <div>
                <strong>{name}</strong> <span className="soft">{[bank, lastDigits && `ending ${lastDigits}`, isMain && "main account"].filter(Boolean).join(", ")}</span>
                <div>
                  <span className="num">{formatMoney(balanceNow, money)}</span>{" "}
                  <span className="soft">
                    {balanceNow === account.balance ? `on ${formatDate(account.balanceOn)}` : `today, counted from ${formatMoney(account.balance, money)} on ${formatDate(account.balanceOn)}`}
                    {overdraft > 0 && `. Overdraft ${formatMoney(overdraft, money)}`}
                  </span>
                </div>
              </div>
              <div className="row">
                {can(role, "balance.write") && <BalanceButton label="Update balance" accounts={[{ id, name, balanceNow }]} />}
                {owner && <AccountButton banks={banks} account={{ id, name, bank, lastDigits, overdraft, isMain }}>Change</AccountButton>}
                {owner && !isMain && <DeleteAccountButton id={id} name={name} />}
              </div>
            </li>
          );
        })}
      </ul>
      {owner && <div style={{ marginTop: 22 }}><AccountButton banks={banks} className="button">Add an account</AccountButton></div>}
    </>
  );
}
