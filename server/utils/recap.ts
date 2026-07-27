import type { CategoriesResponse, TransactionsResponse } from "../../shared/types/lunchmoney";
import type { BiggestPurchase, CategoryAccumulator, CategoryBreakdown, IncomeData, MonthComparison, PersonBreakdown, PersonIncomeSplit, RecapData } from "../../shared/types/recap";
import type { LmCategory, LmTransaction } from "../../shared/utils/schemas";

// getMonthName is auto-imported from shared/utils/constants
// getHasHousehold, getPersonNames, getPersonForTransaction are auto-imported from server/utils/config

export async function fetchAllTransactions(startDate: string, endDate: string): Promise<LmTransaction[]> {
  const all: LmTransaction[] = [];
  let offset = 0;
  const limit = 2000;

  while (true) {
    const data = await lunchMoneyFetch<TransactionsResponse>("/transactions", {
      start_date: startDate,
      end_date: endDate,
      limit,
      offset,
    });

    all.push(...data.transactions);

    if (!data.has_more)
      break;
    offset += limit;
  }

  return all;
}

export async function fetchCategories(): Promise<LmCategory[]> {
  const data = await lunchMoneyFetch<CategoriesResponse>("/categories", {
    format: "flattened",
  });
  return data.categories;
}

export function toCents(toBase: number): number {
  return Math.round(toBase * 100);
}

export function shouldInclude(tx: LmTransaction): boolean {
  // Skip pending transactions
  if (tx.is_pending)
    return false;
  // Skip group children (we count the group parent instead)
  if (tx.group_parent_id !== null)
    return false;
  // Skip split parents (we count split children instead)
  if (tx.is_split_parent)
    return false;
  return true;
}

export type TxForPersonSplit = Pick<LmTransaction, "to_base" | "plaid_account_id" | "manual_account_id">;

/**
 * Group expense and income transactions per person and compute each person's
 * spend as a percent of their own income. Pure — the person resolver is
 * injected so this is testable without config or network.
 */
export function buildPersonIncomeSplits(
  personNames: string[],
  expenses: TxForPersonSplit[],
  incomeTransactions: TxForPersonSplit[],
  getPerson: (tx: TxForPersonSplit) => string | null,
): PersonIncomeSplit[] {
  const spendCentsByPerson = new Map<string, number>();
  for (const tx of expenses) {
    const person = getPerson(tx);
    if (person === null)
      continue;
    spendCentsByPerson.set(person, (spendCentsByPerson.get(person) ?? 0) + toCents(tx.to_base));
  }

  const incomeCentsByPerson = new Map<string, number>();
  for (const tx of incomeTransactions) {
    const person = getPerson(tx);
    if (person === null)
      continue;
    incomeCentsByPerson.set(person, (incomeCentsByPerson.get(person) ?? 0) + Math.abs(toCents(tx.to_base)));
  }

  return personNames
    .map((name) => {
      const incomeCents = incomeCentsByPerson.get(name) ?? 0;
      const spentCents = spendCentsByPerson.get(name) ?? 0;
      const hasIncome = incomeCents > 0;
      return {
        name,
        incomeCents,
        spentCents,
        spentPercent: hasIncome ? Math.round((spentCents / incomeCents) * 100) : null,
        hasIncome,
      };
    })
    .filter(p => p.hasIncome || p.spentCents !== 0);
}

