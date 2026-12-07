// A Burkina Faso number, as the contract's phoneNumber() takes it: +226 and eight digits. The
// operator types the eight digits; spaces, dots and dashes between them are dropped.

/** The number in the contract's form, or null when it isn't eight digits. */
export function burkinaNumber(typed: string): string | null {
  const digits = typed.replace(/[\s.\-\u00a0\u202f]/gu, "");
  return /^[0-9]{8}$/u.test(digits) ? `+226${digits}` : null;
}

/** The six digits of a code, or null. A pasted "123 456" or "123-456" is one code (ux §22). */
export function sixDigits(typed: string): string | null {
  const digits = typed.replace(/[\s.\-\u00a0\u202f]/gu, "");
  return /^[0-9]{6}$/u.test(digits) ? digits : null;
}
