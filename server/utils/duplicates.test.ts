import { describe, expect, it } from "vitest";

import { accountKeyFor, dayDiff, normalizePayee, parseAmountCents } from "./duplicates";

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
