import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DemoButton, SignInForm } from "@/components/gate-forms";
import { getMember } from "@/server/session";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  if (await getMember()) redirect("/diary");
  return (
    <>
      <h1>Sign in</h1>
      <p className="lead">Open your cheque register.</p>
      <SignInForm />
      <div className="gate-demo">
        <p>Only looking? Open a made-up shop, no sign-up needed.</p>
        <DemoButton>Try the demo</DemoButton>
      </div>
    </>
  );
}
