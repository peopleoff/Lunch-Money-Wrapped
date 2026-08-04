# Finance Helper Chatbot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An AI chat page where the user asks natural-language questions about their Lunch Money finances and Claude answers via read-only server-side tools, streaming over SSE.

**Architecture:** A stateless h3 endpoint (`/api/chat`) runs the Anthropic SDK's beta tool runner with five Zod-schema tools that wrap `lunchMoneyFetch()`. Pure aggregation logic is split into its own module for unit testing (same pattern as `buildPersonIncomeSplits` in `server/utils/recap.ts`). The client holds ephemeral history and renders streamed markdown.

**Tech Stack:** Nuxt 4 (h3 server routes, auto-imports), `@anthropic-ai/sdk` 0.115 (`betaZodTool` + `client.beta.messages.toolRunner`), Zod 4, `marked` + `dompurify`, vitest, @nuxt/ui v4.

**Spec:** `docs/superpowers/specs/2026-07-27-finance-chatbot-design.md`

## Global Constraints

- Model is hard-coded: `claude-opus-5`. No model picker in v1.
- All tools are **read-only**; no tool may call a mutating Lunch Money endpoint.
- No tool may return unbounded data: `get_transactions` hard cap **200 rows**; summaries aggregate server-side.
- API keys never reach the browser: `config.get.ts` returns only `has*` booleans + last-4.
- Chat history is ephemeral (page state only). No persistence, no compaction, no MCP.
- Code style: double quotes, semicolons, 2-space indent (antfu config — run `npm run lint:fix` before each commit).
- Nuxt auto-imports apply in `server/**` (e.g. `lunchMoneyFetch`, `loadConfig`, `getPersonNames`, `getPersonForTransaction`, `defineEventHandler`, `createError`, `readValidatedBody`, `createEventStream` need no import). Vitest does NOT auto-import — test files and the pure modules they test use explicit imports only.
- Commit messages: repo style (`feat:`/`chore:` prefixes), **no Co-Authored-By trailers**.

---

### Task 1: Config plumbing + shared chat types

**Files:**
- Modify: `shared/types/config.ts`
- Modify: `shared/utils/schemas.ts` (appConfigSchema, lines 52-58)
- Create: `shared/types/chat.ts`
- Modify: `server/api/config.get.ts`
- Modify: `server/api/config.put.ts`

**Interfaces:**
- Consumes: existing `AppConfig`, `appConfigSchema`, `loadConfig`/`saveConfig`.
- Produces: `AppConfig.anthropicApiKey?: string`; `ChatMessage`, `ChatStreamEvent` types (used by Tasks 6–8); `/api/config` GET response fields `hasAnthropicKey: boolean`, `anthropicKeyLast4: string | null` (used by Tasks 3 and 8).

- [ ] **Step 1: Add the field to the config type**

In `shared/types/config.ts` change `AppConfig` to:

```ts
export type AppConfig = LunchMoneyWrappedConfig & {
  lunchMoneyApiKey: string;
  anthropicApiKey?: string;
};
```

- [ ] **Step 2: Add the field to the config schema**

In `shared/utils/schemas.ts`, inside `appConfigSchema`, add one line after `lunchMoneyApiKey`:

```ts
export const appConfigSchema = z.object({
  lunchMoneyApiKey: z.string().default(""),
  anthropicApiKey: z.string().default(""),
  persons: z.array(z.object({
    name: z.string().min(1, "Name is required"),
    accountIds: z.array(z.number()),
  })).default([]),
});
```

- [ ] **Step 3: Create shared chat types**

Create `shared/types/chat.ts`:

```ts
export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

// SSE event payloads pushed by /api/chat
export type ChatStreamEvent =
  | { type: "text"; text: string }
  | { type: "tool"; name: string }
  | { type: "done" }
  | { type: "error"; message: string };
```

- [ ] **Step 4: Expose key status (never the key) from config GET**

Replace `server/api/config.get.ts` with:

```ts
export default defineEventHandler(() => {
  const config = loadConfig();

  if (!config) {
    return {
      hasApiKey: false,
      apiKeyLast4: null,
      hasAnthropicKey: false,
      anthropicKeyLast4: null,
      persons: [],
    };
  }

  return {
    hasApiKey: !!config.lunchMoneyApiKey,
    apiKeyLast4: config.lunchMoneyApiKey
      ? config.lunchMoneyApiKey.slice(-4)
      : null,
    hasAnthropicKey: !!config.anthropicApiKey,
    anthropicKeyLast4: config.anthropicApiKey
      ? config.anthropicApiKey.slice(-4)
      : null,
    persons: config.persons,
  };
});
```

- [ ] **Step 5: Preserve the Anthropic key on PUT (same pattern as the Lunch Money key)**

In `server/api/config.put.ts`, after the existing `lunchMoneyApiKey` preservation block, add:

```ts
  // If the Anthropic key is empty, preserve the existing one from the saved config
  if (!body.anthropicApiKey) {
    const existing = loadConfig();
    if (existing?.anthropicApiKey) {
      body.anthropicApiKey = existing.anthropicApiKey;
    }
  }
```

