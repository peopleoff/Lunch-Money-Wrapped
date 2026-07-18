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
