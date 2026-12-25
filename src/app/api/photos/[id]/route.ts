import { readPhoto } from "@/server/photos";
import { forMember } from "@/server/route";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return forMember(request, async (member) => {
    const data = await readPhoto(member, id);
    if (!data) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Disposition": "inline",
        "Cache-Control": "private, max-age=3600",
      },
    });
  });
}
