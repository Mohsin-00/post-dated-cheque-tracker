"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { memberAction, publicAction } from "@/server/action";
import { changePassword, endSession, joinAsExistingUser, joinAsNewUser, signIn, signUp, switchBusiness } from "@/server/auth";
import { limitAttempts } from "@/server/attempts";
import { startDemo, switchDemoRole } from "@/server/demo";
import { UserError } from "@/server/errors";
import { country, email, id, newPassword, role, text } from "@/server/fields";
import { clearSessionCookie, clientAddress, sessionToken, writeSessionCookie } from "@/server/session";

const HOME = "/diary";

export const signUpAction = publicAction(
  z.object({
    name: text("Enter your name", 60),
    businessName: text("Enter the name of your business", 80),
    country,
    email,
    password: newPassword,
  }),
  async (input) => {
    await limitAttempts(`sign-up:${await clientAddress()}`, 10, 60);
    await writeSessionCookie(await signUp(input));
    redirect(HOME);
  },
);

export const signInAction = publicAction(
  z.object({ email, password: z.string({ error: "Enter your password" }).min(1, "Enter your password").max(200) }),
  async (input) => {
    await writeSessionCookie(await signIn(input, await clientAddress()));
    redirect(HOME);
  },
);

export const joinAction = publicAction(
  z.object({ code: z.string().max(60), name: text("Enter your name", 60), email, password: newPassword }),
  async ({ code, ...input }) => {
    await limitAttempts(`join:${await clientAddress()}`, 20, 60);
    await writeSessionCookie(await joinAsNewUser(code, input));
    redirect(HOME);
  },
);

export const joinSignedInAction = memberAction(z.object({ code: z.string().max(60) }), async (member, { code }) => {
  if (member.business.isDemo) throw new UserError("You are in the demo. Leave it first, then open the link again.");
  await joinAsExistingUser(code, member.user.id, (await sessionToken())!);
  return { goTo: HOME };
});

export async function signOutAction(): Promise<void> {
  const token = await sessionToken();
  if (token) await endSession(token);
  await clearSessionCookie();
  redirect("/");
}

export async function startDemoAction(): Promise<ActionState> {
  try {
    await writeSessionCookie(await startDemo(await clientAddress()));
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "The demo could not be opened just now. Try again in a moment." };
  }
  redirect(HOME);
}

export const switchDemoRoleAction = memberAction(z.object({ role }), async (member, input) => {
  await switchDemoRole(member, input.role, (await sessionToken())!);
});

export const switchBusinessAction = memberAction(z.object({ businessId: id }), async (member, { businessId }) => {
  await switchBusiness(member.user.id, businessId, (await sessionToken())!);
  return { goTo: HOME };
});

export const changePasswordAction = memberAction(
  z.object({ current: z.string().max(200), next: newPassword }),
  async (member, input) => {
    if (member.business.isDemo) throw new UserError("The demo has no passwords to change.");
    await changePassword(member.user.id, input, await sessionToken());
    return { message: "Password changed. Other devices have been signed out." };
  },
);
