/**
 * Normalizes a phone to digits with country code, as wa.me expects.
 * Colombian mobiles (10 digits starting with 3) get the 57 prefix.
 * Returns null when it cannot be a valid number.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/\D/g, '')
  if (/^3\d{9}$/.test(digits)) return `57${digits}`
  if (/^573\d{9}$/.test(digits)) return digits
  if (/^\d{8,15}$/.test(digits) && !digits.startsWith('0')) return digits
  return null
}

/** "573212101352" → "321 210 1352" (Colombian) or "+<digits>" otherwise. */
export function formatPhone(phone: string): string {
  const m = /^57(3\d{2})(\d{3})(\d{4})$/.exec(phone)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : `+${phone}`
}

/** Lowercase without accents, for searching ("Café" → "cafe"). */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}
