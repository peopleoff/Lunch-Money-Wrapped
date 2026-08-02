import type { LmTransaction } from "../../shared/utils/schemas";

import { shouldInclude } from "./recap";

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

/**
 * Find suspected duplicate clusters: same account, currency, exact amount,
 * and normalized payee, with each transaction within windowDays of the
 * previous one in the cluster (0 = same day only). Pure — no fetching.
 */
export function findDuplicateGroups(
  transactions: LmTransaction[],
  opts: { windowDays: number },
): LmTransaction[][] {
  const buckets = new Map<string, LmTransaction[]>();
  for (const tx of transactions) {
    if (!shouldInclude(tx))
      continue;
    const payee = normalizePayee(tx.payee ?? tx.original_name ?? "");
    const key = `${accountKeyFor(tx)}|${tx.currency}|${parseAmountCents(tx.amount)}|${payee}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(tx);
    buckets.set(key, bucket);
  }

  const groups: LmTransaction[][] = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < 2)
      continue;
    const sorted = [...bucket].sort((a, b) => a.date.localeCompare(b.date));
    let cluster: LmTransaction[] = [sorted[0]!];
    for (const tx of sorted.slice(1)) {
      if (dayDiff(cluster[cluster.length - 1]!.date, tx.date) <= opts.windowDays) {
        cluster.push(tx);
      }
      else {
        if (cluster.length >= 2)
          groups.push(cluster);
        cluster = [tx];
      }
    }
    if (cluster.length >= 2)
      groups.push(cluster);
  }
  return groups;
}

/**
 * Keep only groups with at least one transaction inside the target month.
 * The scan fetches a widened date range so boundary pairs are caught; this
 * drops groups that live entirely in the padding.
 */
export function filterGroupsToMonth(
  groups: LmTransaction[][],
  year: number,
  month: number,
): LmTransaction[][] {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return groups.filter(group => group.some(tx => tx.date.startsWith(prefix)));
}
