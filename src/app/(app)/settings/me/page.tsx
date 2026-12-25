import type { Metadata } from "next";
import { signOutAction, switchBusinessAction } from "@/app/actions/session";
import { ActionButton } from "@/components/form";
import { PasswordForm } from "@/components/settings-forms";
import { ROLE_LABEL } from "@/lib/permissions";
import { listBusinesses } from "@/server/auth";
import { requireMember } from "@/server/session";

export const metadata: Metadata = { title: "My account" };

export default async function MyAccountPage() {
  const { user, business, role } = await requireMember();
  const businesses = await listBusinesses(user.id);
  return (
    <>
      <dl className="facts">
        <dt>Name</dt><dd>{user.name}</dd>
        {!business.isDemo && <><dt>Email</dt><dd>{user.email}</dd></>}
        <dt>Role</dt><dd>{ROLE_LABEL[role]} at {business.name}</dd>
      </dl>
      {businesses.length > 1 && (
        <section className="section">
          <div className="section-head"><h2>Your registers</h2></div>
          <ul className="lines">
            {businesses.map((item) => (
              <li key={item.id}>
                <strong>{item.name}</strong>
                {item.id === business.id ? <span className="soft">open now</span> : <ActionButton action={switchBusinessAction} values={{ businessId: item.id }} className="button small">Open</ActionButton>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {!business.isDemo && (
        <section className="section">
          <div className="section-head"><h2>Change your password</h2></div>
          <div style={{ maxWidth: 420 }}><PasswordForm /></div>
        </section>
      )}
      <form action={signOutAction} className="section"><button type="submit" className="button">{business.isDemo ? "Leave the demo" : "Sign out"}</button></form>
    </>
  );
}
