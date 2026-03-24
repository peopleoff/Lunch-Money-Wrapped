<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const animatedTotal = useAnimatedNumber(computed(() => props.recap.totalCents));
const animatedDaily = useAnimatedNumber(computed(() => props.recap.dailyAverageCents));
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-indigo-900 via-blue-900 to-cyan-950 px-8 text-center">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-cyan-500/25 -bottom-16 -right-16 h-56 w-56 animate-float" />
    <div class="deco-dots text-blue-300 top-12 left-8 h-28 w-28" />
    <div class="deco-ring border-cyan-400 top-16 -right-8 h-36 w-36 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-6 text-lg font-medium tracking-widest text-blue-300 uppercase">
      Total Spending
    </p>
    <p class="animate-number-pop stagger-2 relative mb-4 font-display text-8xl font-black tracking-tight text-white sm:text-9xl">
      {{ formatCurrency(animatedTotal) }}
    </p>
    <span
      v-if="recap.totalReimbursementCents > 0"
      class="animate-fade-up stagger-2 relative mb-4 inline-flex items-center gap-1.5 rounded-full bg-cyan-400/15 px-3 py-1 text-sm font-semibold text-cyan-300"
    >
      <UIcon name="i-lucide-undo-2" class="h-3.5 w-3.5" />
      {{ formatCurrency(recap.totalReimbursementCents) }} back
    </span>
    <p class="animate-fade-up stagger-3 relative mb-8 text-xl text-blue-200">
      across {{ recap.transactionCount }} transactions
    </p>

    <div class="animate-slide-in-right stagger-4 relative rounded-2xl border-l-4 border-cyan-400 bg-white/5 px-10 py-6 backdrop-blur">
      <p class="text-sm tracking-wide text-blue-300 uppercase">
        Daily Average
      </p>
      <p class="mt-1 font-display text-4xl font-black text-white">
        {{ formatCurrency(animatedDaily) }}
      </p>
      <p class="mt-1 text-sm text-blue-400">
        over {{ recap.daysInMonth }} days
      </p>
    </div>
  </div>
</template>
