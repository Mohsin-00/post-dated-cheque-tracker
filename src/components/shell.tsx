"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOutAction, switchBusinessAction, switchDemoRoleAction } from "@/app/actions/session";
import { ROLE_LABEL, ROLES, type Role } from "@/lib/permissions";
import { Dialog } from "./dialog";
import { ActionButton } from "./form";
import { ChequeIcon, ChevronIcon, CoverIcon, DiaryIcon, MoreIcon, PlusIcon, SearchIcon } from "./icons";

interface Counts {
  deposit: number;
  bounced: number;
}

function useSection() {
  const path = usePathname();
  return (href: string) => (path === href || path.startsWith(`${href}/`) ? ("page" as const) : undefined);
}

function Count({ value, red }: { value: number; red?: boolean }) {
  return value > 0 ? <span className={`count ${red ? "red" : ""}`}>{value}</span> : null;
}

export function Tabs({ counts }: { counts: Counts }) {
  const current = useSection();
  return (
    <nav className="tabs" aria-label="Main">
      <Link href="/diary" aria-current={current("/diary")}>Diary</Link>
      <Link href="/cheques" aria-current={current("/cheques")}>Cheques</Link>
      <Link href="/cover" aria-current={current("/cover")}>Cover check</Link>
      <Link href="/deposit" aria-current={current("/deposit")}>Deposit list<Count value={counts.deposit} /></Link>
      <Link href="/bounced" aria-current={current("/bounced")}>Bounced<Count value={counts.bounced} red /></Link>
      <Link href="/people" aria-current={current("/people")}>Customers</Link>
      <Link href="/history" aria-current={current("/history")}>History</Link>
      <Link href="/settings" aria-current={current("/settings")} className="to-end">Settings</Link>
    </nav>
  );
}

/** Closes a menu when something in it is chosen, or on a click elsewhere, or with Escape. */
export function Menu({ summary, children, className = "", summaryClass }: { summary: ReactNode; children: ReactNode; className?: string; summaryClass?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = ref.current;
      if (!menu?.open) return;
      const outside = event instanceof KeyboardEvent ? event.key === "Escape" : !menu.contains(event.target as Node);
      if (outside) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={ref} className={`menu ${className}`}>
      <summary className={summaryClass}>{summary}</summary>
      <div className="menu-panel" onClick={() => { if (ref.current) ref.current.open = false; }}>{children}</div>
    </details>
  );
}

export function AddMenu() {
  return (
    <Menu className="add-button" summaryClass="button marker" summary={<><PlusIcon size={17} />Add cheques</>}>
      <Link href="/cheques/new">One cheque</Link>
      <Link href="/cheques/series">Monthly cheques, up to 60 at once</Link>
      <Link href="/import">Import from Excel or CSV</Link>
    </Menu>
  );
}

export function Search() {
  return (
    <form className="top-search" action="/cheques" role="search">
      <SearchIcon size={18} />
      <input type="search" name="q" placeholder="Find a cheque" aria-label="Find a cheque by number, name, bank or amount" />
    </form>
  );
}

export function AccountMenu({ name, role, businesses, businessId }: { name: string; role: Role; businesses: { id: string; name: string }[]; businessId: string }) {
  const others = businesses.filter((business) => business.id !== businessId);
  return (
    <Menu summaryClass="account-button" summary={<><span>{name}</span><ChevronIcon size={18} /></>}>
      <div className="menu-title">{name}, {ROLE_LABEL[role].toLowerCase()}</div>
      <Link href="/settings/me">My account</Link>
      {others.length > 0 && <hr />}
      {others.map((business) => (
        <ActionButton key={business.id} className="" action={switchBusinessAction} values={{ businessId: business.id }}>
          Go to {business.name}
        </ActionButton>
      ))}
      <hr />
      <form action={signOutAction}><button type="submit">Sign out</button></form>
    </Menu>
  );
}

export function BottomNav({ counts }: { counts: Counts }) {
  const current = useSection();
  const path = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  return (
    <nav className="bottom-nav" aria-label="Main">
      <Link href="/diary" aria-current={current("/diary")}><DiaryIcon size={23} />Diary</Link>
      <Link href="/cheques" aria-current={path.startsWith("/cheques/new") ? undefined : current("/cheques")}><ChequeIcon size={23} />Cheques</Link>
      <Link href="/cheques/new" className="add"><PlusIcon size={23} />Add</Link>
      <Link href="/cover" aria-current={current("/cover")}><CoverIcon size={23} />Cover</Link>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpenOn(path)}>
        <MoreIcon size={23} />More<Count value={counts.deposit + counts.bounced} red={counts.bounced > 0} />
      </button>
      <Dialog open={open} onClose={() => setOpenOn(null)} title="More">
        <div className="sheet-links">
          <Link href="/deposit">Deposit list<Count value={counts.deposit} /></Link>
          <Link href="/bounced">Bounced<Count value={counts.bounced} red /></Link>
          <Link href="/people">Customers and suppliers</Link>
          <Link href="/import">Import from Excel or CSV</Link>
          <Link href="/history">History</Link>
          <Link href="/settings">Settings</Link>
          <Link href="/settings/me">My account</Link>
        </div>
        <form action={signOutAction} style={{ marginTop: 18 }}><button type="submit" className="button">Sign out</button></form>
      </Dialog>
    </nav>
  );
}

export function DemoStrip({ role }: { role: Role }) {
  return (
    <div className="demo-strip">
      <span>This shop is made up. Your copy lasts 24 hours.</span>
      <span className="demo-roles">
        See it as
        {ROLES.map((option) => (
          <DemoRole key={option} role={option} pressed={option === role} />
        ))}
      </span>
      <form action={signOutAction}><button type="submit" className="text-button">Leave demo</button></form>
    </div>
  );
}

function DemoRole({ role, pressed }: { role: Role; pressed: boolean }) {
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button" aria-pressed={pressed} disabled={pending}
      onClick={async () => {
        const data = new FormData();
        data.set("role", role);
        setPending(true);
        await switchDemoRoleAction(data);
        setPending(false);
      }}
    >
      {ROLE_LABEL[role]}
    </button>
  );
}

