import type { LmTransaction } from "../utils/schemas";

export type PersonBreakdown = {
  name: string;
  totalCents: number;
  reimbursementCents: number;
  transactionCount: number;
  percent: number;
  topCategory: { name: string; totalCents: number } | null;
  topTransactions: { payee: string; amountCents: number; count: number }[];
};

export type PersonIncomeSplit = {
  name: string;
  incomeCents: number;
  spentCents: number;
  spentPercent: number | null; // null when incomeCents <= 0
  hasIncome: boolean;
};

export type CategoryBreakdown = {
  categoryId: number;
  name: string;
  totalCents: number;
  reimbursementCents: number;
  percent: number;
  transactionCount: number;
  topPayee: string | null;
  topTransactions: { payee: string; amountCents: number; count: number }[];
};

export type BiggestPurchase = {
  payee: string;
  amountCents: number;
  date: string;
  category: string | null;
  person: string | null;
};

export type IncomeData = {
  totalIncomeCents: number;
  totalExpenseCents: number;
  netCents: number;
  savingsRate: number;
};

export type MonthComparison = {
  previousMonth: string;
  previousTotalCents: number;
  currentTotalCents: number;
  diffCents: number;
  diffPercent: number;
};

export type CategoryAccumulator = {
  cents: number;
  count: number;
  reimbursementCents: number;
  payeeCounts: Map<string, number>;
  txs: LmTransaction[];
};

export type RecapData = {
  year: number;
  month: number;
  monthName: string;
  totalCents: number;
  totalReimbursementCents: number;
  dailyAverageCents: number;
  daysInMonth: number;
  transactionCount: number;
  hasHousehold: boolean;
  persons: PersonBreakdown[];
  personIncomeSplits: PersonIncomeSplit[];
  topCategories: CategoryBreakdown[];
  biggestPerPerson: BiggestPurchase[];
  comparison: MonthComparison | null;
  income: IncomeData | null;
};