- [ ] **Step 6: Typecheck**

Run: `npm run typecheck`
Expected: PASS (no new errors).

- [ ] **Step 7: Commit**

```bash
npm run lint:fix
git add shared/types/config.ts shared/types/chat.ts shared/utils/schemas.ts server/api/config.get.ts server/api/config.put.ts
git commit -m "feat: add anthropicApiKey config plumbing and shared chat types"
```

---

### Task 2: Anthropic key endpoints

**Files:**
- Create: `server/api/config/validate-anthropic-key.post.ts`
- Create: `server/api/config/anthropic-key.delete.ts`

**Interfaces:**
- Consumes: `loadConfig`/`saveConfig` (auto-imported), `AppConfig.anthropicApiKey` from Task 1.
- Produces: `POST /api/config/validate-anthropic-key` → `{ valid: boolean }` (saves key on success); `DELETE /api/config/anthropic-key` → `{ ok: true }`. Used by Task 3's settings UI.

- [ ] **Step 1: Create the validation endpoint**

Create `server/api/config/validate-anthropic-key.post.ts`. Validation uses the Models API list call — it verifies auth without consuming any tokens (mirrors `validate-key.post.ts`, which saves on success):

```ts
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const bodySchema = z.object({
  apiKey: z.string().min(1),
});

export default defineEventHandler(async (event) => {
  const { apiKey } = await readValidatedBody(event, bodySchema.parse);

  try {
    const client = new Anthropic({ apiKey });
    await client.models.list({ limit: 1 });

    // Save the key immediately on successful validation
    const existing = loadConfig();
    saveConfig({
      lunchMoneyApiKey: existing?.lunchMoneyApiKey ?? "",
      persons: existing?.persons ?? [],
      anthropicApiKey: apiKey,
    });

    return { valid: true };
  }
  catch {
    return { valid: false };
  }
});
```

- [ ] **Step 2: Create the delete endpoint**

Create `server/api/config/anthropic-key.delete.ts` (mirrors `api-key.delete.ts`):

```ts
export default defineEventHandler(() => {
  const existing = loadConfig();
  if (existing) {
    saveConfig({ ...existing, anthropicApiKey: "" });
  }
  return { ok: true };
});
```

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 4: Manual verification**

Run: `npm run dev`, then:

```bash
curl -s -X POST localhost:3000/api/config/validate-anthropic-key -H 'content-type: application/json' -d '{"apiKey":"sk-ant-bogus"}'
```

Expected: `{"valid":false}`. (With a real key: `{"valid":true}` and `anthropicApiKey` appears in `data/config.json`.)

```bash
curl -s -X DELETE localhost:3000/api/config/anthropic-key
```

Expected: `{"ok":true}` and the key is cleared from `data/config.json`.

- [ ] **Step 5: Commit**

```bash
npm run lint:fix
git add server/api/config/validate-anthropic-key.post.ts server/api/config/anthropic-key.delete.ts
git commit -m "feat: add Anthropic API key validation and removal endpoints"
```

---

### Task 3: Settings page — Anthropic key section

**Files:**
- Modify: `app/pages/settings.vue`

