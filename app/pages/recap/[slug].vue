<script setup lang="ts">
import type { RecapData } from "~~/shared/types/recap";

const route = useRoute();
const slug = computed(() => route.params.slug as string);

const { data: recap, status, error } = useLazyFetch<RecapData>(`/api/recap/${slug.value}`);

useHead({
  title: computed(() =>
    recap.value ? `${recap.value.monthName} ${recap.value.year}` : "Loading...",
  ),
});

const slides = computed(() => {
  if (!recap.value)
    return [];
  const list = ["intro", "total"];
  if (recap.value.hasHousehold)
    list.push("persons");
  list.push("categories", "biggest", "comparison", "income");
  if (recap.value.personIncomeSplits.some(p => p.hasIncome))
    list.push("personIncome");
  list.push("outro");
  return list;
});

const totalSlides = computed(() => slides.value.length);
const { current, direction, isFirst, isLast, next, prev, onTouchStart, onTouchEnd } = useSlideNavigation(totalSlides);

const currentSlide = computed(() => slides.value[current.value] ?? "");

function handleClick(e: MouseEvent) {
  const x = e.clientX;
  const width = window.innerWidth;
  if (x > width / 2)
    next();
  else prev();
}
</script>

<template>
  <div
    v-if="status === 'pending'"
    class="grain-overlay relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-linear-to-br from-gray-950 via-purple-950/60 to-gray-950"
  >
    <!-- Floating gradient blobs -->
    <div
      class="deco-circle bg-violet-600/25 h-72 w-72"
      style="top: 15%; left: -8%; animation: loader-glow 3s ease-in-out infinite, float 6s ease-in-out infinite"
    />
    <div
      class="deco-circle bg-pink-600/20 h-56 w-56"
      style="bottom: 10%; right: -5%; animation: loader-glow 3.5s ease-in-out infinite 0.5s, float-slow 8s ease-in-out infinite"
    />
    <div
      class="deco-circle bg-amber-500/15 h-40 w-40"
      style="top: 50%; left: 60%; animation: loader-glow 4s ease-in-out infinite 1s"
    />

    <!-- Orbiting dot -->
    <div class="absolute h-48 w-48" style="animation: loader-orbit 4s linear infinite">
      <div class="h-2.5 w-2.5 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(139,92,246,0.6)]" />
    </div>

    <!-- Equalizer bars -->
    <div class="relative mb-10 flex items-end gap-1.5">
      <div
        v-for="i in 5"
        :key="i"
        class="w-2 origin-bottom rounded-full"
        :class="[
          i === 1 ? 'h-8 bg-violet-500' : '',
          i === 2 ? 'h-12 bg-purple-400' : '',
          i === 3 ? 'h-16 bg-pink-400' : '',
          i === 4 ? 'h-12 bg-amber-400' : '',
          i === 5 ? 'h-8 bg-violet-400' : '',
        ]"
        :style="{
          animation: `eq-bar ${0.6 + i * 0.15}s ease-in-out infinite ${i * 0.1}s`,
        }"
      />
    </div>

    <!-- Text -->
    <p
      class="relative font-display text-2xl font-black tracking-tight"
      style="background: linear-gradient(90deg, #c4b5fd, #f0abfc, #fbbf24, #c4b5fd); background-size: 200% auto; -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; animation: loader-text-shimmer 3s linear infinite"
    >
      Crunching the numbers
    </p>
    <p class="relative mt-2 text-sm tracking-wide text-white/30">
      Hang tight
    </p>
  </div>

  <div
    v-else-if="error"
    class="flex min-h-screen items-center justify-center bg-gray-950"
  >
    <div class="text-center">
      <p class="mb-4 text-xl text-red-400">
        Failed to load recap
      </p>
      <p class="mb-6 text-gray-500">
        {{ error.message }}
      </p>
      <UButton
        to="/"
        variant="outline"
        color="neutral"
      >
        Back to Home
      </UButton>
    </div>
  </div>

  <div
    v-else-if="recap"
    class="grain-overlay relative min-h-screen select-none overflow-hidden"
    @click="handleClick"
    @touchstart="onTouchStart"
    @touchend="onTouchEnd"
  >
    <!-- Progress bar -->
    <div class="fixed top-0 left-0 z-50 flex w-full gap-1 p-2">
      <div
        v-for="(slide, i) in slides"
        :key="slide"
        class="h-1.5 flex-1 overflow-hidden rounded-full bg-white/20"
      >
        <div
          class="h-full rounded-full bg-white transition-all duration-300"
          :style="{ width: i < current ? '100%' : i === current ? '100%' : '0%' }"
        />
      </div>
    </div>

    <!-- Slides -->
    <Transition :name="direction === 'right' ? 'slide-left' : 'slide-right'" mode="out-in">
      <RecapSlideIntro
        v-if="currentSlide === 'intro'"
        key="intro"
        :recap="recap"
      />
      <RecapSlideTotal
        v-else-if="currentSlide === 'total'"
        key="total"
        :recap="recap"
      />
      <RecapSlidePersons
        v-else-if="currentSlide === 'persons'"
        key="persons"
        :recap="recap"
      />
      <RecapSlideCategories
        v-else-if="currentSlide === 'categories'"
        key="categories"
        :recap="recap"
      />
      <RecapSlideBiggest
        v-else-if="currentSlide === 'biggest'"
        key="biggest"
        :recap="recap"
      />
      <RecapSlideComparison
        v-else-if="currentSlide === 'comparison'"
        key="comparison"
        :recap="recap"
      />
      <RecapSlideIncome
        v-else-if="currentSlide === 'income'"
        key="income"
        :recap="recap"
      />
      <RecapSlidePersonIncome
        v-else-if="currentSlide === 'personIncome'"
        key="personIncome"
        :recap="recap"
      />
      <RecapSlideOutro
        v-else-if="currentSlide === 'outro'"
        key="outro"
        :recap="recap"
      />
    </Transition>

    <!-- Navigation hint -->
    <div class="pointer-events-none fixed bottom-4 left-0 right-0 z-50 flex justify-between px-6 font-display text-sm text-white/40">
      <span :class="isFirst && 'invisible'">&larr; Back</span>
      <span :class="isLast && 'invisible'">Next &rarr;</span>
    </div>
  </div>
</template>
