import Link from "next/link";
import type { ReactNode } from "react";
import { RegisterProvider } from "@/components/money";
import { Brand } from "@/components/icons";
import { AccountMenu, AddMenu, BottomNav, DemoStrip, Search, Tabs } from "@/components/shell";
import { can } from "@/lib/permissions";
import { listBusinesses } from "@/server/auth";
import { tabCounts } from "@/server/cheques";
import { requireMember } from "@/server/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const member = await requireMember();
  const { business, user, role } = member;
  const [counts, businesses] = await Promise.all([tabCounts(member), listBusinesses(user.id)]);
  return (
    <RegisterProvider
      info={{
        businessName: business.name, money: member.money, today: member.today, dialCode: business.dialCode,
        closedWeekdays: business.closedWeekdays, holidays: [...member.calendar.holidays],
      }}
    >
      {business.isDemo && <DemoStrip role={role} />}
      <header className="top">
        <div className="top-inner">
          <div className="top-row">
            <Link href="/diary" className="brand"><Brand /></Link>
            <span className="business">{business.name}</span>
            <Search />
            {can(role, "cheques.write") && <AddMenu />}
            <AccountMenu name={user.name} role={role} businesses={businesses} businessId={business.id} />
          </div>
          <Tabs counts={counts} />
        </div>
      </header>
      <main>{children}</main>
      <BottomNav counts={counts} />
    </RegisterProvider>
  );
}
