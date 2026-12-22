// A Burkina Faso number, as the contract's phoneNumber() takes it: +226 and eight digits. The
// operator types the eight digits, the prefix standing in the field already (F21), or pastes the whole
// number with it; spaces, dots and dashes between them are dropped.

/** The longest number the field takes: "+226 00 00 00 01", with room for "00226" and more spaces. */
export const PHONE_LENGTH = 24;

/** The number in the contract's form, or null when it isn't eight digits, after the prefix or without it. */
export function burkinaNumber(typed: string): string | null {
  const number = typed.replace(/[\s.\-\u00a0\u202f]/gu, "");
  const digits = /^(?:(?:\+|00)226)?([0-9]{8})$/u.exec(number)?.[1];
  return digits === undefined ? null : `+226${digits}`;
}

/** The six digits of a code, or null. A pasted "123 456" or "123-456" is one code (ux §22). */
export function sixDigits(typed: string): string | null {
  const digits = typed.replace(/[\s.\-\u00a0\u202f]/gu, "");
  return /^[0-9]{6}$/u.test(digits) ? digits : null;
}