**Interfaces:**
- Consumes: Task 1's `hasAnthropicKey`/`anthropicKeyLast4` on `/api/config`; Task 2's endpoints.
- Produces: settings UX for the key (used implicitly by the chat page's "configured" state).

- [ ] **Step 1: Add state + handlers to the script block**

In `app/pages/settings.vue` `<script setup>`, after the existing Lunch Money key state (`keyValidation`/`keyTesting`/`keyError` block, around line 26), add:

```ts
// Anthropic API key
const anthropicKey = ref("");
const anthropicKeyTouched = ref(false);
const anthropicValidation = ref<{ valid: boolean } | null>(null);
const anthropicTesting = ref(false);
const anthropicError = ref("");
const confirmDeleteAnthropicKey = ref(false);

function onAnthropicKeyInput() {
  anthropicKeyTouched.value = true;
  anthropicValidation.value = null;
  anthropicError.value = "";
}

async function testAnthropicConnection() {
  if (!anthropicKey.value || !anthropicKeyTouched.value)
    return;
  anthropicTesting.value = true;
  anthropicError.value = "";
  try {
    const result = await $fetch("/api/config/validate-anthropic-key", {
      method: "POST",
      body: { apiKey: anthropicKey.value },
    });
    anthropicValidation.value = result;
    if (result.valid) {
      await refreshConfig();
      anthropicKeyTouched.value = false;
      anthropicKey.value = `••••••••${savedConfig.value?.anthropicKeyLast4 ?? ""}`;
    }
    else {
      anthropicError.value = "Invalid API key";
    }
  }
  catch {
    anthropicError.value = "Failed to test connection";
  }
  finally {
    anthropicTesting.value = false;
  }
}

async function removeAnthropicKey() {
  await $fetch("/api/config/anthropic-key", { method: "DELETE" });
  await refreshConfig();
  anthropicKey.value = "";
  anthropicKeyTouched.value = false;
  anthropicValidation.value = null;
}
```

Then extend the existing `watchEffect` that populates form state — add inside its `if (savedConfig.value)` block:

```ts
    if (!anthropicKeyTouched.value) {
      anthropicKey.value = savedConfig.value.hasAnthropicKey ? `••••••••${savedConfig.value.anthropicKeyLast4}` : "";
    }
```

- [ ] **Step 2: Add the template section**

After the closing `</section>` of the "API Key Section" (the Lunch Money one), insert:

```html
      <!-- Anthropic API Key Section -->
      <section class="mb-8 rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
        <h2 class="mb-4 font-display text-lg font-bold">
          Anthropic API Key
        </h2>
        <p class="mb-4 text-sm text-gray-400">
          Powers the finance chat assistant. Usage is billed to your Anthropic account.
        </p>
        <div class="flex gap-3">
          <UFormField class="flex-1">
            <UInput
              v-model="anthropicKey"
              type="text"
              placeholder="sk-ant-..."
              size="lg"
              @input="onAnthropicKeyInput"
            />
          </UFormField>
          <UButton
            :loading="anthropicTesting"
            :disabled="!anthropicKey || !anthropicKeyTouched"
            color="neutral"
            variant="subtle"
            size="lg"
            @click="testAnthropicConnection"
          >
            Test Connection
          </UButton>
        </div>
        <p v-if="anthropicError" class="mt-2 text-sm text-red-400">
          {{ anthropicError }}
        </p>
        <p v-else-if="anthropicValidation?.valid" class="mt-2 text-sm text-emerald-400">
          Key verified
        </p>
        <div v-else-if="savedConfig?.hasAnthropicKey && !anthropicKeyTouched" class="mt-2 flex items-center gap-3">
          <p class="text-sm text-gray-500">
            API key is configured (ending in {{ savedConfig.anthropicKeyLast4 }})
          </p>
          <UButton
            color="error"
            variant="ghost"
            size="xs"
            icon="i-lucide-trash-2"
            @click="confirmDeleteAnthropicKey = true;"
          >
            Remove
          </UButton>
        </div>
        <p class="mt-3 text-xs text-gray-500">
          Create a key at <NuxtLink to="https://console.anthropic.com/settings/keys" external>
            console.anthropic.com
          </NuxtLink>
        </p>
      </section>
```

And after the existing "Confirm: Remove API Key" modal, add:

```html
    <!-- Confirm: Remove Anthropic Key -->
    <UModal
      v-model:open="confirmDeleteAnthropicKey"
      title="Remove Anthropic API Key?"
      :close="false"
    >
      <template #body>
        <p class="text-sm text-gray-400">
          The finance chat assistant will stop working until you add a key again.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-3">
          <UButton
            color="neutral"
            variant="subtle"
            @click="confirmDeleteAnthropicKey = false;"
          >
            Cancel
          </UButton>
          <UButton color="error" @click="removeAnthropicKey(); confirmDeleteAnthropicKey = false">
            Remove
          </UButton>
        </div>
      </template>
    </UModal>
```

- [ ] **Step 3: Verify in the browser**

Run: `npm run dev`, open `/settings`.
Expected: new section renders; entering a bogus key and clicking Test Connection shows "Invalid API key"; a real key shows "Key verified" then the masked display; Remove (with confirm) clears it.

- [ ] **Step 4: Typecheck and commit**

```bash
npm run typecheck && npm run lint:fix
git add app/pages/settings.vue
git commit -m "feat: add Anthropic API key section to settings"
```

---

### Task 4: Pure aggregation module (TDD)

**Files:**
- Modify: `server/utils/recap.ts:38-53` (export two existing helpers)
- Create: `server/utils/chat/aggregate.ts`
- Test: `server/utils/chat/aggregate.test.ts`

**Interfaces:**
- Consumes: `LmTransaction`, `LmCategory` from `shared/utils/schemas`; `toCents(toBase: number): number` and `shouldInclude(tx: LmTransaction): boolean` from `server/utils/recap` (exported in Step 1).
- Produces (used by Task 5):
  - `type SummaryGroupBy = "category" | "person" | "month"`
  - `type SummaryTransactionType = "spending" | "income"`
  - `type SummaryRow = { group: string; totalCents: number; count: number }`
  - `type PersonResolver = (tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">) => string | null`
  - `summarizeTransactions(transactions: LmTransaction[], categories: LmCategory[], groupBy: SummaryGroupBy, transactionType: SummaryTransactionType, getPerson: PersonResolver): SummaryRow[]`
  - `type TrimmedTransaction = { date: string; payee: string; amountCents: number; currency: string; category: string | null; person: string | null }`
  - `trimTransactions(transactions: LmTransaction[], categories: LmCategory[], getPerson: PersonResolver, limit: number): { rows: TrimmedTransaction[]; totalMatching: number; truncated: boolean }`

- [ ] **Step 1: Export the two recap helpers**

In `server/utils/recap.ts`, change the two private helpers to exported ones (no other changes):

```ts
export function toCents(toBase: number): number {
  return Math.round(toBase * 100);
}

export function shouldInclude(tx: LmTransaction): boolean {
```

- [ ] **Step 2: Write the failing tests**

Create `server/utils/chat/aggregate.test.ts`:

```ts
import type { LmCategory, LmTransaction } from "../../../shared/utils/schemas";
import { describe, expect, it } from "vitest";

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

const getPerson = (t: { plaid_account_id: number | null; manual_account_id: number | null }) => {
  const id = t.plaid_account_id ?? t.manual_account_id;
  return id === 1 ? "Ruslan" : id === 2 ? "Wife" : null;
};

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
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run server/utils/chat/aggregate.test.ts`
Expected: FAIL — cannot resolve `./aggregate`.

- [ ] **Step 4: Implement the module**

Create `server/utils/chat/aggregate.ts`:

```ts
import type { LmCategory, LmTransaction } from "../../../shared/utils/schemas";

import { shouldInclude, toCents } from "../recap";

export type SummaryGroupBy = "category" | "person" | "month";
export type SummaryTransactionType = "spending" | "income";

export type SummaryRow = {
  group: string;
  totalCents: number;
  count: number;
};

export type PersonResolver = (tx: Pick<LmTransaction, "plaid_account_id" | "manual_account_id">) => string | null;

export type TrimmedTransaction = {
  date: string;
  payee: string;
  amountCents: number;
  currency: string;
  category: string | null;
  person: string | null;
};

/**
 * Aggregate transactions into rows for the chatbot's get_spending_summary
 * tool. Pure — the person resolver is injected so this is testable without
 * config or network (same pattern as buildPersonIncomeSplits).
 */
export function summarizeTransactions(
  transactions: LmTransaction[],
  categories: LmCategory[],
  groupBy: SummaryGroupBy,
  transactionType: SummaryTransactionType,
  getPerson: PersonResolver,
): SummaryRow[] {
  const categoryMap = new Map(categories.map(c => [c.id, c]));

  const filtered = transactions.filter((tx) => {
    if (!shouldInclude(tx))
      return false;
    const cat = tx.category_id ? categoryMap.get(tx.category_id) : undefined;
    if (cat?.exclude_from_totals)
      return false;
    if (transactionType === "income")
      return tx.to_base < 0 && cat?.is_income === true;
    return !cat?.is_income;
  });

  const totals = new Map<string, { totalCents: number; count: number }>();
  for (const tx of filtered) {
    let group: string;
    if (groupBy === "category")
      group = tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? "Uncategorized") : "Uncategorized";
    else if (groupBy === "person")
      group = getPerson(tx) ?? "Unassigned";
    else
      group = tx.date.slice(0, 7);

    const cents = transactionType === "income" ? Math.abs(toCents(tx.to_base)) : toCents(tx.to_base);
    const existing = totals.get(group) ?? { totalCents: 0, count: 0 };
    existing.totalCents += cents;
    existing.count++;
    totals.set(group, existing);
  }

  const rows = [...totals.entries()].map(([group, v]) => ({ group, ...v }));
  if (groupBy === "month")
    rows.sort((a, b) => a.group.localeCompare(b.group));
  else
    rows.sort((a, b) => b.totalCents - a.totalCents);
  return rows;
}

/**
 * Trim raw transactions to the compact row shape the get_transactions tool
 * returns, with a hard row cap so a broad query can't flood the context.
 */
export function trimTransactions(
  transactions: LmTransaction[],
  categories: LmCategory[],
  getPerson: PersonResolver,
  limit: number,
): { rows: TrimmedTransaction[]; totalMatching: number; truncated: boolean } {
  const categoryMap = new Map(categories.map(c => [c.id, c]));
  const included = transactions.filter(tx => shouldInclude(tx));

  const rows = included.slice(0, limit).map(tx => ({
    date: tx.date,
    payee: tx.payee ?? tx.original_name ?? "Unknown",
    amountCents: toCents(tx.to_base),
    currency: tx.currency,
    category: tx.category_id ? (categoryMap.get(tx.category_id)?.name ?? null) : null,
    person: getPerson(tx),
  }));

  return { rows, totalMatching: included.length, truncated: included.length > limit };
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run server/utils/chat/aggregate.test.ts`
Expected: PASS (all tests). Also run `npm test` to confirm `recap.test.ts` still passes after the export change.

- [ ] **Step 6: Commit**

```bash
npm run lint:fix && npm run typecheck
git add server/utils/recap.ts server/utils/chat/aggregate.ts server/utils/chat/aggregate.test.ts
git commit -m "feat: add pure aggregation module for chatbot tools with tests"
```

---

### Task 5: System prompt builder (TDD)

**Files:**
- Create: `server/utils/chat/system-prompt.ts`
- Test: `server/utils/chat/system-prompt.test.ts`

**Interfaces:**
- Consumes: nothing app-specific (pure).
- Produces (used by Task 6): `buildSystemPrompt(opts: { personNames: string[]; today: string }): string`.

- [ ] **Step 1: Write the failing tests**

Create `server/utils/chat/system-prompt.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { buildSystemPrompt } from "./system-prompt";

describe("buildSystemPrompt", () => {
  it("includes household members and today's date", () => {
    const prompt = buildSystemPrompt({ personNames: ["Ruslan", "Wife"], today: "2026-07-27" });

    expect(prompt).toContain("Ruslan, Wife");
    expect(prompt).toContain("2026-07-27");
  });

  it("handles no household configured", () => {
    const prompt = buildSystemPrompt({ personNames: [], today: "2026-07-27" });

    expect(prompt).toContain("No household members are configured");
    expect(prompt).not.toContain("household members are:");
  });

  it("states the honesty rules", () => {
    const prompt = buildSystemPrompt({ personNames: [], today: "2026-07-27" });

    expect(prompt).toContain("Never state a number you did not get from a tool");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run server/utils/chat/system-prompt.test.ts`
Expected: FAIL — cannot resolve `./system-prompt`.

- [ ] **Step 3: Implement**

Create `server/utils/chat/system-prompt.ts`:

```ts
export function buildSystemPrompt(opts: { personNames: string[]; today: string }): string {
  const household = opts.personNames.length > 0
    ? `The household members are: ${opts.personNames.join(", ")}. Transactions are attributed to a person via their assigned accounts; transactions from unassigned accounts appear as "Unassigned".`
    : "No household members are configured, so per-person breakdowns are unavailable.";

  return `You are a personal finance assistant for the user's Lunch Money data. You answer questions about their spending, income, accounts, and recurring charges using the provided read-only tools.

Today's date is ${opts.today}. Resolve relative ranges like "last month" against it, and pass dates to tools as YYYY-MM-DD.

${household}

Data rules:
- Never state a number you did not get from a tool in this conversation. If you don't have the data, fetch it or say so.
- Always mention which date range a figure covers.
- Tool amounts are integer cents; present them as dollars (e.g. 123456 -> $1,234.56) unless the currency says otherwise.
- Prefer get_spending_summary for totals and breakdowns; only pull raw transactions when the user wants specific line items.
- If a tool returns an error or truncated results, say so and suggest narrowing the range.

Style:
- Be concise. Lead with the answer, then supporting detail.
- Use markdown tables for breakdowns with more than three rows.
- You are read-only: you cannot modify transactions, budgets, or anything else.`;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run server/utils/chat/system-prompt.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npm run lint:fix
git add server/utils/chat/system-prompt.ts server/utils/chat/system-prompt.test.ts
git commit -m "feat: add chatbot system prompt builder with tests"
```

---

### Task 6: Tool definitions

**Files:**
- Create: `server/utils/chat/tools.ts`

**Interfaces:**
- Consumes: `summarizeTransactions`, `trimTransactions`, `PersonResolver` (Task 4); `fetchAllTransactions`, `fetchCategories` from `server/utils/recap`; auto-imported `lunchMoneyFetch`, `getPersonForTransaction`.
- Produces (used by Task 7): `buildChatTools(): BetaRunnableTool<any>[]` — five tools named `get_spending_summary`, `get_transactions`, `get_categories`, `get_accounts`, `get_recurring`. All return JSON strings; failures return `{"error": "..."}` JSON instead of throwing.

- [ ] **Step 1: Implement the tools module**

Create `server/utils/chat/tools.ts`:

```ts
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
      account_id: z.number().optional().describe("Filter by Lunch Money account id"),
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
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: PASS. (The aggregation logic inside these tools is covered by Task 4's tests; the tool wrappers are network glue verified end-to-end in Task 9.)

- [ ] **Step 3: Commit**

```bash
npm run lint:fix
git add server/utils/chat/tools.ts
git commit -m "feat: add five read-only Lunch Money tools for the chatbot"
```

---

### Task 7: Streaming chat endpoint

**Files:**
- Create: `server/api/chat.post.ts`

**Interfaces:**
- Consumes: `buildChatTools` (Task 6), `buildSystemPrompt` (Task 5), `ChatStreamEvent`/`ChatMessage` (Task 1), auto-imported `loadConfig`, `getPersonNames`, `createEventStream`.
- Produces (used by Task 8): `POST /api/chat` with body `{ messages: ChatMessage[] }` → SSE stream where each `data:` line is a JSON `ChatStreamEvent`. 400 if either API key is missing.

- [ ] **Step 1: Implement the endpoint**

Create `server/api/chat.post.ts`:

```ts
import type { ChatStreamEvent } from "../../shared/types/chat";

import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import { buildSystemPrompt } from "../utils/chat/system-prompt";
import { buildChatTools } from "../utils/chat/tools";

const bodySchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().min(1).max(8000),
  })).min(1).max(40),
});

