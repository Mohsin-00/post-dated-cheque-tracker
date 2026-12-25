import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/gate-forms";
import { getMember } from "@/server/session";

export const metadata: Metadata = { title: "Open a register" };

export default async function SignUpPage() {
  const member = await getMember();
  if (member && !member.business.isDemo) redirect("/diary");
  return (
    <>
      <h1>Open your register</h1>
      <p className="lead">
        You will be its owner, and can add staff and viewers afterwards. Already have one? <Link href="/sign-in">Sign in</Link>
      </p>
      <SignUpForm />
    </>
  );
}
