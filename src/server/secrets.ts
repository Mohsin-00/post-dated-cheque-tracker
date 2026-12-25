import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";

// No 0/O or 1/I/L, so codes and ids can be read out over the phone.
const ALPHABET = "23456789abcdefghjkmnpqrstuvwxyz";

function randomText(length: number): string {
  return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}

export const newId = () => randomText(14);
export const newInviteCode = () => randomText(20);
export const newSessionToken = () => randomBytes(32).toString("base64url");

/** For random secrets only. Passwords need the slow hash in password.ts. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
