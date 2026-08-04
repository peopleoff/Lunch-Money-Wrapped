<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const props = defineProps<{ recap: RecapData }>();

const colorMap = computed(() => {
  if (!props.recap.hasHousehold)
    return {};
  return buildPersonColorMap(props.recap.persons.map(p => p.name));
});

function formatDate(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-amber-900 via-orange-900 to-red-950 px-8 text-center">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-orange-500/25 -top-16 -right-16 h-48 w-48 animate-float" />
    <div class="deco-ring border-amber-400 bottom-20 -left-10 h-36 w-36 animate-float-slow" />

    <p class="animate-fade-up stagger-1 relative mb-8 text-lg font-medium tracking-widest text-amber-300 uppercase">
      {{ recap.hasHousehold ? 'Biggest Purchases' : 'Biggest Purchase' }}
    </p>

    <div v-if="recap.biggestPerPerson.length" class="relative w-full max-w-md space-y-5">
      <div
        v-for="(purchase, idx) in recap.biggestPerPerson"
        :key="purchase.person ?? 'overall'"
        class="animate-scale-in rounded-2xl border bg-linear-to-br p-5"
        :class="[purchase.person ? colorMap[purchase.person]?.cardGradient : 'from-amber-800/50 to-orange-900/50 border-amber-500/30']"
        :style="{ animationDelay: `${(idx + 2) * 150}ms` }"
      >
        <div v-if="purchase.person" class="mb-2 flex items-center gap-2">
          <span
            class="flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-white"
            :class="[colorMap[purchase.person]?.initial]"
          >
            {{ purchase.person[0] }}
          </span>
          <span class="text-sm font-medium tracking-wide text-amber-300/80">
            {{ purchase.person }}
          </span>
        </div>
        <p class="font-display text-5xl font-black text-white">
          {{ formatCurrency(purchase.amountCents) }}
        </p>
        <p class="mt-2 text-lg font-semibold text-amber-100">
          {{ purchase.payee }}
        </p>
        <div class="mt-2 flex flex-wrap items-center justify-center gap-2 text-amber-300">
          <span v-if="purchase.category" class="rounded-full bg-white/10 px-2.5 py-0.5 text-xs">
            {{ purchase.category }}
          </span>
          <span class="rounded-full bg-white/10 px-2.5 py-0.5 text-xs">
            {{ formatDate(purchase.date) }}
          </span>
        </div>
      </div>
    </div>

    <div v-else class="animate-scale-in stagger-2 relative text-center">
      <UIcon name="i-lucide-sailboat" class="mx-auto mb-4 h-16 w-16 text-amber-400/60" />
      <p class="font-display text-2xl font-bold text-amber-200">
        Nothing major this month
      </p>
      <p class="mt-1 text-amber-300/60">
        Smooth sailing!
      </p>
    </div>
  </div>
</template>