function friendlyError(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError)
    return "Your Anthropic API key was rejected — check it in Settings.";
  if (err instanceof Anthropic.RateLimitError)
    return "Rate limited by the Anthropic API — try again shortly.";
  if (err instanceof Anthropic.APIError)
    return `Claude API error: ${err.message}`;
  return "Something went wrong generating a response.";
}

export default defineEventHandler(async (event) => {
  const { messages } = await readValidatedBody(event, bodySchema.parse);

  const config = loadConfig();
  if (!config?.lunchMoneyApiKey)
    throw createError({ statusCode: 400, statusMessage: "No Lunch Money API key configured" });
  if (!config.anthropicApiKey)
    throw createError({ statusCode: 400, statusMessage: "No Anthropic API key configured" });

  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const eventStream = createEventStream(event);
  const abort = new AbortController();
  eventStream.onClosed(() => {
    abort.abort();
  });

  const push = (payload: ChatStreamEvent) => eventStream.push(JSON.stringify(payload));

  const runner = client.beta.messages.toolRunner({
    model: "claude-opus-5",
    max_tokens: 8192,
    system: buildSystemPrompt({
      personNames: getPersonNames(),
      today: new Date().toISOString().slice(0, 10),
    }),
    tools: buildChatTools(),
    messages,
    stream: true,
    max_iterations: 8,
  }, { signal: abort.signal });

  // Drive the runner in the background; the SSE response returns immediately.
  (async () => {
    try {
      for await (const messageStream of runner) {
        for await (const ev of messageStream) {
          if (ev.type === "content_block_start" && ev.content_block.type === "tool_use")
            await push({ type: "tool", name: ev.content_block.name });
          else if (ev.type === "content_block_delta" && ev.delta.type === "text_delta")
            await push({ type: "text", text: ev.delta.text });
        }
      }
      await push({ type: "done" });
    }
    catch (err) {
      if (!abort.signal.aborted)
        await push({ type: "error", message: friendlyError(err) });
    }
    finally {
      await eventStream.close();
    }
  })();

  return eventStream.send();
});
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Manual verification (requires both keys configured in data/config.json)**

