import type { Metadata } from "next";
import { BusinessForm } from "@/components/settings-forms";
import { WEEKDAYS } from "@/lib/dates";
import { CURRENCIES } from "@/lib/money";
import { can } from "@/lib/permissions";
import { listCheques } from "@/server/cheques";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const member = await requireMember();
  const { business, role } = member;
  if (can(role, "settings.manage")) {
    const { total } = await listCheques(member, {}, 1);
    const { name, currency, grouping, clearingDays, validityMonths, closedWeekdays } = business;
    return <BusinessForm currencyFixed={total > 0} values={{ name, currency, grouping, clearingDays, validityMonths, closedWeekdays }} />;
  }
  return (
    <>
      <dl className="facts">
        <dt>Business</dt><dd>{business.name}</dd>
        <dt>Currency</dt><dd>{CURRENCIES[business.currency].unit[1]}</dd>
        <dt>A cheque clears</dt><dd>{business.clearingDays} bank days after it is deposited</dd>
        <dt>A cheque is valid for</dt><dd>{business.validityMonths} months</dd>
        <dt>Banks are closed on</dt><dd>{business.closedWeekdays.map((day) => WEEKDAYS[day]).join(" and ") || "no day of the week"}</dd>
      </dl>
      <p className="soft" style={{ marginTop: 22 }}>Only an owner can change these.</p>
    </>
  );
}
