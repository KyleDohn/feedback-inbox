/**
 * Cleaning for message text before it reaches the model (PRD pipeline step 1).
 * Normalizes whitespace and masks email addresses and phone numbers. This is demo-grade
 * masking: fuller PII redaction is a production requirement (PRD "Not doing").
 * Email-specific stripping (headers, quoted replies, signatures) arrives with issue 04.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

// A run that starts with an optional "+" or "(", then digits joined by spaces, dots,
// dashes or parentheses. Whether it's a phone number is decided by `looksLikePhone`.
const PHONE_CANDIDATE = /(?<![\w+.])\+?\(?\d[\d \t().-]{5,}\d(?![\w])/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15; // E.164

function looksLikePhone(candidate: string): boolean {
  const digits = candidate.replace(/\D/g, "").length;
  if (digits < MIN_PHONE_DIGITS || digits > MAX_PHONE_DIGITS) return false;
  return !ISO_DATE.test(candidate);
}

function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function cleanText(raw: string): string {
  return normalizeWhitespace(raw)
    .replace(EMAIL, "[email]")
    .replace(PHONE_CANDIDATE, (m) => (looksLikePhone(m) ? "[phone]" : m));
}