Run: `npm run dev`, then:

```bash
curl -sN -X POST localhost:3000/api/chat \
  -H 'content-type: application/json' \
  -d '{"messages":[{"role":"user","content":"How much did we spend last month? Keep it brief."}]}'
```

Expected: a stream of `data: {"type":"tool",...}` / `data: {"type":"text",...}` lines ending with `data: {"type":"done"}`. With the Anthropic key removed: an immediate 400 with "No Anthropic API key configured".

- [ ] **Step 4: Commit**

```bash
npm run lint:fix
git add server/api/chat.post.ts
git commit -m "feat: add SSE streaming chat endpoint running Claude tool loop"
```

---

### Task 8: Chat UI — composable, page, entry link

**Files:**
- Create: `app/composables/useChatStream.ts`
- Create: `app/pages/chat.vue`
- Modify: `app/pages/index.vue:47-53` (link cluster)

**Interfaces:**
- Consumes: `POST /api/chat` SSE contract (Task 7), `ChatMessage`/`ChatStreamEvent` (Task 1), `/api/config` flags (Task 1).
- Produces: `/chat` page; `useChatStream()` returning `{ streamChat(messages, handlers): Promise<void> }`.

- [ ] **Step 1: Create the SSE client composable**

Create `app/composables/useChatStream.ts`:

