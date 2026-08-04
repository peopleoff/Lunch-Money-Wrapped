# Duplicate Transaction Detection — Design

**Date:** 2026-08-02
**Status:** Approved

## Purpose

Surface potential duplicate transactions in Lunch Money that may be double-counting spending — primarily bank/Plaid sync glitches that import the same transaction twice into the same account. Some "duplicates" are legitimate (two identical plane tickets, repeated online orders), so results are presented for human review with a tunable date window, never auto-acted on.

## Decisions (from brainstorming)

- **Placement:** standalone page at `/duplicates`.
- **Target:** same-account sync glitches (not cross-account double counting or manual-entry mistakes).
- **Actions:** view only — no dismiss/persistence, nothing written to Lunch Money.
- **Tunable parameter:** date window only (±N days). All other matching rules are fixed defaults.
- **Scan range:** single month, picked like the recap.
- **Architecture:** server-side detection endpoint mirroring the recap pattern (Approach A).

## Detection engine

`server/utils/duplicates.ts` exports a pure function:

```ts
findDuplicateGroups(transactions: LmTransaction[], opts: { windowDays: number }): DuplicateGroup[]
```

1. **Filter** with the existing `shouldInclude` (skips pending, group children, split parents) — the same eligibility rules the recap uses, so flagged transactions are ones actually being counted.
2. **Bucket** by composite key:
   - account: `plaid_account_id ?? manual_account_id` (transactions with neither bucket under a shared "no account" key),
   - currency,
   - exact amount in cents parsed from `amount` (original currency; `to_base` can drift day-to-day for foreign-currency transactions),
   - normalized payee: `payee ?? original_name ?? ""`, lowercased, trimmed, punctuation stripped, whitespace collapsed, trailing store numbers removed (`"STARBUCKS #1234"` → `"starbucks"`).
3. **Cluster** within each bucket by date: sort ascending, chain transactions where each is ≤ `windowDays` days from the previous (`windowDays = 0` = same day only). Clusters of ≥2 become `DuplicateGroup`s.

## API endpoint

`server/api/duplicates/[slug].get.ts`, mirroring `server/api/recap/[slug].get.ts`:

- Validates `YYYY-MM` slug with the existing `recapSlugSchema`.
- Validates query param `windowDays`: zod integer 0–14, default 3.
- Fetches transactions for the month **extended by `windowDays` on both ends** so glitch pairs straddling a month boundary are caught; keeps only groups where at least one transaction falls inside the picked month.
- Fetches categories (`fetchCategories`) and accounts (same sources as `server/api/accounts.get.ts`) to decorate transactions with category and account names.

Response shape (types in `shared/types/duplicates.ts`):

```ts
{
  year: number,
  month: number,
  windowDays: number,
  scannedCount: number,              // eligible transactions scanned
  potentialDoubleCountCents: number, // Σ per group: (count − 1) × amount, via to_base
  groups: Array<{
    payee: string,                   // display payee of first transaction
    amountCents: number,             // original-currency cents
    currency: string,
    accountName: string | null,
    transactions: Array<{
      id: number,
      date: string,
      payee: string | null,
      categoryName: string | null,
      status: string,
      notes: string | null,
    }>,
  }>,
}
```

Read-only throughout — no config changes, no persistence, nothing written to Lunch Money.

## UI — `/duplicates` page

Follows the app's existing dark-gradient aesthetic (`app/pages/index.vue`, recap pages).

- **Controls:** month picker (12 months of the current year, disabled for future months — same availability logic as the home grid) and a window selector for `windowDays` 0–7, default 3, labeled "Days apart". Scan runs on load and re-runs when either control changes.
- **Summary banner:** transactions scanned, groups found, and "if all of these are real duplicates, ~$X is double-counted" from `potentialDoubleCountCents`. Hidden when there are no groups.
- **Group cards:** one card per group — payee, amount + currency, account name, count badge; inside, one row per transaction: date, status, category, notes (notes help identify legitimate pairs like plane tickets).
- **States:** loading spinner during scan; friendly empty state ("No duplicates found — nice and clean"); error state on API failure.
- **Navigation:** back-to-home link on the page; a new icon link (`i-lucide-copy`) added to the fixed top-right link group on the home page alongside chat and settings.

## Error handling

Same posture as the recap: `lunchMoneyFetch` throws `createError` when the API key is missing or Lunch Money errors; the endpoint lets those propagate; the page shows its error state. Invalid slug or `windowDays` → 400 via zod validation.

## Testing

Vitest unit tests for the pure module (`server/utils/duplicates.test.ts`):

- payee normalization (case, punctuation, whitespace, trailing store numbers, `original_name` fallback),
- exact-amount and currency separation (same amount different currency ≠ match),
- account separation (same payee/amount in different accounts ≠ match),
- window clustering: 0-day, 3-day, chain behavior across consecutive days, cluster splitting when gap > window,
- eligibility: pending / group children / split parents excluded,
- month-boundary rule: group kept when ≥1 transaction is inside the target month, dropped otherwise.

Endpoint stays a thin wrapper (fetch → detect → decorate) with no logic worth mocking Lunch Money for, consistent with the untested recap route handler.

## Out of scope (YAGNI)

- Dismiss/remember state for reviewed pairs.
- Cross-account duplicate detection.
- Fuzzy amount matching or ML/LLM similarity.
- Chatbot `find_duplicates` tool (easy later addition on top of the pure module).
- Writing anything back to Lunch Money.
