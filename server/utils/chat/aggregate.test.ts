import { describe, expect, it } from "vitest";

import type { LmCategory, LmTransaction } from "../../../shared/utils/schemas";

import { summarizeTransactions, trimTransactions } from "./aggregate";

// Transaction factory with the defaults shouldInclude() accepts.
function tx(overrides: Partial<LmTransaction>): LmTransaction {
  return {
    id: 1,
    date: "2026-03-05",
    amount: "10",
    currency: "usd",
    to_base: 10,
    payee: "Store",
    original_name: null,
    category_id: null,
    notes: null,
    status: "reviewed",
    is_pending: false,
    is_split_parent: false,
    split_parent_id: null,
    is_group_parent: false,
    group_parent_id: null,
    plaid_account_id: 1,
    manual_account_id: null,
    tag_ids: [],
    ...overrides,
  };
}

function cat(overrides: Partial<LmCategory>): LmCategory {
  return {
    id: 10,
    name: "Groceries",
    is_income: false,
    exclude_from_budget: false,
    exclude_from_totals: false,
    is_group: false,
    group_id: null,
    ...overrides,
  };
}

const categories = [
  cat({ id: 10, name: "Groceries" }),
  cat({ id: 11, name: "Restaurants" }),
  cat({ id: 12, name: "Paycheck", is_income: true }),
  cat({ id: 13, name: "Transfers", exclude_from_totals: true }),
];

function getPerson(t: { plaid_account_id: number | null; manual_account_id: number | null }) {
  const id = t.plaid_account_id ?? t.manual_account_id;
  return id === 1 ? "Ruslan" : id === 2 ? "Wife" : null;
}

describe("summarizeTransactions", () => {
  it("groups spending by category, sorted by total desc, excluding income and excluded categories", () => {
    const txs = [
      tx({ id: 1, category_id: 10, to_base: 20 }),
      tx({ id: 2, category_id: 10, to_base: 30 }),
      tx({ id: 3, category_id: 11, to_base: 80 }),
      tx({ id: 4, category_id: 12, to_base: -500 }), // income — excluded from spending
      tx({ id: 5, category_id: 13, to_base: 40 }), // exclude_from_totals — excluded
    ];

    const rows = summarizeTransactions(txs, categories, "category", "spending", getPerson);

    expect(rows).toEqual([
      { group: "Restaurants", totalCents: 8000, count: 1 },
      { group: "Groceries", totalCents: 5000, count: 2 },
    ]);
  });

  it("skips pending, group-child, and split-parent transactions", () => {
    const txs = [
      tx({ id: 1, category_id: 10, to_base: 10 }),
      tx({ id: 2, category_id: 10, to_base: 10, is_pending: true }),
      tx({ id: 3, category_id: 10, to_base: 10, group_parent_id: 99 }),
      tx({ id: 4, category_id: 10, to_base: 10, is_split_parent: true }),
    ];

    const rows = summarizeTransactions(txs, categories, "category", "spending", getPerson);

    expect(rows).toEqual([{ group: "Groceries", totalCents: 1000, count: 1 }]);
  });

  it("groups by person with an Unassigned bucket and Uncategorized fallback", () => {
    const txs = [
      tx({ id: 1, to_base: 10, plaid_account_id: 1 }),
      tx({ id: 2, to_base: 20, plaid_account_id: 2 }),
      tx({ id: 3, to_base: 5, plaid_account_id: 9 }), // unmapped account
    ];

    const byPerson = summarizeTransactions(txs, categories, "person", "spending", getPerson);
    expect(byPerson).toEqual([
      { group: "Wife", totalCents: 2000, count: 1 },
      { group: "Ruslan", totalCents: 1000, count: 1 },
      { group: "Unassigned", totalCents: 500, count: 1 },
    ]);

    const byCategory = summarizeTransactions(txs, categories, "category", "spending", getPerson);
    expect(byCategory).toEqual([{ group: "Uncategorized", totalCents: 3500, count: 3 }]);
  });

  it("groups by month in chronological order", () => {
    const txs = [
      tx({ id: 1, date: "2026-03-05", category_id: 10, to_base: 10 }),
      tx({ id: 2, date: "2026-01-15", category_id: 10, to_base: 20 }),
      tx({ id: 3, date: "2026-01-20", category_id: 11, to_base: 5 }),
    ];

    const rows = summarizeTransactions(txs, categories, "month", "spending", getPerson);

    expect(rows).toEqual([
      { group: "2026-01", totalCents: 2500, count: 2 },
      { group: "2026-03", totalCents: 1000, count: 1 },
    ]);
  });

  it("income mode sums only income-category negative transactions as positive cents", () => {
    const txs = [
      tx({ id: 1, category_id: 12, to_base: -500 }),
      tx({ id: 2, category_id: 12, to_base: -250.5, plaid_account_id: 2 }),
      tx({ id: 3, category_id: 10, to_base: 40 }), // spending — excluded
      tx({ id: 4, category_id: 12, to_base: 30 }), // positive in income category — excluded
    ];

    const rows = summarizeTransactions(txs, categories, "person", "income", getPerson);

    expect(rows).toEqual([
      { group: "Ruslan", totalCents: 50000, count: 1 },
      { group: "Wife", totalCents: 25050, count: 1 },
    ]);
  });
});

describe("trimTransactions", () => {
  it("trims fields and resolves category and person names", () => {
    const txs = [
      tx({ id: 1, category_id: 10, to_base: 12.34, payee: "Safeway" }),
      tx({ id: 2, category_id: null, to_base: 5, payee: null, original_name: "SQ *COFFEE", plaid_account_id: 9 }),
    ];

    const result = trimTransactions(txs, categories, getPerson, 200);

    expect(result).toEqual({
      totalMatching: 2,
      truncated: false,
      rows: [
        { date: "2026-03-05", payee: "Safeway", amountCents: 1234, currency: "usd", category: "Groceries", person: "Ruslan" },
        { date: "2026-03-05", payee: "SQ *COFFEE", amountCents: 500, currency: "usd", category: null, person: null },
      ],
    });
  });

  it("caps rows at the limit and reports truncation", () => {
    const txs = Array.from({ length: 250 }, (_, i) => tx({ id: i, category_id: 10 }));

    const result = trimTransactions(txs, categories, getPerson, 200);

    expect(result.rows).toHaveLength(200);
    expect(result.totalMatching).toBe(250);
    expect(result.truncated).toBe(true);
  });

  it("excludes pending/group-child/split-parent rows", () => {
    const txs = [
      tx({ id: 1 }),
      tx({ id: 2, is_pending: true }),
      tx({ id: 3, group_parent_id: 4 }),
    ];

    const result = trimTransactions(txs, categories, getPerson, 200);

    expect(result.rows).toHaveLength(1);
    expect(result.totalMatching).toBe(1);
  });
});
