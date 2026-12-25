import "server-only";
import { and, asc, count, eq } from "drizzle-orm";
import sharp, { type OutputInfo } from "sharp";
import { chequeLabel, getCheque } from "./cheques";
import { getDb } from "./db";
import { photos } from "./db/schema";
import { NOT_FOUND, UserError } from "./errors";
import { record } from "./history";
import { requirePermission, type Member } from "./member";
import { newId } from "./secrets";

/** A blacked-out area, as fractions of the photo's width and height. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_PHOTOS = 6;
const LONGEST_SIDE = 1800;

export interface PhotoInfo {
  id: string;
  side: "front" | "back";
  width: number;
  height: number;
}

export async function listPhotos(member: Member, chequeId: string): Promise<PhotoInfo[]> {
  const db = await getDb();
  return db
    .select({ id: photos.id, side: photos.side, width: photos.width, height: photos.height })
    .from(photos)
    .where(and(eq(photos.chequeId, chequeId), eq(photos.businessId, member.business.id)))
    .orderBy(asc(photos.createdAt));
}

/**
 * The browser paints the boxes into the picture before it is sent, so the account number never leaves the
 * phone. They are painted again here, so a photo cannot be stored without them, and re-encoding drops the
 * camera's hidden data such as where it was taken.
 */
export async function redact(image: Buffer, boxes: Box[]): Promise<{ data: Buffer; width: number; height: number }> {
  let upright: { data: Buffer; info: OutputInfo };
  try {
    upright = await sharp(image, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: LONGEST_SIDE, height: LONGEST_SIDE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .png()
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new UserError("That file could not be read as a photo.");
  }
  const { width, height } = upright.info;
  const covers = boxes.map((box) => {
    const left = Math.max(0, Math.floor(box.x * width));
    const top = Math.max(0, Math.floor(box.y * height));
    const right = Math.min(width, Math.ceil((box.x + box.width) * width));
    const bottom = Math.min(height, Math.ceil((box.y + box.height) * height));
    return { left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) };
  });
  const data = await sharp(upright.data)
    .composite(
      covers.map(({ left, top, ...size }) => ({ input: { create: { ...size, channels: 3 as const, background: "#000000" } }, left, top })),
    )
    .jpeg({ quality: 80 })
    .toBuffer();
  return { data, width, height };
}

export async function addPhoto(
  member: Member, input: { chequeId: string; side: "front" | "back"; image: Buffer; boxes: Box[]; nothingToHide: boolean },
): Promise<PhotoInfo> {
  requirePermission(member, "cheques.write");
  if (input.boxes.length === 0 && !input.nothingToHide) throw new UserError("Black out the account number before saving.");
  const cheque = await getCheque(member, input.chequeId);
  if (!cheque) throw new UserError(NOT_FOUND);
  const { data, width, height } = await redact(input.image, input.boxes);

  const db = await getDb();
  return db.transaction(async (tx) => {
    const kept = await tx.select({ total: count() }).from(photos).where(eq(photos.chequeId, cheque.id)).get();
    if ((kept?.total ?? 0) >= MAX_PHOTOS) throw new UserError(`A cheque can have up to ${MAX_PHOTOS} photos.`);
    const id = newId();
    await tx.insert(photos).values({
      id, businessId: member.business.id, chequeId: cheque.id, side: input.side, width, height, data,
      createdBy: member.user.id, createdAt: new Date(),
    });
    await record(tx, member, {
      subject: "cheque", subjectId: cheque.id, subjectLabel: chequeLabel(cheque.chequeNo, cheque.personName),
      action: "photo_add", changes: [{ field: "side", from: null, to: input.side }],
    });
    return { id, side: input.side, width, height };
  });
}

export async function readPhoto(member: Member, id: string): Promise<Buffer | null> {
  const db = await getDb();
  const photo = await db
    .select({ data: photos.data })
    .from(photos)
    .where(and(eq(photos.id, id), eq(photos.businessId, member.business.id)))
    .get();
  return photo ? Buffer.from(photo.data) : null;
}

export async function removePhoto(member: Member, id: string): Promise<void> {
  requirePermission(member, "cheques.write");
  const db = await getDb();
  const photo = await db
    .select({ chequeId: photos.chequeId, side: photos.side })
    .from(photos)
    .where(and(eq(photos.id, id), eq(photos.businessId, member.business.id)))
    .get();
  if (!photo) throw new UserError(NOT_FOUND);
  const cheque = (await getCheque(member, photo.chequeId))!;
  await db.transaction(async (tx) => {
    await tx.delete(photos).where(eq(photos.id, id));
    await record(tx, member, {
      subject: "cheque", subjectId: cheque.id, subjectLabel: chequeLabel(cheque.chequeNo, cheque.personName),
      action: "photo_remove", changes: [{ field: "side", from: photo.side, to: null }],
    });
  });
}
