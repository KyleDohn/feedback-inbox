import type { Alignment } from "./align";

export type MessageExtraction = {
  id: string;
  goldCount: number;
  extractedCount: number;
  alignment: Alignment;
};

export type ExtractionMetrics = {
  /** Gold requests nothing was aligned to, over all gold requests (PRD target ≤ 5%). */
  missedRequestRate: number;
  /** Gold non-request messages that produced at least one request (PRD target ≤ 10%). */
  falseRequestRate: number;
  /** Messages with exactly the gold number of requests (PRD target ≥ 90%). */
  countAccuracy: number;
  goldRequests: number;
  missedRequests: number;
  /** Extracted requests aligned to no gold request, in any message. */
  extraRequests: number;
  nonRequestMessages: number;
  falseRequestMessages: number;
  /** Messages with a missed or extra request, for the terminal summary. */
  messagesWithMisses: string[];
};

const rate = (n: number, d: number, empty: number) => (d === 0 ? empty : n / d);

export function extractionMetrics(messages: MessageExtraction[]): ExtractionMetrics {
  const goldRequests = sum(messages.map((m) => m.goldCount));
  const missedRequests = sum(messages.map((m) => m.alignment.missedGold.length));
  const extraRequests = sum(messages.map((m) => m.alignment.extraExtracted.length));
  const nonRequest = messages.filter((m) => m.goldCount === 0);
  const falseRequestMessages = nonRequest.filter((m) => m.extractedCount > 0).length;
  const countRight = messages.filter((m) => m.extractedCount === m.goldCount).length;
  return {
    missedRequestRate: rate(missedRequests, goldRequests, 0),
    falseRequestRate: rate(falseRequestMessages, nonRequest.length, 0),
    countAccuracy: rate(countRight, messages.length, 1),
    goldRequests,
    missedRequests,
    extraRequests,
    nonRequestMessages: nonRequest.length,
    falseRequestMessages,
    messagesWithMisses: messages
      .filter((m) => m.alignment.missedGold.length > 0 || m.alignment.extraExtracted.length > 0)
      .map((m) => m.id),
  };
}

export type SignatureCheck = { id: string; cleanBody: string; signature: string[]; requestTexts: string[] };

/** Emails whose signature (name, title, address) survived cleaning or leaked into a request. */
export function signatureLeaks(emails: SignatureCheck[]) {
  const withSignature = emails.filter((e) => e.signature.length > 0);
  const holds = (text: string, signature: string[]) => signature.some((s) => text.toLowerCase().includes(s.toLowerCase()));
  const cleanBodyLeaks = withSignature.filter((e) => holds(e.cleanBody, e.signature)).map((e) => e.id);
  return {
    emailsWithSignature: withSignature.length,
    cleanBodyLeaks,
    requestLeaks: withSignature.filter((e) => e.requestTexts.some((t) => holds(t, e.signature))).map((e) => e.id),
    cleanBodyLeakRate: rate(cleanBodyLeaks.length, withSignature.length, 0),
  };
}

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** Quotes the model returned that aren't the customer's words as they appear in the cleaned text (D-042). */
export function quoteFidelity(items: { messageId: string; quote: string; cleanBody: string }[]) {
  const notFound = items
    .filter((i) => !normalize(i.cleanBody).includes(normalize(i.quote)))
    .map(({ messageId, quote }) => ({ messageId, quote }));
  return { quotes: items.length, notFound, notFoundRate: rate(notFound.length, items.length, 0) };
}

function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}
