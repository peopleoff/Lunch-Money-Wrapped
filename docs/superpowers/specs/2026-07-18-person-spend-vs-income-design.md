# Person Spend vs. Income — Recap Slide

**Date:** 2026-07-18
**Status:** Approved design, ready for implementation plan

## Summary

Add a new recap slide showing, for each configured person, how much they spent
relative to how much *they themselves earned* that month — e.g. "Wife spent 68%
of what she earned." Today the app computes income only at the household-total
level; this feature attributes income per person and pairs it with per-person
spend (which already exists).

## Motivation

The existing "Who Spent What" slide shows each person's share of *total household
spend*. That answers "who spent more of our money," not "is each person living
within their own means." This slide answers the latter: spend as a percentage of
that person's own income.

## Scope

- **In scope:** one new conditional recap slide, per-person income attribution,
  a new data field on `RecapData`, and a focused unit test for the computation.
- **Time range:** single month (the recap's existing month), reusing the already
  fetched transactions. No new API calls.
- **Out of scope:** multi-month trends, category breakdowns, standalone pages,
  configurable date ranges.

## Design decisions

### Metric
Headline per person is **spent % of income** = `round(spentCents / incomeCents * 100)`.
Higher means more of their income was spent.

### Persons are generic
The app lets a user define any "person" mapped to any set of accounts (the
"House" in examples is just one such person). **Nothing special-cases a house
or shared account.** All handling is driven purely by whether a person has
income/spend, never by name.

### Zero / near-zero income
A person with no income that month (e.g. a person representing a shared "house"
account with no paycheck) is **shown, not hidden**, with their spend amount and a
**"No income tracked"** label instead of a percentage (`spentPercent: null`).

### Over-100%
When a person spent more than they earned, show the **real ratio even if it
exceeds 100%**. The bar caps visually at full width with an over-budget indicator
(e.g. red fill / a ">100%" tag).

### Placement
New slide inserted **immediately after the household `income` slide** in the
recap slideshow, so the narrative flows: total spend → who spent what →
household savings → each person vs. their own paycheck.

### Gating
The slide is added to the slide list only when **`hasHousehold` is true AND at
least one person earned income that month**. If literally nobody had income, the
slide carries no signal and is skipped — consistent with how other conditional
slides (persons, income, comparison) are gated.

## Data model

New type in `shared/types/recap.ts`:

```ts
export type PersonIncomeSplit = {
  name: string;
  incomeCents: number;          // this person's income for the month
  spentCents: number;           // this person's spend for the month
  spentPercent: number | null;  // round(spentCents / incomeCents * 100); null when incomeCents <= 0
  hasIncome: boolean;           // incomeCents > 0
};
```

Add to `RecapData`:

```ts
personIncomeSplits: PersonIncomeSplit[];
```

## Computation (`server/utils/recap.ts`)

Reuse existing fetched data — no new network calls.

1. Per-person **spend** already exists (currently accumulated in `personTotals`
   inside the `hasHousehold` block). Expose a `perPersonSpendCents` map (lift the
   existing accumulation, or derive a small map) usable later in the function.
2. Per-person **income**: group the already-computed `incomeTransactions` by
   `getPersonForTransaction(tx)`, summing `abs(toCents(tx.to_base))` into a
   `perPersonIncomeCents` map. Income transactions from unmapped accounts are
   already excluded upstream when `hasHousehold` is true.
3. Build `personIncomeSplits` by iterating `getPersonNames()` (config order, so
   colors stay consistent across slides). Include a person as a row when they
   have **any** income **or** spend (`incomeCents > 0 || spentCents > 0`). For
   each:
   - `incomeCents` from the income map (default 0)
   - `spentCents` from the spend map (default 0)
   - `hasIncome = incomeCents > 0`
   - `spentPercent = hasIncome ? round(spentCents / incomeCents * 100) : null`
4. Return `personIncomeSplits` on `RecapData`. When `hasHousehold` is false,
   return `[]`.

## UI (`app/components/recap/RecapSlidePersonIncome.vue`)

Follows the visual language of `RecapSlidePersons.vue`:

- Header label (e.g. "Spent vs. Earned").
- One card/row per person, animated in, using `buildPersonColorMap(names)` for
  consistent colors (violet/pink/cyan… by config order).
- Each row shows:
  - Person name + colored initial badge.
  - **Headline:** the `spentPercent` prominently, phrased as "spent N% of income."
  - A horizontal **bar** filling toward 100% of `spentPercent`:
    - `< 100%`: normal fill.
    - `>= 100%`: capped at full width + over-budget indicator (red fill / ">100%" tag).
    - `<= 0` (net reimbursements exceed spend): clamp width to 0, show the real number.
  - Supporting line: "Spent $X of $Y earned" using `formatCurrency`.
  - **No-income person:** omit the % and bar-vs-income framing; show spent amount
    and a "No income tracked" label.

### Slideshow wiring (`app/pages/recap/[slug].vue`)

- Add `"personIncome"` to the `slides` computed list, inserted right after
  `"income"`, guarded by `recap.hasHousehold` and the presence of at least one
  person with income in `personIncomeSplits`.
- Add the corresponding `<RecapSlidePersonIncome>` branch to the `<Transition>`
  block, keyed `"personIncome"`.

## Edge cases

| Case | Behavior |
|------|----------|
| Person income = 0 (e.g. shared "house" person) | Shown; `spentPercent: null`, "No income tracked" label |
| Person spent > earned | `spentPercent > 100`; bar capped + over-budget indicator |
| Net-negative spend (reimbursements > spend) | Real (≤ 0) number shown; bar width clamped to 0 |
| Person with income but zero spend | Shown at 0% |
| No household configured | `personIncomeSplits = []`; slide not added |
| Household but nobody earned income | Slide not added (no signal) |

## Testing

The recap logic currently has no tests. Add a focused unit test for the new
grouping (`server/utils/recap.ts`): given synthetic transactions across multiple
persons and income categories, assert:

- Correct per-person `incomeCents` and `spentCents`.
- `spentPercent` rounding for a normal case.
- `spentPercent: null` + `hasIncome: false` for a zero-income person.
- `spentPercent > 100` for an over-budget person.
- Person included at 0% when they have income but no spend.

## Files touched

- `shared/types/recap.ts` — add `PersonIncomeSplit`, extend `RecapData`.
- `server/utils/recap.ts` — per-person income grouping, build `personIncomeSplits`.
- `app/components/recap/RecapSlidePersonIncome.vue` — new slide component.
- `app/pages/recap/[slug].vue` — slide list + transition wiring.
- Test file for the recap computation (new).
