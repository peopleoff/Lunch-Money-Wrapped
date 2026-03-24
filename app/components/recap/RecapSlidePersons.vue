<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const maxCents = computed(() => Math.max(...props.recap.persons.map(p => p.totalCents), 1));

const personStyle = computed(() => {
  return buildPersonColorMap(props.recap.persons.map(p => p.name));
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-blue-900 via-teal-900 to-emerald-950 px-6">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-teal-500/20 -top-16 -right-16 h-48 w-48 animate-float" />
    <div class="deco-ring border-emerald-400 bottom-20 -left-8 h-32 w-32 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-8 text-lg font-medium tracking-widest text-teal-300 uppercase">
      Who Spent What
    </p>

    <div class="relative w-full max-w-md space-y-5">
      <div
        v-for="(person, idx) in recap.persons"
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

        <div class="mb-2 flex items-baseline justify-between">
          <span class="flex items-baseline gap-2">
            <span class="font-display text-4xl font-black text-white">
              {{ formatCurrency(person.totalCents) }}
            </span>
            <span
              v-if="person.reimbursementCents > 0"
              class="inline-flex translate-y-[-2px] items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-xs font-semibold text-emerald-300"
            >
              <UIcon name="i-lucide-undo-2" class="h-3 w-3" />
              {{ formatCurrency(person.reimbursementCents) }} back
            </span>
          </span>
          <span class="font-display text-2xl font-semibold text-teal-200">
            {{ person.percent }}%
          </span>
        </div>

        <div class="mb-2 h-3 w-full overflow-hidden rounded-full bg-white/10">
          <div
            class="h-full rounded-full transition-all duration-1000 ease-out"
            :class="[personStyle[person.name]?.bar]"
            :style="{ width: `${(person.totalCents / maxCents) * 100}%` }"
          />
        </div>

        <p class="text-sm text-teal-400">
          {{ person.transactionCount }} transactions
        </p>
        <div v-if="person.topCategory" class="mt-2">
          <span class="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-medium text-teal-200">
            Top: {{ person.topCategory.name }} ({{ formatCurrency(person.topCategory.totalCents) }})
          </span>
        </div>
        <ul v-if="person.topTransactions.length" class="mt-2 space-y-0.5 text-sm text-teal-300/80">
          <li
            v-for="(tx, i) in person.topTransactions.slice(0, 3)"
            :key="i"
            class="flex justify-between"
          >
            <span class="truncate pr-3">{{ tx.payee }}<span v-if="tx.count > 1" class="text-teal-400/60"> ({{ tx.count }}×)</span></span>
            <span class="shrink-0 font-medium text-white/70">{{ formatCurrency(tx.amountCents) }}</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>
