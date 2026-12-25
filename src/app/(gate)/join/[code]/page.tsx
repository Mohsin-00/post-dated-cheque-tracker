import type { Metadata } from "next";
import Link from "next/link";
import { JoinForm, JoinSignedIn } from "@/components/gate-forms";
import { ROLE_LABEL, ROLE_WELCOME } from "@/lib/permissions";
import { findInvite } from "@/server/auth";
import { getMember } from "@/server/session";

export const metadata: Metadata = { title: "Join a register", robots: { index: false }, referrer: "no-referrer" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [invite, member] = await Promise.all([findInvite(code), getMember()]);
  if (!invite) {
    return (
      <>
        <h1>This link no longer works</h1>
        <p className="lead">It has been used, cancelled or has run out. Ask the owner of the register to send you a new one.</p>
        <p><Link href="/sign-in">Sign in</Link></p>
      </>
    );
  }
  return (
    <>
      <h1>Join {invite.businessName}</h1>
      <p className="lead">You will join as {ROLE_LABEL[invite.role].toLowerCase()}. {ROLE_WELCOME[invite.role]}.</p>
      {member && !member.business.isDemo ? (
        <div className="stack">
          <p>You are signed in as {member.user.name}.</p>
          <div><JoinSignedIn code={code} businessName={invite.businessName} /></div>
        </div>
      ) : (
        <>
          <JoinForm code={code} name={invite.forName} />
          <p className="soft" style={{ marginTop: 20 }}>Already have an account? <Link href="/sign-in">Sign in</Link>, then open this link again.</p>
        </>
      )}
    </>
  );
}
