import { z } from "zod";
import { UserError } from "@/server/errors";
import { addPhoto, MAX_UPLOAD_BYTES } from "@/server/photos";
import { forMember } from "@/server/route";

const share = z.number().min(0).max(1);

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const upload = z.object({
  chequeId: z.string().max(40),
  side: z.enum(["front", "back"]),
  boxes: z.string().max(20_000).transform(readJson).pipe(z.array(z.object({ x: share, y: share, width: share, height: share })).max(30)),
  nothingToHide: z.stringbool(),
  image: z.instanceof(File),
});

export async function POST(request: Request) {
  return forMember(request, async (member) => {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD_BYTES) throw new UserError("That photo is too large. Keep it under 8 MB.");
    const parsed = upload.safeParse(Object.fromEntries(await request.formData()));
    if (!parsed.success) throw new UserError("The photo did not arrive in one piece. Try again.");
    const { image, ...rest } = parsed.data;
    if (image.size > MAX_UPLOAD_BYTES) throw new UserError("That photo is too large. Keep it under 8 MB.");
    const photo = await addPhoto(member, { ...rest, image: Buffer.from(await image.arrayBuffer()) });
    return Response.json(photo, { status: 201 });
  });
}
