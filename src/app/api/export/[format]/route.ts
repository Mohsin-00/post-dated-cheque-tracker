import { exportCheques, FORMATS } from "@/server/export";
import { readFilter } from "@/server/filters";
import { download, forMember } from "@/server/route";

export async function GET(request: Request, { params }: RouteContext<"/api/export/[format]">) {
  return forMember(request, async (member) => {
    const { format: wanted } = await params;
    const format = FORMATS.find((name) => name === wanted);
    if (!format) return new Response("Not found", { status: 404 });
    return download(await exportCheques(member, readFilter(Object.fromEntries(new URL(request.url).searchParams)), format));
  });
}