```ts
import type { ChatMessage, ChatStreamEvent } from "../../shared/types/chat";

type StreamHandlers = {
  onText: (text: string) => void;
  onTool: (name: string) => void;
  onError: (message: string) => void;
};

export function useChatStream() {
  async function streamChat(messages: ChatMessage[], handlers: StreamHandlers): Promise<void> {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages }),
    });

    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => null);
      handlers.onError(err?.statusMessage ?? `Request failed (${res.status})`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done)
        break;
      buffer += decoder.decode(value, { stream: true });

      // SSE messages are separated by a blank line
      const chunks = buffer.split("\n\n");
      buffer = chunks.pop() ?? "";

      for (const chunk of chunks) {
        for (const line of chunk.split("\n")) {
          if (!line.startsWith("data: "))
            continue;
          let payload: ChatStreamEvent;
          try {
            payload = JSON.parse(line.slice(6));
          }
          catch {
            continue;
          }
          if (payload.type === "text")
            handlers.onText(payload.text);
          else if (payload.type === "tool")
            handlers.onTool(payload.name);
          else if (payload.type === "error")
            handlers.onError(payload.message);
          // "done" needs no handler — the reader finishes when the stream closes
        }
      }
    }
  }

  return { streamChat };
}
```

- [ ] **Step 2: Create the chat page**

Create `app/pages/chat.vue`:

