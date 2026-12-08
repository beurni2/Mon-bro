// The phone number's and the code's text rules, apart from their components so they're tested
// alone. A Burkina Faso number is +226 and eight digits (the contract's `phoneNumber`).

/** Digits only, at most `max`: what a person types, pastes or autofills, cleaned. */
export function digitsOnly(text: string, max: number): string {
  return text.replace(/\D/g, "").slice(0, max);
}

/** A national number in pairs, "00 00 00 27", as handoff 1's B02 shows it. */
export function pairs(digits: string): string {
  return digits.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/** The pasted or autofilled number without its +226 or 00226, if it came with one. */
export function nationalDigits(text: string): string {
  const all = text.replace(/\D/g, "");
  const national =
    all.length > 8 && all.startsWith("00226")
      ? all.slice(5)
      : all.length > 8 && all.startsWith("226")
        ? all.slice(3)
        : all;
  return national.slice(0, 8);
}

export function toE164(national: string): string | null {
  return /^\d{8}$/.test(national) ? `+226${national}` : null;
}
