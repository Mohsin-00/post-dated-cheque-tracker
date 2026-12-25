/**
 * WhatsApp links need the full international number with no plus sign.
 * People save numbers the way they say them: 0300-1234567, +92 300 1234567, 0092 300 1234567.
 */
export function toWhatsAppNumber(phone: string | null | undefined, dialCode: string): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const international = trimmed.startsWith("+") || trimmed.startsWith("00");
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("00")) digits = digits.slice(2);
  if (!international) {
    if (digits.startsWith("0")) digits = dialCode + digits.slice(1);
    else if (!(digits.startsWith(dialCode) && digits.length >= dialCode.length + 8)) digits = dialCode + digits;
  }
  return digits.length >= 8 && digits.length <= 15 ? digits : null;
}
