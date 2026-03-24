<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const comp = computed(() => props.recap.comparison);
const isUp = computed(() => (comp.value?.diffCents ?? 0) > 0);
const isDown = computed(() => (comp.value?.diffCents ?? 0) < 0);
const barMax = computed(() => {
  if (!comp.value)
    return 1;
  return Math.max(comp.value.previousTotalCents, comp.value.currentTotalCents, 1);
});
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-red-900 via-rose-900 to-pink-950 px-8 text-center">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-rose-500/20 -top-12 -right-12 h-44 w-44 animate-float" />
    <div class="deco-ring border-rose-400 bottom-24 -left-8 h-32 w-32 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-6 text-lg font-medium tracking-widest text-rose-300 uppercase">
      vs. Last Month
    </p>

    <template v-if="comp">
      <div class="animate-number-pop stagger-2 relative mb-2 flex items-center gap-3">
        <UIcon
          :name="isUp ? 'i-lucide-trending-up' : isDown ? 'i-lucide-trending-down' : 'i-lucide-minus'"
          class="h-12 w-12"
          :class="[
            isUp ? 'text-red-400' : isDown ? 'text-emerald-400' : 'text-gray-400',
          ]"
        />
        <span
          class="font-display text-9xl font-black"
          :class="isUp ? 'text-red-300' : isDown ? 'text-emerald-300' : 'text-white'"
        >
          {{ Math.abs(comp.diffPercent) }}%
        </span>
      </div>

      <p class="animate-fade-up stagger-3 relative mb-8 text-xl text-rose-100">
        You spent
        <span class="font-bold" :class="isUp ? 'text-red-300' : 'text-emerald-300'">
          {{ formatCurrency(Math.abs(comp.diffCents)) }}
          {{ isUp ? 'more' : 'less' }}
        </span>
      </p>

      <!-- Visual bar comparison -->
      <div class="animate-slide-in-left stagger-4 relative w-full max-w-sm space-y-3">
        <div>
          <div class="mb-1 flex justify-between text-sm">
            <span class="text-rose-400">{{ comp.previousMonth }}</span>
            <span class="font-semibold text-white/60">{{ formatCurrency(comp.previousTotalCents) }}</span>
          </div>
          <div class="h-5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full rounded-full bg-white/30 transition-all duration-1000 ease-out"
              :style="{ width: `${(comp.previousTotalCents / barMax) * 100}%` }"
            />
          </div>
        </div>
        <div class="animate-slide-in-left" style="animation-delay: 0.6s">
          <div class="mb-1 flex justify-between text-sm">
            <span class="font-medium text-rose-300">{{ recap.monthName }}</span>
            <span class="font-bold text-white">{{ formatCurrency(comp.currentTotalCents) }}</span>
          </div>
          <div class="h-5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full rounded-full transition-all duration-1000 ease-out"
              :class="[isUp ? 'bg-red-400' : 'bg-emerald-400']"
              :style="{ width: `${(comp.currentTotalCents / barMax) * 100}%` }"
            />
          </div>
        </div>
      </div>
    </template>

    <div v-else class="animate-scale-in stagger-2 relative text-center">
      <UIcon name="i-lucide-rocket" class="mx-auto mb-4 h-16 w-16 text-rose-400/60" />
      <p class="font-display text-2xl font-bold text-rose-200">
        First month on record!
      </p>
      <p class="mt-1 text-rose-300/60">
        Nothing to compare yet
      </p>
    </div>
  </div>
</template>
