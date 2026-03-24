<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const income = computed(() => props.recap.income);
const isSaved = computed(() => (income.value?.netCents ?? 0) >= 0);

const animatedIncome = useAnimatedNumber(computed(() => income.value?.totalIncomeCents ?? 0));
const animatedExpense = useAnimatedNumber(computed(() => income.value?.totalExpenseCents ?? 0));
const animatedNet = useAnimatedNumber(computed(() => Math.abs(income.value?.netCents ?? 0)));

const expensePercent = computed(() => {
  if (!income.value || income.value.totalIncomeCents === 0)
    return 50;
  const total = income.value.totalIncomeCents + income.value.totalExpenseCents;
  return Math.round((income.value.totalExpenseCents / total) * 100);
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-lime-900 via-emerald-900 to-teal-950 px-8 text-center">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-emerald-500/20 -top-12 -right-12 h-44 w-44 animate-float" />
    <div class="deco-ring border-lime-400 bottom-24 -left-8 h-32 w-32 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-8 text-lg font-medium tracking-widest text-lime-300 uppercase">
      The Bottom Line
    </p>

    <template v-if="income">
      <!-- Income vs Spent side-by-side -->
      <div class="relative mb-6 flex w-full max-w-sm gap-3">
        <div class="animate-slide-in-left stagger-2 flex-1 rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
          <UIcon name="i-lucide-arrow-down-left" class="mx-auto mb-1 h-6 w-6 text-emerald-400" />
          <p class="text-sm text-emerald-300/80">
            Income
          </p>
          <p class="font-display text-2xl font-black text-emerald-300">
            {{ formatCurrency(animatedIncome) }}
          </p>
        </div>
        <div class="animate-slide-in-right stagger-2 flex-1 rounded-2xl bg-white/10 p-4 backdrop-blur-sm">
          <UIcon name="i-lucide-arrow-up-right" class="mx-auto mb-1 h-6 w-6 text-red-400" />
          <p class="text-sm text-red-300/80">
            Spent
          </p>
          <p class="font-display text-2xl font-black text-red-300">
            {{ formatCurrency(animatedExpense) }}
          </p>
        </div>
      </div>

      <!-- Stacked bar -->
      <div class="animate-fade-up stagger-3 relative mb-8 w-full max-w-sm">
        <div class="flex h-4 w-full overflow-hidden rounded-full bg-white/10">
          <div
            class="h-full rounded-l-full bg-red-400/80 transition-all duration-1000 ease-out"
            :style="{ width: `${expensePercent}%` }"
          />
          <div
            class="h-full rounded-r-full bg-emerald-400/80 transition-all duration-1000 ease-out"
            :style="{ width: `${100 - expensePercent}%` }"
          />
        </div>
        <div class="mt-1.5 flex justify-between text-xs text-white/40">
          <span>Spent</span>
          <span>Saved</span>
        </div>
      </div>

      <!-- Hero net number -->
      <div class="animate-number-pop stagger-4 relative mb-2 flex items-center justify-center gap-3">
        <UIcon
          :name="isSaved ? 'i-lucide-piggy-bank' : 'i-lucide-alert-triangle'"
          class="h-10 w-10"
          :class="[
            isSaved ? 'text-emerald-400' : 'text-red-400',
          ]"
        />
        <span
          class="font-display text-7xl font-black"
          :class="isSaved ? 'text-emerald-300' : 'text-red-300'"
        >
          {{ formatCurrency(animatedNet) }}
        </span>
      </div>

      <p class="animate-fade-up stagger-5 relative mb-4 text-xl text-emerald-100">
        {{ isSaved ? 'saved' : 'overspent' }} this month
      </p>

      <!-- Savings rate badge -->
      <div class="animate-scale-in stagger-6 relative">
        <span
          class="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold"
          :class="isSaved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'"
        >
          {{ income.savingsRate }}% savings rate
        </span>
      </div>
    </template>

    <!-- No income fallback -->
    <div v-else class="animate-scale-in stagger-2 relative text-center">
      <UIcon name="i-lucide-banknote" class="mx-auto mb-4 h-16 w-16 text-emerald-400/60" />
      <p class="font-display text-2xl font-bold text-emerald-200">
        No income recorded
      </p>
      <p class="mt-1 text-emerald-300/60">
        Nothing to compare against spending
      </p>
    </div>
  </div>
</template>
