import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { fetchAllTransactions, fetchCategories } from "../recap";
import { summarizeTransactions, trimTransactions } from "./aggregate";

// getPersonForTransaction and lunchMoneyFetch are auto-imported from server/utils

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

function toolError(err: unknown): string {
  const message = err instanceof Error ? err.message : "Unknown error";
  return JSON.stringify({ error: `Lunch Money request failed: ${message}` });
}

export function buildChatTools() {
  const getSpendingSummary = betaZodTool({
    name: "get_spending_summary",
    description: "Aggregate spending or income totals over a date range, grouped by category, person, or month. Call this for any question about totals, breakdowns, comparisons, or trends (e.g. 'how much on restaurants in March', 'who spent more', 'income vs last month'). Prefer this over get_transactions.",
    inputSchema: z.object({
      start_date: dateSchema.describe("Inclusive range start, YYYY-MM-DD"),
      end_date: dateSchema.describe("Inclusive range end, YYYY-MM-DD"),
      group_by: z.enum(["category", "person", "month"]).describe("How to group the totals"),
      transaction_type: z.enum(["spending", "income"]).default("spending").describe("Aggregate expenses (default) or income"),
    }),
    run: async ({ start_date, end_date, group_by, transaction_type }) => {
      try {
        const [transactions, categories] = await Promise.all([
          fetchAllTransactions(start_date, end_date),
          fetchCategories(),
        ]);
        const rows = summarizeTransactions(transactions, categories, group_by, transaction_type, getPersonForTransaction);
        return JSON.stringify({ start_date, end_date, group_by, transaction_type, unit: "cents", rows });
      }
      catch (err) {
        return toolError(err);
      }
    },
  });

  const getTransactions = betaZodTool({
    name: "get_transactions",
    description: "List individual transactions in a date range, optionally filtered by category name, person, or account id. Call this only when the user asks about specific line items or payees (e.g. 'show me those Amazon charges'). Results are capped at 200 rows — narrow the filters if truncated.",
    inputSchema: z.object({
      start_date: dateSchema.describe("Inclusive range start, YYYY-MM-DD"),
      end_date: dateSchema.describe("Inclusive range end, YYYY-MM-DD"),
      category: z.string().optional().describe("Filter by category name (case-insensitive exact match)"),
      person: z.string().optional().describe("Filter by household member name"),
      account_id: z.number().optional().describe("Filter by Lunch Money account id (matches either bank-synced or manual account ids; if the two sequences collide, results may include both accounts)"),
      limit: z.number().int().min(1).max(200).default(50).describe("Max rows to return (default 50, max 200)"),
    }),
    run: async ({ start_date, end_date, category, person, account_id, limit }) => {
      try {
        const [transactions, categories] = await Promise.all([
          fetchAllTransactions(start_date, end_date),
          fetchCategories(),
        ]);

        const categoryIds = category
          ? new Set(categories.filter(c => c.name.toLowerCase() === category.toLowerCase()).map(c => c.id))
          : null;

        const filtered = transactions.filter((tx) => {
          if (categoryIds && (!tx.category_id || !categoryIds.has(tx.category_id)))
            return false;
          if (person && getPersonForTransaction(tx)?.toLowerCase() !== person.toLowerCase())
            return false;
          if (account_id !== undefined && tx.plaid_account_id !== account_id && tx.manual_account_id !== account_id)
            return false;
          return true;
        });

        const result = trimTransactions(filtered, categories, getPersonForTransaction, limit);
        return JSON.stringify({
          start_date,
          end_date,
          unit: "cents",
          totalMatching: result.totalMatching,
          truncated: result.truncated,
          note: result.truncated ? "Results truncated — narrow the date range or filters for the rest." : undefined,
          rows: result.rows,
        });
      }
      catch (err) {
        return toolError(err);
      }
    },
  });

  const getCategories = betaZodTool({
    name: "get_categories",
    description: "List all Lunch Money categories with their income/excluded flags. Call this before filtering by category to get exact names.",
    inputSchema: z.object({}),
    run: async () => {
      try {
        const categories = await fetchCategories();
        return JSON.stringify(categories.map(c => ({
          id: c.id,
          name: c.name,
          is_income: c.is_income,
          exclude_from_totals: c.exclude_from_totals,
        })));
      }
      catch (err) {
        return toolError(err);
      }
    },
  });

  const getAccounts = betaZodTool({
    name: "get_accounts",
    description: "List all accounts (bank-synced and manual) with their ids, names, and which household member they belong to. Call this for questions about accounts or balances-by-owner, or to resolve an account_id filter.",
    inputSchema: z.object({}),
    run: async () => {
      try {
        const [plaidData, manualData] = await Promise.all([
          lunchMoneyFetch<{ plaid_accounts: any[] }>("/plaid_accounts"),
          lunchMoneyFetch<{ manual_accounts: any[] }>("/manual_accounts"),
        ]);
        const toRow = (a: any, source: string) => ({
          id: a.id,
          name: a.display_name ?? a.name,
          institution: a.institution_name ?? null,
          type: a.type,
          source,
          person: getPersonForTransaction({ plaid_account_id: source === "plaid" ? a.id : null, manual_account_id: source === "manual" ? a.id : null }),
        });
        return JSON.stringify([
          ...plaidData.plaid_accounts.map(a => toRow(a, "plaid")),
          ...manualData.manual_accounts.map(a => toRow(a, "manual")),
        ]);
      }
      catch (err) {
        return toolError(err);
      }
    },
  });

  const getRecurring = betaZodTool({
    name: "get_recurring",
    description: "List recurring items (subscriptions, bills, recurring income) known to Lunch Money. Call this for questions about subscriptions, bills, or recurring charges.",
    inputSchema: z.object({
      start_date: dateSchema.optional().describe("Optional range start, YYYY-MM-DD"),
      end_date: dateSchema.optional().describe("Optional range end, YYYY-MM-DD"),
    }),
    run: async ({ start_date, end_date }) => {
      try {
        const query: Record<string, string> = {};
        if (start_date)
          query.start_date = start_date;
        if (end_date)
          query.end_date = end_date;
        const data = await lunchMoneyFetch<unknown>("/recurring", query);
        return JSON.stringify(data);
      }
      catch (err) {
        return toolError(err);
      }
    },
  });

  return [getSpendingSummary, getTransactions, getCategories, getAccounts, getRecurring];
}
