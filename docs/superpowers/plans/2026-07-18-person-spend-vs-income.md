# Person Spend vs. Income Recap Slide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Spent vs. Earned" recap slide showing each person's monthly spend as a percentage of their own income.

**Architecture:** A new pure function `buildPersonIncomeSplits` in `server/utils/recap.ts` groups already-fetched expense and income transactions per person (via an injected person-resolver, so it's unit-testable without config/network). `computeRecap` calls it and returns a new `personIncomeSplits` field on `RecapData`. A new slide component renders it, wired into the recap slideshow after the `income` slide.

**Tech Stack:** Nuxt 4 (Vue 3, auto-imports), TypeScript, Tailwind CSS 4, vitest (new devDependency, added in Task 1).

**Spec:** `docs/superpowers/specs/2026-07-18-person-spend-vs-income-design.md`

## Global Constraints

- All money math is in integer cents via the existing `toCents(to_base)` helper; income sums use `Math.abs`.
- No new Lunch Money API calls — reuse transactions already fetched by `computeRecap`.
- **No name-based special-casing of persons** (no "house" logic); behavior is driven only by income/spend amounts.
- `spentPercent = Math.round(spentCents / incomeCents * 100)` when `incomeCents > 0`, else `null`. Values over 100 and at-or-below 0 are returned as-is (UI clamps the bar, not the number).
- Nuxt auto-imports are in effect: shared utils (`formatCurrency`, `buildPersonColorMap`) and server utils (`getPersonNames`, `getPersonForTransaction`) are used without import statements in app/server code, matching existing files.
- Follow existing code style: `@antfu/eslint-config` (double quotes, semicolons); run `npm run lint:fix` before each commit if unsure.

---

### Task 1: `PersonIncomeSplit` type + pure `buildPersonIncomeSplits` (with vitest setup)

**Files:**
- Modify: `package.json` (add vitest devDependency + `test` script)
- Modify: `shared/types/recap.ts` (add `PersonIncomeSplit`, extend `RecapData`)
- Modify: `server/utils/recap.ts` (add exported pure function)
- Test: `server/utils/recap.test.ts` (new)

**Interfaces:**
- Consumes: `toCents` (module-private helper already in `server/utils/recap.ts`), `LmTransaction` from `shared/utils/schemas`.
- Produces (relied on by Tasks 2 and 3):
  ```ts
  // shared/types/recap.ts
  export type PersonIncomeSplit = {
    name: string;
    incomeCents: number;
    spentCents: number;
    spentPercent: number | null; // null when incomeCents <= 0
    hasIncome: boolean;
  };
  // RecapData gains: personIncomeSplits: PersonIncomeSplit[];

  // server/utils/recap.ts
  export type TxForPersonSplit = Pick<LmTransaction, "to_base" | "plaid_account_id" | "manual_account_id">;
  export function buildPersonIncomeSplits(
    personNames: string[],
    expenses: TxForPersonSplit[],
    incomeTransactions: TxForPersonSplit[],
    getPerson: (tx: TxForPersonSplit) => string | null,
  ): PersonIncomeSplit[];
  ```

- [ ] **Step 1: Install vitest and add the test script**

Run: `npm install -D vitest`

Then in `package.json`, add to `"scripts"` (after `"typecheck"`):

```json
    "typecheck": "nuxt typecheck",
    "test": "vitest run"
```

- [ ] **Step 2: Add the types**

In `shared/types/recap.ts`, insert after the `PersonBreakdown` type:

```ts
export type PersonIncomeSplit = {
  name: string;
  incomeCents: number;
  spentCents: number;
  spentPercent: number | null; // null when incomeCents <= 0
  hasIncome: boolean;
};
```

In the same file, add to `RecapData` directly after the `persons` field:

```ts
  persons: PersonBreakdown[];
  personIncomeSplits: PersonIncomeSplit[];
```

- [ ] **Step 3: Write the failing test**

Create `server/utils/recap.test.ts`:

```ts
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
```

- [ ] **Step 4: Run the test to verify it fails**

Run: `npm test`
Expected: FAIL — `buildPersonIncomeSplits` is not exported from `./recap` (SyntaxError / undefined import).

- [ ] **Step 5: Implement `buildPersonIncomeSplits`**

In `server/utils/recap.ts`:

1. Extend the type-only import at the top of the file to include the new type:

```ts
import type { BiggestPurchase, CategoryAccumulator, CategoryBreakdown, IncomeData, MonthComparison, PersonBreakdown, PersonIncomeSplit, RecapData } from "../../shared/types/recap";
```

2. Insert directly after the `shouldInclude` function (before `computeRecap`):

```ts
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
```

Note: the filter uses `spentCents !== 0` (not `> 0`) so a person whose reimbursements exceeded their spend still appears, per the spec's net-negative-spend row.

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test`
Expected: PASS — 7 tests.

Note: `computeRecap` in this file references Nuxt auto-imports (`lunchMoneyFetch`, `getMonthName`, …). Those are only looked up when called, so importing the module in vitest is safe. If vitest surprises you with a resolution error here, stop and report it rather than adding mocks.

- [ ] **Step 7: Fix the `RecapData` type error**

`computeRecap`'s return object now misses the required `personIncomeSplits` field. Run: `npm run typecheck`
Expected: ERROR in `server/utils/recap.ts` about missing `personIncomeSplits`.

This is fixed properly in Task 2 — for this commit, do NOT stub it. Instead, do Task 2's Step 1 edit now if executing tasks inline, or (when executing as an isolated task) add the real wiring as described in Task 2 Step 1 so the commit typechecks. **Do not commit code that fails `npm run typecheck`.**

- [ ] **Step 8: Commit** (only if typecheck passes — otherwise fold this into Task 2's commit)

```bash
git add package.json package-lock.json shared/types/recap.ts server/utils/recap.ts server/utils/recap.test.ts
git commit -m "feat: add per-person spend-vs-income computation with tests"
```

---

### Task 2: Wire `personIncomeSplits` into `computeRecap`

**Files:**
- Modify: `server/utils/recap.ts` (inside `computeRecap`, after the income computation ~line 280)
- Test: existing `server/utils/recap.test.ts` (no new tests; wiring is verified by typecheck)

**Interfaces:**
- Consumes: `buildPersonIncomeSplits`, `getPersonNames()` / `getPersonForTransaction` (auto-imported server utils), the local `expenses`, `incomeTransactions`, and `hasHousehold` variables inside `computeRecap`.
- Produces: `RecapData.personIncomeSplits` populated (empty array when no household) — relied on by Task 3's UI.

- [ ] **Step 1: Build the splits inside `computeRecap`**

In `server/utils/recap.ts`, inside `computeRecap`, after the `income` block (the `if (totalIncomeCents > 0) { ... }` statement) and before the `return`:

```ts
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
```

Then add the field to the returned object, directly after `persons`:

```ts
    persons,
    personIncomeSplits,
```

- [ ] **Step 2: Verify**

Run: `npm test`
Expected: PASS — 7 tests.

Run: `npm run typecheck`
Expected: PASS (the Task 1 Step 7 error is now resolved).

- [ ] **Step 3: Commit**

```bash
git add server/utils/recap.ts
git commit -m "feat: return personIncomeSplits from computeRecap"
```

(If Task 1's commit was deferred due to the typecheck ordering, this commit includes those files too.)

---

### Task 3: `RecapSlidePersonIncome` component + slideshow wiring

**Files:**
- Create: `app/components/recap/RecapSlidePersonIncome.vue`
- Modify: `app/pages/recap/[slug].vue` (slides list ~line 15-21, Transition block ~line 166)

**Interfaces:**
- Consumes: `RecapData.personIncomeSplits` (Task 2), auto-imported `formatCurrency`, `buildPersonColorMap`, existing CSS classes `deco-circle`, `deco-ring`, `animate-*`, `stagger-*`, `font-display` from `app/assets/css/main.css`.
- Produces: `<RecapSlidePersonIncome :recap="recap" />` (Nuxt auto-registers the component from the directory), slide key `"personIncome"`.

- [ ] **Step 1: Create the slide component**

Create `app/components/recap/RecapSlidePersonIncome.vue`:

```vue
<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const personStyle = computed(() => {
  return buildPersonColorMap(props.recap.personIncomeSplits.map(p => p.name));
});

// Bar fills toward 100% of income; clamp to [0, 100] for display only.
function barWidth(percent: number | null): number {
  if (percent === null)
    return 0;
  return Math.min(Math.max(percent, 0), 100);
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-emerald-950 via-teal-900 to-cyan-950 px-6">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-emerald-500/20 -top-16 -left-16 h-48 w-48 animate-float" />
    <div class="deco-ring border-teal-400 bottom-24 -right-8 h-32 w-32 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-8 text-lg font-medium tracking-widest text-emerald-300 uppercase">
      Spent vs. Earned
    </p>

    <div class="relative w-full max-w-md space-y-5">
      <div
        v-for="(person, idx) in recap.personIncomeSplits"
        :key="person.name"
        class="rounded-2xl border-l-4 bg-linear-to-br p-5"
        :class="[
          personStyle[person.name]?.cardGradient,
          personStyle[person.name]?.border,
          idx % 2 === 0 ? 'animate-slide-in-left' : 'animate-slide-in-right',
        ]"
        :style="{ animationDelay: `${(idx + 2) * 120}ms` }"
      >
        <div class="mb-3 flex items-center gap-3">
          <span
            class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white"
            :class="[personStyle[person.name]?.initial]"
          >
            {{ person.name[0] }}
          </span>
          <span class="font-display text-2xl font-bold text-white">
            {{ person.name }}
          </span>
        </div>

        <template v-if="person.hasIncome">
          <div class="mb-2 flex items-baseline gap-2">
            <span
              class="font-display text-4xl font-black"
              :class="person.spentPercent! >= 100 ? 'text-rose-300' : 'text-white'"
            >
              {{ person.spentPercent }}%
            </span>
            <span class="text-sm text-emerald-300">of income spent</span>
            <span
              v-if="person.spentPercent! >= 100"
              class="ml-auto rounded-full bg-rose-400/15 px-2 py-0.5 text-xs font-semibold text-rose-300"
            >
              Over budget
            </span>
          </div>

          <div class="mb-2 h-3 w-full overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full rounded-full transition-all duration-1000 ease-out"
              :class="person.spentPercent! >= 100 ? 'bg-rose-500' : personStyle[person.name]?.bar"
              :style="{ width: `${barWidth(person.spentPercent)}%` }"
            />
          </div>

          <p class="text-sm text-emerald-400">
            Spent {{ formatCurrency(person.spentCents) }} of {{ formatCurrency(person.incomeCents) }} earned
          </p>
        </template>

        <template v-else>
          <div class="mb-1 flex items-baseline gap-2">
            <span class="font-display text-4xl font-black text-white">
              {{ formatCurrency(person.spentCents) }}
            </span>
            <span class="text-sm text-emerald-300">spent</span>
          </div>
          <p class="text-sm text-emerald-400/70">
            No income tracked
          </p>
        </template>
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 2: Wire the slide into the slideshow**

In `app/pages/recap/[slug].vue`, replace the `slides` computed:

```ts
const slides = computed(() => {
  if (!recap.value) return [];
  const list = ["intro", "total"];
  if (recap.value.hasHousehold) list.push("persons");
  list.push("categories", "biggest", "comparison", "income");
  if (recap.value.personIncomeSplits.some(p => p.hasIncome)) list.push("personIncome");
  list.push("outro");
  return list;
});
```

(No separate `hasHousehold` check needed here: `personIncomeSplits` is always `[]` when there's no household.)

Then in the `<Transition>` block, insert between the `RecapSlideIncome` and `RecapSlideOutro` branches:

```vue
      <RecapSlidePersonIncome
        v-else-if="currentSlide === 'personIncome'"
        key="personIncome"
        :recap="recap"
      />
```

- [ ] **Step 3: Verify**

Run: `npm run typecheck`
Expected: PASS.

Run: `npm run lint`
Expected: PASS (run `npm run lint:fix` first if it flags formatting).

Then verify in the app: run `npm run dev`, open a recap month with household data (e.g. `/recap/2026-06`), and click through past the Income slide. Expected: the "Spent vs. Earned" slide appears with one card per person — percent + bar for persons with income, "No income tracked" for those without.

- [ ] **Step 4: Commit**

```bash
git add app/components/recap/RecapSlidePersonIncome.vue "app/pages/recap/[slug].vue"
git commit -m "feat: add Spent vs. Earned recap slide"
```
