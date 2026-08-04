<script setup lang="ts">
import type { DuplicateGroup, DuplicatesResponse } from "~~/shared/types/duplicates";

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
  const [y, m, d] = iso.split("-");
  return `${MONTH_NAMES_SHORT[Number(m) - 1]} ${Number(d)}, ${y}`;
}

// Link to the Lunch Money month view containing the group's first transaction
function lunchMoneyUrl(group: DuplicateGroup): string {
  const [y, m] = (group.transactions[0]?.date ?? slug.value).split("-");
  return `https://my.lunchmoney.app/transactions/${y}/${m}`;
}

const copiedId = ref<number | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | undefined;
async function copyId(id: number) {
  try {
    await navigator.clipboard.writeText(String(id));
  }
  catch {
    return;
  }
  copiedId.value = id;
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => {
    copiedId.value = null;
  }, 1500);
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
          :key="group.transactions[0]?.id ?? gi"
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
              <a
                :href="lunchMoneyUrl(group)"
                target="_blank"
                rel="noopener"
                class="mt-1 inline-flex items-center gap-1 text-xs text-violet-300/70 transition-colors hover:text-violet-200"
              >
                Open in Lunch Money
                <UIcon name="i-lucide-external-link" class="h-3 w-3" />
              </a>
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
              class="py-2 text-sm"
            >
              <div class="flex items-center justify-between gap-4">
                <div class="flex items-center gap-3">
                  <span class="w-24 shrink-0 text-gray-300">{{ formatDate(t.date) }}</span>
                  <span class="text-gray-400">{{ t.categoryName ?? "Uncategorized" }}</span>
                  <span
                    v-if="t.status === 'unreviewed'"
                    class="rounded-full bg-white/10 px-2 py-0.5 text-xs text-gray-300"
                  >
                    unreviewed
                  </span>
                </div>
                <button
                  type="button"
                  class="shrink-0 cursor-pointer font-mono text-xs text-gray-500 transition-colors hover:text-gray-300"
                  :title="copiedId === t.id ? 'Copied!' : 'Copy transaction ID'"
                  @click="copyId(t.id)"
                >
                  {{ copiedId === t.id ? "copied!" : `#${t.id}` }}
                </button>
              </div>
              <p
                v-if="t.originalName && t.originalName !== t.payee"
                class="mt-0.5 truncate pl-27 text-xs text-gray-500"
                :title="t.originalName"
              >
                {{ t.originalName }}
              </p>
              <p
                v-if="t.notes"
                class="mt-0.5 truncate pl-27 text-xs text-gray-500"
                :title="t.notes"
              >
                {{ t.notes }}
              </p>
            </li>
          </ul>
        </div>
      </template>
    </div>
  </div>
</template>
