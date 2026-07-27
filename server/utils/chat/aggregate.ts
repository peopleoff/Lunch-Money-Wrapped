import type { LmCategory, LmTransaction } from "../../../shared/utils/schemas";

import { shouldInclude, toCents } from "../recap";

export type SummaryGroupBy = "category" | "person" | "month";
export type SummaryTransactionType = "spending" | "income";

export type SummaryRow = {
  group: string;
  totalCents: number;
  count: number;
};

export type PersonResolver = (tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">) => string | null;

export type TrimmedTransaction = {
  date: string;
  payee: string;
  amountCents: number;
  currency: string;
  category: string | null;
  person: string | null;
};

/**
 * Aggregate transactions into rows for the chatbot's get_spending_summary
 * tool. Pure — the person resolver is injected so this is testable without
 * config or network (same pattern as buildPersonIncomeSplits).
 */
export function summarizeTransactions(
  transactions: LmTransaction[],
  categories: LmCategory[],
  groupBy: SummaryGroupBy,
  transactionType: SummaryTransactionType,
  getPerson: PersonResolver,
): SummaryRow[] {
  const categoryMap = new Map(categories.map(c => [c.id, c]));

  const filtered = transactions.filter((tx) => {
    if (!shouldInclude(tx))
      return false;
    const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
    if (cat?.exclude_from_totals)
      return false;
    if (transactionType === "income")
      return tx.to_base < 0 && cat?.is_income === true;
    return !cat?.is_income;
  });

  const totals = new Map<string, { totalCents: number; count: number }>();
  for (const tx of filtered) {
    let group: string;
    if (groupBy === "category")
      group = tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? "Uncategorized") : "Uncategorized";
    else if (groupBy === "person")
      group = getPerson(tx) ?? "Unassigned";
    else
      group = tx.date.slice(0, 7);

    const cents = transactionType === "income" ? Math.abs(toCents(tx.to_base)) : toCents(tx.to_base);
    const existing = totals.get(group) ?? { totalCents: 0, count: 0 };
    existing.totalCents += cents;
    existing.count++;
    totals.set(group, existing);
  }

  const rows = [...totals.entries()].map(([group, v]) => ({ group, ...v }));
  if (groupBy === "month")
    rows.sort((a, b) => a.group.localeCompare(b.group));
  else
    rows.sort((a, b) => b.totalCents - a.totalCents);
  return rows;
}

/**
 * Trim raw transactions to the compact row shape the get_transactions tool
 * returns, with a hard row cap so a broad query can't flood the context.
 */
export function trimTransactions(
  transactions: LmTransaction[],
  categories: LmCategory[],
  getPerson: PersonResolver,
  limit: number,
): { rows: TrimmedTransaction[]; totalMatching: number; truncated: boolean } {
  const categoryMap = new Map(categories.map(c => [c.id, c]));
  const included = transactions.filter(tx => shouldInclude(tx));

  const rows = included.slice(0, limit).map(tx => ({
    date: tx.date,
    payee: tx.payee ?? tx.original_name ?? "Unknown",
    amountCents: toCents(tx.to_base),
    currency: tx.currency,
    category: tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? null) : null,
    person: getPerson(tx),
  }));

  return { rows, totalMatching: included.length, truncated: included.length > limit };
}
