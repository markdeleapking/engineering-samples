/**
 * password-policy.ts: one password rule shared by the browser and the server.
 *
 * Why it is built this way: when a form hint, the HTML pattern attribute and the server check are written
 * separately they drift apart, and people get told a password is fine and then rejected. Here the rule lives in
 * one pure module with no imports, so the same constants feed the form hint, the pattern attribute and the
 * server validation. The rule applies to NEW passwords only (register, reset, change). Sign-in never applies it,
 * so older passwords keep working.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128; // bounds the work a hashing step can be asked to do
export const PASSWORD_HINT = "At least 8 characters, with a letter, a number and a special character.";
export const PASSWORD_POLICY_MESSAGE =
  "Password must be at least 8 characters, with a letter, a number and a special character";

/** For the HTML pattern attribute (the browser anchors it). Same rule as checkPassword below. */
export const PASSWORD_PATTERN = "(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9\\s]).{8,}";

const HAS_LETTER = /[A-Za-z]/;
const HAS_NUMBER = /[0-9]/;
const HAS_SPECIAL = /[^A-Za-z0-9\s]/;

export type PasswordCheck = { ok: true } | { ok: false; reason: "too_short" | "too_long" | "missing_letter" | "missing_number" | "missing_special" };

/** Returns the first rule a password breaks, so a form can point at exactly one thing to fix. */
export function checkPassword(password: string): PasswordCheck {
  if (password.length < PASSWORD_MIN_LENGTH) return { ok: false, reason: "too_short" };
  if (password.length > PASSWORD_MAX_LENGTH) return { ok: false, reason: "too_long" };
  if (!HAS_LETTER.test(password)) return { ok: false, reason: "missing_letter" };
  if (!HAS_NUMBER.test(password)) return { ok: false, reason: "missing_number" };
  if (!HAS_SPECIAL.test(password)) return { ok: false, reason: "missing_special" };
  return { ok: true };
}
