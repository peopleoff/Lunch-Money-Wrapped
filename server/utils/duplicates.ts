import type { LmTransaction } from "../../shared/utils/schemas";

/**
 * Normalize a payee for duplicate matching: lowercase, strip punctuation,
 * collapse whitespace, and drop a trailing all-digit token (store numbers
 * like "STARBUCKS #1234"). An all-digit payee is kept as-is.
 */
export function normalizePayee(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+\d+$/, "");
}

// Original-currency amount, not to_base — exchange rates drift day to day.
export function parseAmountCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}

export function accountKeyFor(tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">): string {
  if (tx.plaid_account_id !== null)
    return `p${tx.plaid_account_id}`;
  if (tx.manual_account_id !== null)
    return `m${tx.manual_account_id}`;
  return "none";
}

export function dayDiff(earlierIso: string, laterIso: string): number {
  return Math.round((Date.parse(laterIso) - Date.parse(earlierIso)) / 86_400_000);
}
