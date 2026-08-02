# Duplicate Transaction Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A standalone `/duplicates` page that scans a month of Lunch Money transactions for likely same-account duplicates (sync glitches), with a tunable date window.

**Architecture:** Mirrors the recap pattern — a pure, unit-tested detection module in `server/utils/duplicates.ts`, a thin `GET /api/duplicates/[slug]` endpoint that fetches from Lunch Money and decorates results, and a Vue page that re-fetches when the month or window changes. Strictly read-only.

**Tech Stack:** Nuxt 4 (Nitro server routes, auto-imports), zod v4, Vitest, Nuxt UI v4, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-08-02-duplicate-detection-design.md`

## Global Constraints

- Commit messages follow existing style (`feat: ...`, `fix: ...`) with **no** Co-Authored-By/Claude trailers — commits are authored solely by Ruslan.
- Server utils (`lunchMoneyFetch`, `loadConfig`, etc.) are auto-imported by Nitro; explicit imports are still used for functions from `server/utils/recap.ts` and shared schemas (follow `server/api/recap/[slug].get.ts`).
- App code imports shared types via `~~/shared/types/...`; `MONTH_NAMES` and `formatCurrency` from `shared/utils/constants.ts` are auto-imported in app code.
- Money is handled in integer cents.
- Run tests with `npx vitest run server/utils/duplicates.test.ts`; full suite with `npm test`; types with `npm run typecheck`; lint with `npm run lint`.
- The app's current year is hardcoded as `2026` (see `app/pages/index.vue`); do the same on the duplicates page.

---

### Task 1: Detection helpers — payee normalization, amount parsing, account key, day diff

**Files:**
- Create: `server/utils/duplicates.ts`
- Test: `server/utils/duplicates.test.ts`

**Interfaces:**
- Consumes: `LmTransaction` type from `shared/utils/schemas.ts`.
- Produces (used by Tasks 2 and 4):
  - `normalizePayee(raw: string): string`
  - `parseAmountCents(amount: string): number`
  - `accountKeyFor(tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">): string`
  - `dayDiff(earlierIso: string, laterIso: string): number` (whole days between `YYYY-MM-DD` dates)

- [ ] **Step 1: Write the failing tests**

Create `server/utils/duplicates.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: FAIL — `server/utils/duplicates.ts` does not exist / exports not found.

- [ ] **Step 3: Write the implementation**

Create `server/utils/duplicates.ts`:

```ts
import type { LmTransaction } from "../../shared/utils/schemas";

/**
 * Normalize a payee for duplicate matching: lowercase, strip punctuation,
 * collapse whitespace, and drop a trailing all-digit token (store numbers
 * like "STARBUCKS #1234"). An all-digit payee is kept as-is.
 */
export function normalizePayee(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s+\d+$/, "");
}

// Original-currency amount, not to_base — exchange rates drift day to day.
export function parseAmountCents(amount: string): number {
  return Math.round(Number(amount) * 100);
}

export function accountKeyFor(tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">): string {
  if (tx.plaid_account_id !== null)
    return `p${tx.plaid_account_id}`;
  if (tx.manual_account_id !== null)
    return `m${tx.manual_account_id}`;
  return "none";
}

