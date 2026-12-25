import "server-only";
import type { Member } from "./member";
import { UserError } from "./errors";
import { getMember } from "./session";

/** For routes that are not pages: checks who is asking and answers problems in the same words as the forms. */
export async function forMember(request: Request, run: (member: Member) => Promise<Response>): Promise<Response> {
  if (request.method !== "GET" && !sameSite(request)) return Response.json({ error: "This request came from another site." }, { status: 403 });
  const member = await getMember();
  if (!member) return Response.json({ error: "Sign in again to carry on." }, { status: 401 });
  try {
    return await run(member);
  } catch (error) {
    if (error instanceof UserError) return Response.json({ error: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ error: "Something went wrong here. Try again in a moment." }, { status: 500 });
  }
}

function sameSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  return origin !== null && host !== null && new URL(origin).host === host;
}

export function download({ name, type, body }: { name: string; type: string; body: Buffer }): Response {
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" },
  });
}
