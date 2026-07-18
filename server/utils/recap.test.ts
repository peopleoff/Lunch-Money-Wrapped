import { describe, expect, it } from "vitest";

import { buildPersonIncomeSplits } from "./recap";

// Minimal transaction factory — only the fields buildPersonIncomeSplits reads.
function tx(toBase: number, accountId: number | null) {
  return { to_base: toBase, plaid_account_id: accountId, manual_account_id: null };
}

// Person resolver mirroring getPersonForTransaction, driven by a plain map.
function resolverFor(accountToPerson: Record<number, string>) {
  return (t: { plaid_account_id: number | null; manual_account_id: number | null }): string | null => {
    const id = t.plaid_account_id ?? t.manual_account_id;
    if (id === null)
      return null;
    return accountToPerson[id] ?? null;
  };
}

describe("buildPersonIncomeSplits", () => {
  const getPerson = resolverFor({ 1: "Ruslan", 2: "Wife", 3: "House" });

  it("computes per-person income, spend, and rounded percent", () => {
    const expenses = [tx(50, 1), tx(25, 1), tx(1, 2)];
    const income = [tx(-100, 1), tx(-3, 2)];

    const splits = buildPersonIncomeSplits(["Ruslan", "Wife"], expenses, income, getPerson);

    expect(splits).toEqual([
      { name: "Ruslan", incomeCents: 10000, spentCents: 7500, spentPercent: 75, hasIncome: true },
      { name: "Wife", incomeCents: 300, spentCents: 100, spentPercent: 33, hasIncome: true },
    ]);
  });

  it("includes a zero-income person with null percent", () => {
    const splits = buildPersonIncomeSplits(["House"], [tx(40, 3)], [], getPerson);

    expect(splits).toEqual([
      { name: "House", incomeCents: 0, spentCents: 4000, spentPercent: null, hasIncome: false },
    ]);
  });

  it("returns over-100 percent when spend exceeds income", () => {
    const splits = buildPersonIncomeSplits(["Wife"], [tx(150, 2)], [tx(-100, 2)], getPerson);

    expect(splits[0]!.spentPercent).toBe(150);
  });

  it("includes a person with income but zero spend at 0%", () => {
    const splits = buildPersonIncomeSplits(["Ruslan"], [], [tx(-100, 1)], getPerson);

    expect(splits).toEqual([
      { name: "Ruslan", incomeCents: 10000, spentCents: 0, spentPercent: 0, hasIncome: true },
    ]);
  });

  it("excludes a person with no income and no spend", () => {
    const splits = buildPersonIncomeSplits(["Ruslan", "Wife"], [tx(10, 1)], [], getPerson);

    expect(splits.map(s => s.name)).toEqual(["Ruslan"]);
  });

  it("includes a person with net-negative spend (reimbursements exceed spend)", () => {
    const splits = buildPersonIncomeSplits(["Ruslan"], [tx(-20, 1)], [tx(-100, 1)], getPerson);

    expect(splits).toEqual([
      { name: "Ruslan", incomeCents: 10000, spentCents: -2000, spentPercent: -20, hasIncome: true },
    ]);
  });

  it("ignores transactions that resolve to no person", () => {
    const splits = buildPersonIncomeSplits(["Ruslan"], [tx(10, 1), tx(999, 99), tx(5, null)], [tx(-100, 1)], getPerson);

    expect(splits[0]!.spentCents).toBe(1000);
  });
});