export function dayDiff(earlierIso: string, laterIso: string): number {
  return Math.round((Date.parse(laterIso) - Date.parse(earlierIso)) / 86_400_000);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: PASS (all 5 describe blocks).

- [ ] **Step 5: Commit**

```bash
git add server/utils/duplicates.ts server/utils/duplicates.test.ts
git commit -m "feat: add duplicate-detection helper functions with tests"
```

---

### Task 2: `findDuplicateGroups` — bucketing and date-window clustering

**Files:**
- Modify: `server/utils/duplicates.ts` (append)
- Test: `server/utils/duplicates.test.ts` (append)

**Interfaces:**
- Consumes: Task 1 helpers; `shouldInclude(tx: LmTransaction): boolean` from `server/utils/recap.ts`.
- Produces (used by Tasks 3 and 4): `findDuplicateGroups(transactions: LmTransaction[], opts: { windowDays: number }): LmTransaction[][]` — each inner array is a date-sorted cluster of ≥2 suspected duplicates.

- [ ] **Step 1: Write the failing tests**

Append to `server/utils/duplicates.test.ts`. Add the import and a full-transaction factory (the function filters via `shouldInclude`, which reads pending/split/group fields, so the factory builds complete `LmTransaction` objects):

```ts
import type { LmTransaction } from "../../shared/utils/schemas";

import { findDuplicateGroups } from "./duplicates";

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: FAIL — `findDuplicateGroups` is not exported.

- [ ] **Step 3: Write the implementation**

Append to `server/utils/duplicates.ts` (add `shouldInclude` to the imports from `./recap`):

```ts
import { shouldInclude } from "./recap";

/**
 * Find suspected duplicate clusters: same account, currency, exact amount,
 * and normalized payee, with each transaction within windowDays of the
 * previous one in the cluster (0 = same day only). Pure — no fetching.
 */
export function findDuplicateGroups(
  transactions: LmTransaction[],
  opts: { windowDays: number },
): LmTransaction[][] {
  const buckets = new Map<string, LmTransaction[]>();
  for (const tx of transactions) {
    if (!shouldInclude(tx))
      continue;
    const payee = normalizePayee(tx.payee ?? tx.original_name ?? "");
    const key = `${accountKeyFor(tx)}|${tx.currency}|${parseAmountCents(tx.amount)}|${payee}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(tx);
    buckets.set(key, bucket);
  }

  const groups: LmTransaction[][] = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < 2)
      continue;
    const sorted = [...bucket].sort((a, b) => a.date.localeCompare(b.date));
    let cluster: LmTransaction[] = [sorted[0]!];
    for (const tx of sorted.slice(1)) {
      if (dayDiff(cluster[cluster.length - 1]!.date, tx.date) <= opts.windowDays) {
        cluster.push(tx);
      }
      else {
        if (cluster.length >= 2)
          groups.push(cluster);
        cluster = [tx];
      }
    }
    if (cluster.length >= 2)
      groups.push(cluster);
  }
  return groups;
}
```

Note: the import must be merged into the existing import block at the top of the file, not placed mid-file.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/utils/duplicates.ts server/utils/duplicates.test.ts
git commit -m "feat: add findDuplicateGroups bucketing and window clustering"
```

---

### Task 3: `filterGroupsToMonth` — month-boundary rule

**Files:**
- Modify: `server/utils/duplicates.ts` (append)
- Test: `server/utils/duplicates.test.ts` (append)

**Interfaces:**
- Consumes: groups from `findDuplicateGroups` (any `LmTransaction[][]`).
- Produces (used by Task 4): `filterGroupsToMonth(groups: LmTransaction[][], year: number, month: number): LmTransaction[][]` — keeps groups where ≥1 transaction's date falls inside the given month.

- [ ] **Step 1: Write the failing tests**

Append to `server/utils/duplicates.test.ts` (add `filterGroupsToMonth` to the `./duplicates` import):

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: FAIL — `filterGroupsToMonth` is not exported.

- [ ] **Step 3: Write the implementation**

Append to `server/utils/duplicates.ts`:

```ts
/**
 * Keep only groups with at least one transaction inside the target month.
 * The scan fetches a widened date range so boundary pairs are caught; this
 * drops groups that live entirely in the padding.
 */
export function filterGroupsToMonth(
  groups: LmTransaction[][],
  year: number,
  month: number,
): LmTransaction[][] {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  return groups.filter(group => group.some(tx => tx.date.startsWith(prefix)));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run server/utils/duplicates.test.ts`
Expected: PASS. Also run the full suite once: `npm test` — expected: PASS (no regressions).

- [ ] **Step 5: Commit**

```bash
git add server/utils/duplicates.ts server/utils/duplicates.test.ts
git commit -m "feat: add month-boundary filter for duplicate groups"
```

---

### Task 4: Shared response types + `GET /api/duplicates/[slug]` endpoint

**Files:**
- Create: `shared/types/duplicates.ts`
- Create: `server/api/duplicates/[slug].get.ts`

**Interfaces:**
- Consumes: `findDuplicateGroups`, `filterGroupsToMonth`, `accountKeyFor`, `parseAmountCents` (Tasks 1–3); `fetchAllTransactions`, `fetchCategories`, `shouldInclude`, `toCents` from `server/utils/recap.ts`; `recapSlugSchema` from `shared/utils/schemas.ts`; auto-imported `lunchMoneyFetch`.
- Produces (used by Task 5): `DuplicatesResponse` type and the endpoint `GET /api/duplicates/YYYY-MM?windowDays=N`.

- [ ] **Step 1: Create the shared types**

Create `shared/types/duplicates.ts`:

```ts
export type DuplicateTransaction = {
  id: number;
  date: string;
  payee: string | null;
  categoryName: string | null;
  status: string;
  notes: string | null;
};

export type DuplicateGroup = {
  payee: string;
  amountCents: number; // original-currency cents, absolute value
  currency: string;
  accountName: string | null;
  transactions: DuplicateTransaction[];
};

export type DuplicatesResponse = {
  year: number;
  month: number;
  windowDays: number;
  scannedCount: number; // eligible transactions inside the month
  potentialDoubleCountCents: number; // Σ per group: (count − 1) × |to_base|
  groups: DuplicateGroup[]; // sorted by amountCents descending
};
```

- [ ] **Step 2: Create the endpoint**

Create `server/api/duplicates/[slug].get.ts`:

```ts
import type { DuplicatesResponse } from "../../../shared/types/duplicates";
import { z } from "zod";
import { recapSlugSchema } from "../../../shared/utils/schemas";
import { accountKeyFor, filterGroupsToMonth, findDuplicateGroups, parseAmountCents } from "../../utils/duplicates";
import { fetchAllTransactions, fetchCategories, shouldInclude, toCents } from "../../utils/recap";

const querySchema = z.object({
  windowDays: z.coerce.number().int().min(0).max(14).default(3),
});

// Shift an ISO date by whole days (UTC, avoids DST surprises)
function shiftDate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default defineEventHandler(async (event): Promise<DuplicatesResponse> => {
  const { year, month } = await getValidatedRouterParams(event, recapSlugSchema.parse);
  if (month < 1 || month > 12) {
    throw createError({ statusCode: 400, statusMessage: "Month must be 1-12" });
  }
  const { windowDays } = await getValidatedQuery(event, querySchema.parse);

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${daysInMonth}`;

  // Widen the fetch by the window so boundary-straddling pairs are caught
  const [transactions, categories, plaidData, manualData] = await Promise.all([
    fetchAllTransactions(shiftDate(monthStart, -windowDays), shiftDate(monthEnd, windowDays)),
    fetchCategories(),
    lunchMoneyFetch<{ plaid_accounts: { id: number; name: string; display_name: string | null }[] }>("/plaid_accounts"),
    lunchMoneyFetch<{ manual_accounts: { id: number; name: string }[] }>("/manual_accounts"),
  ]);

  const categoryNames = new Map(categories.map(c => [c.id, c.name]));
  const accountNames = new Map<string, string>();
  for (const a of plaidData.plaid_accounts) {
    accountNames.set(`p${a.id}`, a.display_name || a.name);
  }
  for (const a of manualData.manual_accounts) {
    accountNames.set(`m${a.id}`, a.name);
  }

  const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const scannedCount = transactions.filter(tx => shouldInclude(tx) && tx.date.startsWith(monthPrefix)).length;

  const rawGroups = filterGroupsToMonth(findDuplicateGroups(transactions, { windowDays }), year, month);

  const groups = rawGroups
    .map((group) => {
      const first = group[0]!;
      return {
        payee: first.payee ?? first.original_name ?? "Unknown",
        amountCents: Math.abs(parseAmountCents(first.amount)),
        currency: first.currency,
        accountName: accountNames.get(accountKeyFor(first)) ?? null,
        transactions: group.map(tx => ({
          id: tx.id,
          date: tx.date,
          payee: tx.payee ?? tx.original_name,
          categoryName: tx.category_id !== null ? categoryNames.get(tx.category_id) ?? null : null,
          status: tx.status,
          notes: tx.notes,
        })),
      };
    })
    .sort((a, b) => b.amountCents - a.amountCents);

  const potentialDoubleCountCents = rawGroups.reduce(
    (sum, group) => sum + (group.length - 1) * Math.abs(toCents(group[0]!.to_base)),
    0,
  );

  return { year, month, windowDays, scannedCount, potentialDoubleCountCents, groups };
});
```

- [ ] **Step 3: Verify types and lint**

Run: `npm run typecheck`
Expected: PASS (no new errors).
Run: `npm run lint`
Expected: PASS (auto-fix with `npm run lint:fix` if needed).

- [ ] **Step 4: Smoke-test the endpoint**

Start the dev server (`npm run dev`, background) and:

```bash
curl -s "http://localhost:3000/api/duplicates/2026-07?windowDays=3" | head -c 2000
```

Expected: JSON with `year`, `month`, `windowDays`, `scannedCount`, `potentialDoubleCountCents`, `groups` (groups may be empty — that's fine). Also verify validation:

```bash
curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/duplicates/2026-7"      # expect 400
curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/api/duplicates/2026-07?windowDays=99"  # expect 400
```

- [ ] **Step 5: Commit**

```bash
git add shared/types/duplicates.ts "server/api/duplicates/[slug].get.ts"
git commit -m "feat: add duplicates API endpoint with month-widened scan"
```

---

### Task 5: `/duplicates` page

**Files:**
- Create: `app/pages/duplicates.vue`

**Interfaces:**
- Consumes: `GET /api/duplicates/[slug]?windowDays=N` returning `DuplicatesResponse` (Task 4); auto-imported `MONTH_NAMES`; app styles (`grain-overlay`, `deco-circle`, `font-display`, `animate-fade-up` already used by `index.vue`).
- Produces: the user-facing page.

- [ ] **Step 1: Create the page**

Create `app/pages/duplicates.vue`:

```vue
<script setup lang="ts">
import type { DuplicatesResponse } from "~~/shared/types/duplicates";

useHead({ title: "Duplicate Check" });
useSeoMeta({
  description: "Find potential duplicate transactions in your Lunch Money data.",
});

const currentYear = 2026;
const currentMonth = new Date().getMonth() + 1;

const selectedMonth = ref(currentMonth);
const windowDays = ref(3);

const monthItems = computed(() =>
  MONTH_NAMES
    .map((name, i) => ({ label: name, value: i + 1 }))
    .filter(m => m.value <= currentMonth),
);

const windowItems = Array.from({ length: 8 }, (_, i) => ({
  label: i === 0 ? "Same day only" : `Within ${i} day${i > 1 ? "s" : ""}`,
  value: i,
}));

const slug = computed(() => `${currentYear}-${String(selectedMonth.value).padStart(2, "0")}`);

const { data, status, error } = useLazyFetch<DuplicatesResponse>(
  () => `/api/duplicates/${slug.value}`,
  { query: { windowDays } },
);

const loading = computed(() => status.value === "pending");

// Duplicates need exact amounts — formatCurrency rounds to whole dollars
function formatCentsExact(cents: number, currency: string): string {
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  });
}

function formatDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${MONTH_NAMES_SHORT[Number(m) - 1]} ${Number(d)}`;
}
</script>

<template>
  <div class="grain-overlay relative min-h-screen bg-linear-to-b from-gray-950 via-gray-950 to-violet-950/50 text-white">
    <div class="deco-circle bg-violet-600/20 top-20 -left-32 h-64 w-64" />
    <div class="deco-circle bg-pink-600/20 top-40 -right-20 h-48 w-48" />

    <div class="relative mx-auto max-w-2xl px-6 py-12">
      <NuxtLink to="/" class="mb-8 inline-flex items-center gap-2 text-sm text-white/40 transition-colors hover:text-white">
        <UIcon name="i-lucide-arrow-left" class="h-4 w-4" />
        Back to recaps
      </NuxtLink>

      <h1 class="mb-2 font-display text-4xl font-black tracking-tight">
        Duplicate Check
      </h1>
      <p class="mb-8 text-gray-400">
        Same account, same amount, same payee — possibly counted twice.
      </p>

      <div class="mb-8 flex flex-wrap gap-3">
        <USelect
          v-model="selectedMonth"
          :items="monthItems"
          class="w-40"
        />
        <USelect
          v-model="windowDays"
          :items="windowItems"
          class="w-44"
        />
      </div>

      <!-- Loading -->
      <div v-if="loading" class="flex items-center justify-center py-20">
        <UIcon name="i-lucide-loader-2" class="h-8 w-8 animate-spin text-white/40" />
      </div>

      <!-- Error -->
      <div v-else-if="error" class="rounded-2xl bg-red-500/10 p-6 text-center ring-1 ring-red-500/30">
        <p class="font-semibold text-red-300">
          Scan failed
        </p>
        <p class="mt-1 text-sm text-gray-400">
          {{ error.statusMessage || "Could not reach Lunch Money. Check your API key in Settings." }}
        </p>
      </div>

      <template v-else-if="data">
        <!-- Summary banner -->
        <div
          v-if="data.groups.length > 0"
          class="animate-fade-up mb-6 rounded-2xl bg-amber-500/10 p-5 ring-1 ring-amber-500/30"
        >
          <p class="font-semibold text-amber-300">
            {{ data.groups.length }} possible duplicate {{ data.groups.length === 1 ? "group" : "groups" }} found
          </p>
          <p class="mt-1 text-sm text-gray-400">
            Scanned {{ data.scannedCount }} transactions. If all of these are real duplicates,
            about {{ formatCentsExact(data.potentialDoubleCountCents, "usd") }} is double-counted.
          </p>
        </div>

        <!-- Empty state -->
        <div v-if="data.groups.length === 0" class="rounded-2xl bg-white/5 p-10 text-center ring-1 ring-white/10">
          <UIcon name="i-lucide-check-circle-2" class="mx-auto mb-3 h-10 w-10 text-emerald-400" />
          <p class="font-semibold">
            No duplicates found
          </p>
          <p class="mt-1 text-sm text-gray-400">
            Scanned {{ data.scannedCount }} transactions — nice and clean.
          </p>
        </div>

        <!-- Group cards -->
        <div
          v-for="(group, gi) in data.groups"
          :key="`${slug}-${gi}`"
          class="animate-fade-up mb-4 rounded-2xl bg-white/5 p-5 ring-1 ring-white/10"
          :style="{ animationDelay: `${gi * 60}ms` }"
        >
          <div class="mb-3 flex items-start justify-between gap-4">
            <div>
              <p class="font-semibold">
                {{ group.payee }}
              </p>
              <p class="text-sm text-gray-400">
                {{ group.accountName ?? "No account" }}
              </p>
            </div>
            <div class="text-right">
              <p class="font-display text-xl font-black">
                {{ formatCentsExact(group.amountCents, group.currency) }}
              </p>
              <p class="text-xs text-gray-400">
                ×{{ group.transactions.length }}
              </p>
            </div>
          </div>
          <ul class="divide-y divide-white/5">
            <li
              v-for="t in group.transactions"
              :key="t.id"
              class="flex items-center justify-between gap-4 py-2 text-sm"
            >
              <div class="flex items-center gap-3">
                <span class="w-14 shrink-0 text-gray-300">{{ formatDate(t.date) }}</span>
                <span class="text-gray-400">{{ t.categoryName ?? "Uncategorized" }}</span>
                <span
                  v-if="t.status === 'unreviewed'"
                  class="rounded-full bg-white/10 px-2 py-0.5 text-xs text-gray-300"
                >
                  unreviewed
                </span>
              </div>
              <span v-if="t.notes" class="truncate text-xs text-gray-500" :title="t.notes">
                {{ t.notes }}
              </span>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </div>
</template>
```

- [ ] **Step 2: Verify types and lint**

Run: `npm run typecheck`
Expected: PASS.
Run: `npm run lint`
Expected: PASS (auto-fix with `npm run lint:fix` if needed).

- [ ] **Step 3: Verify in the browser**

With the dev server running, open `http://localhost:3000/duplicates`:
- Page renders with month + window selectors (months limited to current month).
- Changing either selector triggers a re-fetch (loading spinner, then results).
- Empty state or group cards render depending on data; summary banner totals match the cards.

- [ ] **Step 4: Commit**

```bash
git add app/pages/duplicates.vue
git commit -m "feat: add duplicates review page with month and window controls"
```

---

### Task 6: Home page navigation link

**Files:**
- Modify: `app/pages/index.vue:47-61` (the fixed top-right link group)

**Interfaces:**
- Consumes: the `/duplicates` route (Task 5).
- Produces: a `i-lucide-copy` icon link alongside the existing chat and settings links.

- [ ] **Step 1: Add the link**

In `app/pages/index.vue`, inside the `<!-- Chat + Settings links -->` `div`, add before the chat link:

```html
      <NuxtLink
        to="/duplicates"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-copy" class="h-5 w-5" />
      </NuxtLink>
```

Also update the comment to `<!-- Duplicates + Chat + Settings links -->`.

- [ ] **Step 2: Verify**

Run: `npm run lint`
Expected: PASS.
In the browser, the home page shows three icons top-right; the copy icon navigates to `/duplicates`.

- [ ] **Step 3: Commit**

```bash
git add app/pages/index.vue
git commit -m "feat: link duplicate check from home page"
```