```vue
<script setup lang="ts">
import type { ChatMessage } from "../../shared/types/chat";

import DOMPurify from "dompurify";
import { marked } from "marked";

useHead({ title: "Finance Chat" });

const { data: config } = await useFetch("/api/config");
const isConfigured = computed(() => !!config.value?.hasApiKey && !!config.value?.hasAnthropicKey);

const { streamChat } = useChatStream();

const messages = ref<ChatMessage[]>([]);
const input = ref("");
const sending = ref(false);
const toolStatus = ref("");
const errorMessage = ref("");
const scrollArea = ref<HTMLElement | null>(null);

const TOOL_LABELS: Record<string, string> = {
  get_spending_summary: "Crunching the numbers…",
  get_transactions: "Looking up transactions…",
  get_categories: "Fetching categories…",
  get_accounts: "Fetching accounts…",
  get_recurring: "Checking recurring charges…",
};

const EXAMPLES = [
  "How much did we spend last month?",
  "What were our top 5 categories this year?",
  "Who spent more in June?",
  "What subscriptions are we paying for?",
];

function renderMarkdown(md: string): string {
  if (import.meta.server)
    return "";
  return DOMPurify.sanitize(marked.parse(md, { async: false }));
}

async function scrollToBottom() {
  await nextTick();
  scrollArea.value?.scrollTo({ top: scrollArea.value.scrollHeight });
}

async function send(text?: string) {
  const content = (text ?? input.value).trim();
  if (!content || sending.value)
    return;

  input.value = "";
  errorMessage.value = "";
  messages.value.push({ role: "user", content });
  const history = [...messages.value];
  messages.value.push({ role: "assistant", content: "" });
  sending.value = true;
  await scrollToBottom();

  const current = messages.value[messages.value.length - 1]!;

  try {
    await streamChat(history, {
      onText: (t) => {
        toolStatus.value = "";
        current.content += t;
        scrollToBottom();
      },
      onTool: (name) => {
        toolStatus.value = TOOL_LABELS[name] ?? "Working…";
      },
      onError: (message) => {
        errorMessage.value = message;
      },
    });
  }
  catch {
    errorMessage.value = "Connection lost — try again.";
  }
  finally {
    sending.value = false;
    toolStatus.value = "";
    // Drop an empty assistant bubble if the request failed before any text
    if (current.content === "")
      messages.value.pop();
    await scrollToBottom();
  }
}

function newChat() {
  messages.value = [];
  errorMessage.value = "";
}
</script>

<template>
  <div class="grain-overlay relative flex h-screen flex-col bg-linear-to-b from-gray-950 via-gray-950 to-violet-950/50 text-white">
    <div class="deco-circle bg-violet-600/15 top-20 -right-32 h-64 w-64" />
    <div class="deco-circle bg-pink-600/15 bottom-40 -left-20 h-48 w-48" />

    <!-- Header -->
    <div class="relative mx-auto w-full max-w-2xl px-6 pt-10 pb-4">
      <div class="flex items-center gap-4">
        <NuxtLink
          to="/"
          class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/60 transition-colors hover:bg-white/20 hover:text-white"
        >
          <UIcon name="i-lucide-arrow-left" class="h-5 w-5" />
        </NuxtLink>
        <div class="flex-1">
          <h1 class="font-display text-3xl font-black tracking-tight">
            Finance Chat
          </h1>
          <p class="text-sm text-gray-400">
            Ask anything about your Lunch Money data
          </p>
        </div>
        <UButton
          v-if="messages.length > 0"
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-plus"
          @click="newChat"
        >
          New chat
        </UButton>
      </div>
    </div>

    <!-- Not configured -->
    <div v-if="!isConfigured" class="relative mx-auto w-full max-w-2xl flex-1 px-6">
      <div class="rounded-2xl bg-white/5 p-8 text-center ring-1 ring-white/10">
        <UIcon name="i-lucide-key-round" class="mx-auto mb-4 h-8 w-8 text-white/40" />
        <p class="mb-2 font-display text-lg font-bold">
          Almost there
        </p>
        <p class="mb-6 text-sm text-gray-400">
          The chat assistant needs both a Lunch Money and an Anthropic API key.
        </p>
        <UButton to="/settings">
          Open Settings
        </UButton>
      </div>
    </div>

    <template v-else>
      <!-- Messages -->
      <div ref="scrollArea" class="relative mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-6 py-4">
        <!-- Empty state -->
        <div v-if="messages.length === 0" class="flex h-full flex-col items-center justify-center gap-6">
          <p class="text-sm text-gray-500">
            Try one of these:
          </p>
          <div class="flex flex-wrap justify-center gap-2">
            <button
              v-for="example in EXAMPLES"
              :key="example"
              class="cursor-pointer rounded-full bg-white/5 px-4 py-2 text-sm text-gray-300 ring-1 ring-white/10 transition-colors hover:bg-white/10 hover:text-white"
              @click="send(example)"
            >
              {{ example }}
            </button>
          </div>
        </div>

        <div v-else class="space-y-4 pb-4">
          <div
            v-for="(msg, i) in messages"
            :key="i"
            :class="msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'"
          >
            <div
              v-if="msg.role === 'user'"
              class="max-w-[85%] rounded-2xl rounded-br-md bg-violet-600/80 px-4 py-2.5 text-sm whitespace-pre-wrap"
            >
              {{ msg.content }}
            </div>
            <div
              v-else-if="msg.content"
              class="chat-markdown max-w-[85%] rounded-2xl rounded-bl-md bg-white/5 px-4 py-2.5 text-sm ring-1 ring-white/10"
              v-html="renderMarkdown(msg.content)"
            />
          </div>

          <!-- Tool / thinking status -->
          <div v-if="sending && toolStatus" class="flex items-center gap-2 text-xs text-gray-500">
            <UIcon name="i-lucide-loader-circle" class="h-3.5 w-3.5 animate-spin" />
            {{ toolStatus }}
          </div>
          <div v-else-if="sending && messages[messages.length - 1]?.content === ''" class="flex items-center gap-2 text-xs text-gray-500">
            <UIcon name="i-lucide-loader-circle" class="h-3.5 w-3.5 animate-spin" />
            Thinking…
          </div>

          <p v-if="errorMessage" class="text-sm text-red-400">
            {{ errorMessage }}
          </p>
        </div>
      </div>

      <!-- Input -->
      <div class="relative mx-auto w-full max-w-2xl px-6 pb-8">
        <form class="flex gap-3" @submit.prevent="send()">
          <UInput
            v-model="input"
            class="flex-1"
            size="lg"
            placeholder="Ask about your finances…"
            :disabled="sending"
            autofocus
          />
          <UButton
            type="submit"
            size="lg"
            icon="i-lucide-send"
            :loading="sending"
            :disabled="!input.trim()"
          />
        </form>
      </div>
    </template>
  </div>
</template>

<style scoped>
.chat-markdown :deep(p) {
  margin-bottom: 0.5rem;
}
.chat-markdown :deep(p:last-child) {
  margin-bottom: 0;
}
.chat-markdown :deep(table) {
  width: 100%;
  margin: 0.5rem 0;
  border-collapse: collapse;
  font-size: 0.8125rem;
}
.chat-markdown :deep(th),
.chat-markdown :deep(td) {
  padding: 0.25rem 0.5rem;
  text-align: left;
  border-bottom: 1px solid rgb(255 255 255 / 0.1);
}
.chat-markdown :deep(th) {
  color: rgb(255 255 255 / 0.6);
  font-weight: 600;
}
.chat-markdown :deep(ul),
.chat-markdown :deep(ol) {
  margin: 0.5rem 0;
  padding-left: 1.25rem;
  list-style: disc;
}
.chat-markdown :deep(ol) {
  list-style: decimal;
}
.chat-markdown :deep(strong) {
  font-weight: 700;
}
.chat-markdown :deep(code) {
  background: rgb(255 255 255 / 0.1);
  border-radius: 0.25rem;
  padding: 0.0625rem 0.25rem;
  font-size: 0.75rem;
}
</style>
```

