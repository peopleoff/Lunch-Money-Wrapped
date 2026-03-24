<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

defineProps<{ recap: RecapData }>();
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-purple-900 via-violet-900 to-indigo-950 px-8 text-center">
    <!-- Confetti atmosphere shapes -->
    <div class="deco-circle bg-pink-500/30 -top-10 -right-16 h-44 w-44 animate-float" />
    <div class="deco-circle bg-amber-500/25 -bottom-20 -left-12 h-52 w-52 animate-float-slow" style="animation-delay: 0.5s" />
    <div class="deco-circle bg-cyan-500/20 top-1/4 -left-20 h-36 w-36 animate-float" style="animation-delay: 1s" />
    <div class="deco-circle bg-emerald-500/20 bottom-1/4 -right-10 h-40 w-40 animate-float-slow" style="animation-delay: 1.5s" />
    <div class="deco-ring border-pink-400 top-20 left-1/4 h-28 w-28 animate-float" style="animation-delay: 0.3s" />
    <div class="deco-ring border-amber-400 bottom-32 right-1/4 h-24 w-24 animate-float-slow" style="animation-delay: 0.8s" />

    <p class="animate-number-pop stagger-1 relative mb-6 font-display text-8xl font-black text-white sm:text-9xl">
      That's a wrap!
    </p>
    <p class="animate-fade-up stagger-2 relative mb-4 text-xl text-violet-300">
      {{ recap.monthName }} {{ recap.year }} in review
    </p>
    <p class="animate-fade-up stagger-3 relative mb-12 rounded-full bg-white/10 px-6 py-2 text-base text-violet-200 backdrop-blur">
      You spent {{ formatCurrency(recap.totalCents) }} across {{ recap.transactionCount }} transactions
    </p>

    <div class="animate-scale-in stagger-4 relative" @click.stop>
      <UButton
        to="/"
        variant="solid"
        color="primary"
        size="xl"
      >
        Back to Home
      </UButton>
    </div>
  </div>
</template>