export async function computeRecap(year: number, month: number): Promise<RecapData> {
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const endDate = `${year}-${String(month).padStart(2, "0")}-${daysInMonth}`;

  const [transactions, categories] = await Promise.all([
    fetchAllTransactions(startDate, endDate),
    fetchCategories(),
  ]);

  const categoryMap = new Map(categories.map(c => [c.id, c]));

  // Filter to relevant expense transactions
  // Also skip income categories and unmapped accounts (when household is configured)
  const hasHousehold = getHasHousehold();
  const expenses = transactions.filter((tx) => {
    if (!shouldInclude(tx))
      return false;
    if (tx.category_id) {
      const cat = categoryMap.get(tx.category_id);
      if (cat?.is_income)
        return false;
      if (cat?.exclude_from_totals)
        return false;
    }
    // When household is configured, exclude transactions from unmapped accounts
    if (hasHousehold && getPersonForTransaction(tx) === null)
      return false;
    return true;
  });

  // Total spending
  const totalCents = expenses.reduce((sum, tx) => sum + toCents(tx.to_base), 0);
  const totalReimbursementCents = expenses
    .filter(tx => tx.to_base < 0)
    .reduce((sum, tx) => sum + Math.abs(toCents(tx.to_base)), 0);
  const dailyAverageCents = daysInMonth > 0 ? Math.round(totalCents / daysInMonth) : 0;

  // Per-person breakdown (only when household config exists)
  let persons: PersonBreakdown[] = [];
  if (hasHousehold) {
    const personTotals = new Map<string, { cents: number; count: number; reimbursementCents: number }>();
    const personTransactions = new Map<string, LmTransaction[]>();
    for (const tx of expenses) {
      const person = getPersonForTransaction(tx)!;
      const existing = personTotals.get(person) ?? { cents: 0, count: 0, reimbursementCents: 0 };
      existing.cents += toCents(tx.to_base);
      existing.count++;
      if (tx.to_base < 0) {
        existing.reimbursementCents += Math.abs(toCents(tx.to_base));
      }
      personTotals.set(person, existing);

      const txList = personTransactions.get(person) ?? [];
      txList.push(tx);
      personTransactions.set(person, txList);
    }

    persons = getPersonNames()
      .map((name) => {
        const txs = personTransactions.get(name) ?? [];

        // Top category by total spend
        const catTotals = new Map<number, number>();
        for (const tx of txs) {
          if (tx.category_id) {
            catTotals.set(tx.category_id, (catTotals.get(tx.category_id) ?? 0) + toCents(tx.to_base));
          }
        }
        let topCategory: PersonBreakdown["topCategory"] = null;
        for (const [catId, cents] of catTotals) {
          if (!topCategory || cents > topCategory.totalCents) {
            topCategory = { name: categoryMap.get(catId)?.name ?? "Uncategorized", totalCents: cents };
          }
        }

        // Top 3 transactions grouped by payee
        const payeeTotals = new Map<string, { amountCents: number; count: number }>();
        for (const tx of txs) {
          const payee = tx.payee ?? tx.original_name ?? "Unknown";
          const existing = payeeTotals.get(payee) ?? { amountCents: 0, count: 0 };
          existing.amountCents += toCents(tx.to_base);
          existing.count++;
          payeeTotals.set(payee, existing);
        }
        const topTransactions = [...payeeTotals.entries()]
          .sort((a, b) => b[1].amountCents - a[1].amountCents)
          .slice(0, 3)
          .map(([payee, { amountCents, count }]) => ({ payee, amountCents, count }));

        return {
          name,
          totalCents: personTotals.get(name)?.cents ?? 0,
          reimbursementCents: personTotals.get(name)?.reimbursementCents ?? 0,
          transactionCount: personTotals.get(name)?.count ?? 0,
          percent: totalCents > 0 ? Math.round(((personTotals.get(name)?.cents ?? 0) / totalCents) * 100) : 0,
          topCategory,
          topTransactions,
        };
      })
      .filter(p => p.totalCents > 0);
  }

  // Top categories
  const categoryTotals = new Map<number, CategoryAccumulator>();
  for (const tx of expenses) {
    if (tx.category_id) {
      const existing: CategoryAccumulator = categoryTotals.get(tx.category_id) ?? { cents: 0, count: 0, reimbursementCents: 0, payeeCounts: new Map(), txs: [] };
      existing.cents += toCents(tx.to_base);
      existing.count++;
      if (tx.to_base < 0) {
        existing.reimbursementCents += Math.abs(toCents(tx.to_base));
      }
      const payee = tx.payee ?? tx.original_name ?? "Unknown";
      existing.payeeCounts.set(payee, (existing.payeeCounts.get(payee) ?? 0) + 1);
      existing.txs.push(tx);
      categoryTotals.set(tx.category_id, existing);
    }
  }

  const topCategories: CategoryBreakdown[] = [...categoryTotals.entries()]
    .sort((a, b) => b[1].cents - a[1].cents)
    .slice(0, 5)
    .map(([catId, data]) => {
      let topPayee: string | null = null;
      let maxCount = 0;
      for (const [payee, count] of data.payeeCounts) {
        if (count > maxCount) {
          maxCount = count;
          topPayee = payee;
        }
      }
      const catPayeeTotals = new Map<string, { amountCents: number; count: number }>();
      for (const tx of data.txs) {
        const payee = tx.payee ?? tx.original_name ?? "Unknown";
        const existing = catPayeeTotals.get(payee) ?? { amountCents: 0, count: 0 };
        existing.amountCents += toCents(tx.to_base);
        existing.count++;
        catPayeeTotals.set(payee, existing);
      }
      const topTransactions = [...catPayeeTotals.entries()]
        .sort((a, b) => b[1].amountCents - a[1].amountCents)
        .slice(0, 3)
        .map(([payee, { amountCents, count }]) => ({ payee, amountCents, count }));

      return {
        categoryId: catId,
        name: categoryMap.get(catId)?.name ?? "Uncategorized",
        totalCents: data.cents,
        reimbursementCents: data.reimbursementCents,
        percent: totalCents > 0 ? Math.round((data.cents / totalCents) * 100) : 0,
        transactionCount: data.count,
        topPayee,
        topTransactions,
      };
    });

  // Biggest purchase(s)
  let biggestPerPerson: BiggestPurchase[] = [];
  if (hasHousehold) {
    const biggestByPerson = new Map<string, BiggestPurchase>();
    for (const tx of expenses) {
      const cents = toCents(tx.to_base);
      const person = getPersonForTransaction(tx)!;
      const current = biggestByPerson.get(person);
      if (!current || cents > current.amountCents) {
        biggestByPerson.set(person, {
          payee: tx.payee ?? tx.original_name ?? "Unknown",
          amountCents: cents,
          date: tx.date,
          category: tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? null) : null,
          person,
        });
      }
    }
    biggestPerPerson = getPersonNames()
      .filter(name => biggestByPerson.has(name))
      .map(name => biggestByPerson.get(name)!);
  }
  else if (expenses.length > 0) {
    // No household — find single biggest purchase overall
    let biggest: BiggestPurchase | null = null;
    for (const tx of expenses) {
      const cents = toCents(tx.to_base);
      if (!biggest || cents > biggest.amountCents) {
        biggest = {
          payee: tx.payee ?? tx.original_name ?? "Unknown",
          amountCents: cents,
          date: tx.date,
          category: tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? null) : null,
          person: null,
        };
      }
    }
    if (biggest)
      biggestPerPerson = [biggest];
  }

  // Income computation — only count transactions in income categories
  const incomeTransactions = transactions.filter((tx) => {
    if (!shouldInclude(tx))
      return false;
    if (tx.to_base >= 0)
      return false; // income = negative to_base
    if (!tx.category_id)
      return false;
    const cat = categoryMap.get(tx.category_id);
    if (!cat?.is_income)
      return false;
    if (cat?.exclude_from_totals)
      return false;
    if (hasHousehold && getPersonForTransaction(tx) === null)
      return false;
    return true;
  });

  const totalIncomeCents = incomeTransactions.reduce((sum, tx) => sum + Math.abs(toCents(tx.to_base)), 0);
  let income: IncomeData | null = null;
  if (totalIncomeCents > 0) {
    const netCents = totalIncomeCents - totalCents;
    income = {
      totalIncomeCents,
      totalExpenseCents: totalCents,
      netCents,
      savingsRate: Math.round((netCents / totalIncomeCents) * 100),
    };
  }

  // Per-person spend vs. own income (only when household config exists)
  let personIncomeSplits: PersonIncomeSplit[] = [];
  if (hasHousehold) {
    personIncomeSplits = buildPersonIncomeSplits(
      getPersonNames(),
      expenses,
      incomeTransactions,
      getPersonForTransaction,
    );
  }

  return {
    year,
    month,
    monthName: getMonthName(month),
    totalCents,
    totalReimbursementCents,
    dailyAverageCents,
    daysInMonth,
    transactionCount: expenses.length,
    hasHousehold,
    persons,
    personIncomeSplits,
    topCategories,
    biggestPerPerson,
    comparison: null, // Filled in by the API route handler
    income,
  };
}

