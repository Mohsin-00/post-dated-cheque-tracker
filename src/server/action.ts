import "server-only";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ActionState } from "@/lib/action-state";
import { UserError } from "./errors";
import type { Member } from "./member";
import { getMember } from "./session";

type SchemaFor<S extends z.ZodType> = S | ((member: Member) => S);
type Result = Omit<ActionState, "ok"> | void;

/**
 * Wraps a change so that every one of them is made the same way: find out who is asking, check what
 * they sent, run it, and turn problems into words. The permission itself is checked where the change is made.
 */
export function memberAction<S extends z.ZodType>(schema: SchemaFor<S>, run: (member: Member, input: z.output<S>) => Promise<Result>) {
  return async (input: unknown): Promise<ActionState> => {
    const member = await getMember();
    if (!member) return { ok: false, error: "You have been signed out. Sign in again to carry on." };
    return attempt(typeof schema === "function" ? schema(member) : schema, input, async (value) => {
      const result = await run(member, value);
      revalidatePath("/", "layout");
      return result;
    });
  };
}

/** For the few things that happen before signing in. */
export function publicAction<S extends z.ZodType>(schema: S, run: (input: z.output<S>) => Promise<Result>) {
  return async (input: unknown): Promise<ActionState> => attempt(schema, input, run);
}

async function attempt<S extends z.ZodType>(schema: S, input: unknown, run: (input: z.output<S>) => Promise<Result>): Promise<ActionState> {
  const parsed = schema.safeParse(input instanceof FormData ? readForm(input) : input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join(".")] ??= issue.message;
    return { ok: false, error: "Some things need another look.", fields };
  }
  try {
    return { ok: true, ...(await run(parsed.data)) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof UserError) return { ok: false, error: error.message, fields: error.fields, code: error.code };
    console.error(error);
    return { ok: false, error: "Something went wrong here and nothing was saved. Try again in a moment." };
  }
}

/** Names ending in [] become lists. */
function readForm(form: FormData): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const key of new Set(form.keys())) {
    if (key.startsWith("$")) continue;
    if (key.endsWith("[]")) values[key.slice(0, -2)] = form.getAll(key);
    else values[key] = form.get(key);
  }
  return values;
}