- [ ] **Step 3: Add the entry link on the index page**

In `app/pages/index.vue`, replace the settings link block (lines 47–53) with a two-link cluster:

```html
    <!-- Chat + Settings links -->
    <div class="fixed top-5 right-5 z-50 flex gap-2">
      <NuxtLink
        to="/chat"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-message-circle" class="h-5 w-5" />
      </NuxtLink>
      <NuxtLink
        to="/settings"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-settings" class="h-5 w-5" />
      </NuxtLink>
    </div>
```

- [ ] **Step 4: Verify in the browser**

Run: `npm run dev`, open `/chat`.
Expected:
- Without an Anthropic key: the "Almost there" card with a Settings button.
- With keys: example chips render; clicking one streams an answer with a status line during tool calls; markdown tables render styled; Enter sends; input disabled while streaming; "New chat" clears.

- [ ] **Step 5: Typecheck and commit**

```bash
npm run typecheck && npm run lint:fix
git add app/composables/useChatStream.ts app/pages/chat.vue app/pages/index.vue
git commit -m "feat: add finance chat page with streaming UI"
```

---

### Task 9: Final verification

**Files:** none new.

- [ ] **Step 1: Run the full check suite**

```bash
npm run lint && npm run typecheck && npm test
```

Expected: all PASS.

- [ ] **Step 2: End-to-end smoke test**

With real keys in `data/config.json`, `npm run dev` and verify each flow:

1. `/chat` → "How much did we spend last month?" → streamed answer citing the date range, numbers formatted as dollars.
2. A drill-down ("show me the biggest ones") → uses `get_transactions`, renders a table.
3. An income question ("how much did we earn in June?") → uses `transaction_type: income`.
4. A subscriptions question → uses `get_recurring` (if the Lunch Money `/recurring` endpoint errors, the bot should say it can't fetch recurring data — not crash).
5. Remove the Anthropic key in Settings → `/chat` shows the pointer card.

- [ ] **Step 3: Commit any fixes, then wrap up**

```bash
git add -A && git commit -m "fix: address chatbot smoke-test findings"  # only if fixes were needed
```

Use superpowers:finishing-a-development-branch to decide merge/PR next steps.
