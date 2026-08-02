import { describe, expect, it } from "vitest";

import type { LmTransaction } from "../../shared/utils/schemas";

import { accountKeyFor, dayDiff, filterGroupsToMonth, findDuplicateGroups, normalizePayee, parseAmountCents } from "./duplicates";

describe("normalizePayee", () => {
  it("lowercases and trims", () => {
    expect(normalizePayee("  Starbucks  ")).toBe("starbucks");
  });

  it("strips punctuation and collapses whitespace", () => {
    expect(normalizePayee("AMZN Mktp*US - Order")).toBe("amzn mktp us order");
  });

  it("removes trailing store numbers", () => {
    expect(normalizePayee("STARBUCKS #1234")).toBe("starbucks");
    expect(normalizePayee("Walmart 5501")).toBe("walmart");
  });

  it("keeps digits that are not a trailing token", () => {
    expect(normalizePayee("7-Eleven")).toBe("7 eleven");
  });

  it("does not empty an all-digit payee", () => {
    expect(normalizePayee("1234")).toBe("1234");
  });
});

describe("parseAmountCents", () => {
  it("parses decimal strings to integer cents", () => {
    expect(parseAmountCents("12.34")).toBe(1234);
    expect(parseAmountCents("-5.00")).toBe(-500);
  });

  it("avoids float drift", () => {
    expect(parseAmountCents("19.99")).toBe(1999);
  });
});

describe("accountKeyFor", () => {
  it("prefixes plaid and manual ids distinctly", () => {
    expect(accountKeyFor({ plaid_account_id: 7, manual_account_id: null })).toBe("p7");
    expect(accountKeyFor({ plaid_account_id: null, manual_account_id: 7 })).toBe("m7");
  });

  it("buckets accountless transactions under a shared key", () => {
    expect(accountKeyFor({ plaid_account_id: null, manual_account_id: null })).toBe("none");
  });
});

describe("dayDiff", () => {
  it("returns whole days between ISO dates", () => {
    expect(dayDiff("2026-07-01", "2026-07-04")).toBe(3);
    expect(dayDiff("2026-07-31", "2026-08-01")).toBe(1);
    expect(dayDiff("2026-07-10", "2026-07-10")).toBe(0);
  });
});

let nextId = 1;
function tx(overrides: Partial<LmTransaction> = {}): LmTransaction {
  return {
    id: nextId++,
    date: "2026-07-10",
    amount: "12.34",
    currency: "usd",
    to_base: 12.34,
    payee: "Starbucks",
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

describe("findDuplicateGroups", () => {
  it("groups same account/amount/payee within the window", () => {
    const a = tx({ date: "2026-07-10" });
    const b = tx({ date: "2026-07-12" });
    const groups = findDuplicateGroups([a, b], { windowDays: 3 });
    expect(groups).toEqual([[a, b]]);
  });

  it("returns no groups when dates exceed the window", () => {
    const groups = findDuplicateGroups(
      [tx({ date: "2026-07-01" }), tx({ date: "2026-07-10" })],
      { windowDays: 3 },
    );
    expect(groups).toEqual([]);
  });

  it("windowDays 0 matches same-day only", () => {
    const a = tx({ date: "2026-07-10" });
    const b = tx({ date: "2026-07-10" });
    const c = tx({ date: "2026-07-11" });
    const groups = findDuplicateGroups([a, b, c], { windowDays: 0 });
    expect(groups).toEqual([[a, b]]);
  });

  it("chains consecutive dates each within the window", () => {
    const a = tx({ date: "2026-07-10" });
    const b = tx({ date: "2026-07-12" });
    const c = tx({ date: "2026-07-14" });
    const groups = findDuplicateGroups([a, b, c], { windowDays: 2 });
    expect(groups).toEqual([[a, b, c]]);
  });

  it("splits a bucket into separate clusters at a gap larger than the window", () => {
    const a = tx({ date: "2026-07-01" });
    const b = tx({ date: "2026-07-02" });
    const c = tx({ date: "2026-07-20" });
    const d = tx({ date: "2026-07-21" });
    const groups = findDuplicateGroups([a, b, c, d], { windowDays: 3 });
    expect(groups).toEqual([[a, b], [c, d]]);
  });

  it("matches payees that normalize to the same string", () => {
    const a = tx({ payee: "STARBUCKS #1234" });
    const b = tx({ payee: "Starbucks" });
    expect(findDuplicateGroups([a, b], { windowDays: 0 })).toHaveLength(1);
  });

  it("falls back to original_name when payee is null", () => {
    const a = tx({ payee: null, original_name: "Starbucks" });
    const b = tx({ payee: "Starbucks" });
    expect(findDuplicateGroups([a, b], { windowDays: 0 })).toHaveLength(1);
  });

  it("does not match across different accounts", () => {
    const a = tx({ plaid_account_id: 1 });
    const b = tx({ plaid_account_id: 2 });
    expect(findDuplicateGroups([a, b], { windowDays: 3 })).toEqual([]);
  });

  it("does not match different amounts or currencies", () => {
    const a = tx({ amount: "12.34" });
    const b = tx({ amount: "12.35" });
    const c = tx({ amount: "12.34", currency: "eur" });
    expect(findDuplicateGroups([a, b, c], { windowDays: 3 })).toEqual([]);
  });

  it("excludes pending, group children, and split parents", () => {
    const a = tx();
    const groups = findDuplicateGroups([
      a,
      tx({ is_pending: true }),
      tx({ group_parent_id: 99 }),
      tx({ is_split_parent: true }),
    ], { windowDays: 3 });
    expect(groups).toEqual([]);
  });

  it("sorts unordered input by date within a group", () => {
    const late = tx({ date: "2026-07-12" });
    const early = tx({ date: "2026-07-10" });
    expect(findDuplicateGroups([late, early], { windowDays: 3 })).toEqual([[early, late]]);
  });
});

describe("filterGroupsToMonth", () => {
  it("keeps groups with at least one transaction in the month", () => {
    const straddling = [tx({ date: "2026-06-30" }), tx({ date: "2026-07-01" })];
    const outside = [tx({ date: "2026-06-28" }), tx({ date: "2026-06-29" })];
    expect(filterGroupsToMonth([straddling, outside], 2026, 7)).toEqual([straddling]);
  });

  it("zero-pads the month when matching", () => {
    const group = [tx({ date: "2026-07-10" }), tx({ date: "2026-07-11" })];
    expect(filterGroupsToMonth([group], 2026, 7)).toEqual([group]);
    expect(filterGroupsToMonth([group], 2026, 12)).toEqual([]);
  });
});
