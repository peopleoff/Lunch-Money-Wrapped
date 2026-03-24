<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

defineProps<{ recap: RecapData }>();
</script>

<template>
  <div class="grain-overlay relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-violet-900 via-purple-900 to-indigo-950 px-8 text-center">
    <!-- Decorative shapes -->
    <div class="deco-circle bg-pink-500/30 -top-20 -right-20 h-64 w-64 animate-float" />
    <div class="deco-dots text-violet-300 bottom-10 left-6 h-32 w-32" />
    <div class="deco-ring border-violet-400 top-1/3 -left-10 h-40 w-40 animate-float-slow" />

    <!-- Blurred depth blob behind month name -->
    <div class="absolute h-48 w-96 rounded-full bg-violet-600/30 blur-3xl" />

    <p class="animate-fade-up stagger-1 relative text-lg font-medium tracking-widest text-violet-300 uppercase">
      Your Monthly Recap
    </p>
    <h1 class="animate-number-pop stagger-2 relative mb-6 mt-4 font-display text-8xl font-black tracking-tight text-white sm:text-9xl">
      {{ recap.monthName }}
    </h1>
    <p class="animate-fade-up stagger-3 relative text-2xl font-light text-violet-200">
      {{ recap.year }}
    </p>

    <div class="animate-fade-in stagger-4 relative mt-16 flex items-center gap-2 text-white/50">
      <span class="text-sm tracking-wide">Tap to begin</span>
      <UIcon name="i-lucide-chevron-right" class="h-5 w-5 animate-pulse" />
    </div>
  </div>
</template>
