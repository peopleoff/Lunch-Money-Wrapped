import { z } from "zod";

import type { DuplicatesResponse } from "../../../shared/types/duplicates";

import { recapSlugSchema } from "../../../shared/utils/schemas";
import { accountKeyFor, filterGroupsToMonth, findDuplicateGroups, parseAmountCents } from "../../utils/duplicates";
import { fetchAllTransactions, fetchCategories, shouldInclude, toCents } from "../../utils/recap";

const querySchema = z.object({
  windowDays: z.coerce.number().int().min(0).max(14).default(3),
});

// Shift an ISO date by whole days (UTC, avoids DST surprises)
function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default defineEventHandler(async (event): Promise<DuplicatesResponse> => {
  const { year, month } = await getValidatedRouterParams(event, recapSlugSchema.parse);
  if (month < 1 || month > 12) {
    throw createError({ statusCode: 400, statusMessage: "Month must be 1-12" });
  }
  const { windowDays } = await getValidatedQuery(event, querySchema.parse);

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${daysInMonth}`;

  // Widen the fetch by the window so boundary-straddling pairs are caught
  const [transactions, categories, plaidData, manualData] = await Promise.all([
    fetchAllTransactions(shiftDate(monthStart, -windowDays), shiftDate(monthEnd, windowDays)),
    fetchCategories(),
    lunchMoneyFetch<{ plaid_accounts: { id: number; name: string; display_name: string | null }[] }>("/plaid_accounts"),
    lunchMoneyFetch<{ manual_accounts: { id: number; name: string }[] }>("/manual_accounts"),
  ]);

  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  const accountNames = new Map<string, string>();
  for (const a of plaidData.plaid_accounts) {
    accountNames.set(`p${a.id}`, a.display_name || a.name);
  }
  for (const a of manualData.manual_accounts) {
    accountNames.set(`m${a.id}`, a.name);
  }

  const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const scannedCount = transactions.filter(tx => shouldInclude(tx) && tx.date.startsWith(monthPrefix)).length;

  const rawGroups = filterGroupsToMonth(findDuplicateGroups(transactions, { windowDays }), year, month);

  const groups = rawGroups
    .map((group) => {
      const first = group[0]!;
      return {
        payee: first.payee ?? first.original_name ?? "Unknown",
        amountCents: Math.abs(parseAmountCents(first.amount)),
        currency: first.currency,
        accountName: accountNames.get(accountKeyFor(first)) ?? null,
        transactions: group.map(tx => ({
          id: tx.id,
          date: tx.date,
          payee: tx.payee ?? tx.original_name,
          originalName: tx.original_name,
          categoryName: tx.category_id !== null ? categoryNames.get(tx.category_id) ?? null : null,
          status: tx.status,
          notes: tx.notes,
        })),
      };
    })
    .sort((a, b) => b.amountCents - a.amountCents);

  const potentialDoubleCountCents = rawGroups.reduce(
    (sum, group) => sum + (group.length - 1) * Math.abs(toCents(group[0]!.to_base)),
    0,
  );

  return { year, month, windowDays, scannedCount, potentialDoubleCountCents, groups };
});