export async function computeComparison(current: RecapData, year: number, month: number): Promise<MonthComparison | null> {
  // Previous month
  let prevYear = year;
  let prevMonth = month - 1;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear--;
  }

  const prevDays = new Date(prevYear, prevMonth, 0).getDate();
  const prevStart = `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
  const prevEnd = `${prevYear}-${String(prevMonth).padStart(2, "0")}-${prevDays}`;

  const prevTransactions = await fetchAllTransactions(prevStart, prevEnd);
  const categories = await fetchCategories();
  const categoryMap = new Map(categories.map(c => [c.id, c]));

  const hasHousehold = getHasHousehold();
  const prevExpenses = prevTransactions.filter((tx) => {
    if (!shouldInclude(tx))
      return false;
    if (tx.category_id) {
      const cat = categoryMap.get(tx.category_id);
      if (cat?.is_income)
        return false;
      if (cat?.exclude_from_totals)
        return false;
    }
    if (hasHousehold && getPersonForTransaction(tx) === null)
      return false;
    return true;
  });

  const prevTotalCents = prevExpenses.reduce((sum, tx) => sum + toCents(tx.to_base), 0);
  if (prevTotalCents === 0 || prevExpenses.length < 5)
    return null;

  const diffCents = current.totalCents - prevTotalCents;
  const diffPercent = Math.round((diffCents / prevTotalCents) * 100);

  return {
    previousMonth: `${getMonthName(prevMonth)} ${prevYear}`,
    previousTotalCents: prevTotalCents,
    currentTotalCents: current.totalCents,
    diffCents,
    diffPercent,
  };
}
