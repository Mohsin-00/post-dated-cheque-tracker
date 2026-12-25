import { importTemplate } from "@/server/export";
import { download, forMember } from "@/server/route";

export async function GET(request: Request) {
  return forMember(request, async () => download(await importTemplate()));
}
