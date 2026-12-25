import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { getDb, newBusiness, withRole } from "./support/setup";
import { createCheques } from "@/server/cheques";
import { photos } from "@/server/db/schema";
import type { Member } from "@/server/member";
import { addPhoto, listPhotos, readPhoto, redact, removePhoto } from "@/server/photos";

const white = (width = 400, height = 200) =>
  sharp({ create: { width, height, channels: 3, background: "#ffffff" } })
    .withExif({ IFD0: { Copyright: "secret location" } })
    .jpeg()
    .toBuffer();

const chequeFor = async (member: Member) =>
  (await createCheques(member, [{
    direction: "received", personName: "Noor", chequeNo: "1", bank: "Bank", amount: 100, chequeDate: member.today, givenOn: member.today, reference: null, note: null,
  }]))[0]!;

const box = { x: 0.25, y: 0.5, width: 0.5, height: 0.25 };

describe("cheque photos", () => {
  it("burns the black box into the picture and drops hidden camera data", async () => {
    const { data, width, height } = await redact(await white(), [box]);
    expect([width, height]).toEqual([400, 200]);
    const { data: pixels, info } = await sharp(data).raw().toBuffer({ resolveWithObject: true });
    const brightness = (x: number, y: number) => pixels[(y * info.width + x) * info.channels]!;
    expect(brightness(200, 125)).toBeLessThan(10);
    expect(brightness(105, 105)).toBeLessThan(40);
    expect(brightness(200, 40)).toBeGreaterThan(240);
    expect((await sharp(data).metadata()).exif).toBeUndefined();
  });

  it("shrinks large photos", async () => {
    expect(await redact(await white(4000, 2000), [box])).toMatchObject({ width: 1800, height: 900 });
  });

  it("refuses a photo with nothing blacked out, unless told there is nothing to hide", async () => {
    const owner = await newBusiness();
    const cheque = await chequeFor(owner);
    const photo = { chequeId: cheque.id, side: "front" as const, image: await white(), boxes: [], nothingToHide: false };
    await expect(addPhoto(owner, photo)).rejects.toThrow("Black out the account number");
    await expect(addPhoto(owner, { ...photo, nothingToHide: true })).resolves.toBeTruthy();
    await expect(addPhoto(owner, { ...photo, boxes: [box], image: Buffer.from("not a picture") })).rejects.toThrow("could not be read");
  });

  it("keeps photos inside the business", async () => {
    const owner = await newBusiness();
    const cheque = await chequeFor(owner);
    const image = await white();
    const photo = await addPhoto(owner, { chequeId: cheque.id, side: "front", image, boxes: [box], nothingToHide: false });
    expect((await readPhoto(owner, photo.id))!.length).toBeGreaterThan(100);

    const stranger = await newBusiness();
    expect(await readPhoto(stranger, photo.id)).toBeNull();
    expect(await listPhotos(stranger, cheque.id)).toEqual([]);
    await expect(removePhoto(stranger, photo.id)).rejects.toThrow("not in your register");
    await expect(addPhoto(stranger, { chequeId: cheque.id, side: "back", image, boxes: [box], nothingToHide: false })).rejects.toThrow("not in your register");

    const viewer = await withRole(owner, "viewer");
    expect(await readPhoto(viewer, photo.id)).not.toBeNull();
    await expect(removePhoto(viewer, photo.id)).rejects.toThrow("Your role does not allow this");
    expect(await (await getDb()).select().from(photos)).toHaveLength(2);
  });
});
