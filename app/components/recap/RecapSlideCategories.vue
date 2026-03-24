<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const maxCents = computed(() => Math.max(...props.recap.topCategories.map(c => c.totalCents), 1));

const barColors = [
  "bg-amber-400",
  "bg-orange-400",
  "bg-rose-400",
  "bg-pink-400",
  "bg-fuchsia-400",
];

const topCategory = computed(() => props.recap.topCategories[0]);
const restCategories = computed(() => props.recap.topCategories.slice(1));
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-teal-900 via-emerald-900 to-green-950 px-6 py-16">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-emerald-500/20 -top-12 -left-12 h-44 w-44 animate-float" />
    <div class="deco-ring border-amber-400 bottom-24 -right-6 h-28 w-28 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-8 text-lg font-medium tracking-widest text-emerald-300 uppercase">
      Top Categories
    </p>

    <!-- Hero #1 category -->
    <div
      v-if="topCategory"
      class="animate-scale-in stagger-2 relative mb-8 w-full max-w-lg rounded-2xl bg-white/5 p-6 backdrop-blur"
    >
      <div class="mb-3 flex items-center gap-2">
        <UIcon name="i-lucide-crown" class="h-6 w-6 text-amber-400" />
        <span class="font-display text-xl font-bold text-white">{{ topCategory.name }}</span>
      </div>
      <p class="mb-2 font-display text-5xl font-black text-white">
        {{ formatCurrency(topCategory.totalCents) }}
        <span
          v-if="topCategory.reimbursementCents > 0"
          class="ml-1 inline-flex translate-y-[-4px] items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-1 align-middle text-sm font-semibold text-emerald-300"
        >
          <UIcon name="i-lucide-undo-2" class="h-3.5 w-3.5" />
          {{ formatCurrency(topCategory.reimbursementCents) }} back
        </span>
      </p>
      <p class="mb-3 text-sm text-emerald-400">
        {{ topCategory.percent }}% · {{ topCategory.transactionCount }} transactions<template v-if="topCategory.topPayee">
          · Most frequent: {{ topCategory.topPayee }}
        </template>
      </p>
      <div class="mb-3 h-4 w-full overflow-hidden rounded-full bg-white/10">
        <div
          class="h-full rounded-full transition-all duration-1000 ease-out"
          :class="[barColors[0]]"
          style="width: 100%"
        />
      </div>
      <ul v-if="topCategory.topTransactions.length" class="space-y-0.5 text-sm text-emerald-300/80">
        <li
          v-for="(tx, j) in topCategory.topTransactions"
          :key="j"
          class="flex justify-between"
        >
          <span class="truncate pr-3">{{ tx.payee }}<span v-if="tx.count > 1" class="text-emerald-400/60"> ({{ tx.count }}×)</span></span>
          <span class="shrink-0 font-medium text-white/70">{{ formatCurrency(tx.amountCents) }}</span>
        </li>
      </ul>
    </div>

    <!-- Categories 2-5 ranking list -->
    <div class="relative w-full max-w-lg space-y-4">
      <div
        v-for="(cat, i) in restCategories"
        :key="cat.categoryId"
        class="animate-slide-in-left relative overflow-hidden rounded-xl bg-white/5 px-5 py-4"
        :style="{ animationDelay: `${(i + 3) * 120}ms` }"
      >
        <!-- Large rank number as background -->
        <span class="absolute -left-1 top-1/2 -translate-y-1/2 font-display text-7xl font-black text-white/5">
          {{ i + 2 }}
        </span>

        <div class="relative">
          <div class="mb-1 flex items-baseline justify-between">
            <span class="font-display text-lg font-bold text-white">{{ cat.name }}</span>
            <span class="flex items-center gap-1.5">
              <span
                v-if="cat.reimbursementCents > 0"
                class="inline-flex items-center gap-0.5 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300"
              >
                <UIcon name="i-lucide-undo-2" class="h-2.5 w-2.5" />
                {{ formatCurrency(cat.reimbursementCents) }} back
              </span>
              <span class="font-display text-lg font-bold text-white">{{ formatCurrency(cat.totalCents) }}</span>
            </span>
          </div>
          <div class="mb-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full rounded-full transition-all duration-1000 ease-out"
              :class="[barColors[(i + 1) % barColors.length]]"
              :style="{ width: `${(cat.totalCents / maxCents) * 100}%` }"
            />
          </div>
          <p class="text-xs text-emerald-400">
            {{ cat.percent }}% · {{ cat.transactionCount }} transactions<template v-if="cat.topPayee">
              · Most frequent: {{ cat.topPayee }}
            </template>
          </p>
          <ul v-if="cat.topTransactions.length" class="mt-1.5 space-y-0.5 text-xs text-emerald-300/80">
            <li
              v-for="(tx, j) in cat.topTransactions"
              :key="j"
              class="flex justify-between"
            >
              <span class="truncate pr-3">{{ tx.payee }}<span v-if="tx.count > 1" class="text-emerald-400/60"> ({{ tx.count }}×)</span></span>
              <span class="shrink-0 font-medium text-white/70">{{ formatCurrency(tx.amountCents) }}</span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>
