<script setup lang="ts">
useSeoMeta({
  description: "Spotify Wrapped-style monthly spending recaps for your household.",
});

// Check if API key is configured
const { data: config } = await useFetch("/api/config");
const showWelcome = computed(() => !config.value?.hasApiKey);

const currentYear = 2026;
const currentMonth = new Date().getMonth() + 1;

const monthGradients = [
  "from-violet-600 to-purple-800",
  "from-blue-600 to-indigo-800",
  "from-teal-500 to-cyan-800",
  "from-emerald-500 to-green-800",
  "from-lime-500 to-emerald-700",
  "from-amber-500 to-yellow-700",
  "from-orange-500 to-red-700",
  "from-rose-500 to-pink-700",
  "from-fuchsia-500 to-purple-700",
  "from-amber-600 to-orange-800",
  "from-red-500 to-rose-700",
  "from-indigo-500 to-blue-700",
];

const months = computed(() =>
  MONTH_NAMES.map((name, i) => ({
    name,
    short: MONTH_NAMES_SHORT[i],
    month: i + 1,
    slug: `${currentYear}-${String(i + 1).padStart(2, "0")}`,
    available: i + 1 <= currentMonth,
    gradient: monthGradients[i],
  })),
);
</script>

<template>
  <div class="grain-overlay relative min-h-screen bg-linear-to-b from-gray-950 via-gray-950 to-violet-950/50 text-white">
    <!-- Decorative blurred circles -->
    <div class="deco-circle bg-violet-600/20 top-20 -left-32 h-64 w-64" />
    <div class="deco-circle bg-pink-600/20 top-40 -right-20 h-48 w-48" />
    <div class="deco-circle bg-amber-600/15 bottom-20 left-1/3 h-56 w-56" />

    <!-- Duplicates + Chat + Settings links -->
    <div class="fixed top-5 right-5 z-50 flex gap-2">
      <NuxtLink
        to="/duplicates"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-copy" class="h-5 w-5" />
      </NuxtLink>
      <NuxtLink
        to="/chat"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-message-circle" class="h-5 w-5" />
      </NuxtLink>
      <NuxtLink
        to="/settings"
        class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/40 transition-colors hover:bg-white/20 hover:text-white"
      >
        <UIcon name="i-lucide-settings" class="h-5 w-5" />
      </NuxtLink>
    </div>

    <div class="relative mx-auto max-w-2xl px-6 py-16">
      <h1 class="mb-2 text-center font-display text-7xl font-black tracking-tight">
        <span class="bg-linear-to-r from-violet-400 via-pink-400 to-amber-400 bg-clip-text text-transparent">
          Lunch Money Wrapped
        </span>
      </h1>
      <p class="mb-12 text-center text-lg text-gray-400">
        {{ currentYear }} Monthly Recaps
      </p>

      <div class="grid grid-cols-3 gap-4 sm:grid-cols-4">
        <NuxtLink
          v-for="m in months"
          :key="m.month"
          :to="m.available ? `/recap/${m.slug}` : undefined"
          class="animate-fade-up group relative flex flex-col items-center justify-center rounded-2xl p-8 transition-all duration-200"
          :class="[
            m.available
              ? `bg-linear-to-br ${m.gradient} hover:scale-105 cursor-pointer shadow-lg`
              : 'bg-gray-800/50 cursor-default opacity-40',
          ]"
          :style="{ animationDelay: `${m.month * 60}ms` }"
        >
          <span class="font-display text-4xl font-black text-white drop-shadow">
            {{ m.short }}
          </span>
          <span
            v-if="m.available"
            class="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-white opacity-0 group-hover:opacity-100 transition-opacity"
          />
        </NuxtLink>
      </div>
    </div>

    <!-- Welcome overlay for first-time setup -->
    <Transition name="fade">
      <div
        v-if="showWelcome"
        class="fixed inset-0 z-[100] flex items-center justify-center bg-gray-950/80 backdrop-blur-sm"
      >
        <div class="animate-scale-in mx-6 max-w-md rounded-3xl bg-linear-to-br from-gray-900 to-gray-950 p-10 text-center ring-1 ring-white/10 shadow-2xl">
          <div class="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-linear-to-br from-violet-500 to-pink-500">
            <UIcon name="i-lucide-home" class="h-8 w-8 text-white" />
          </div>
          <h2 class="mb-2 font-display text-2xl font-black tracking-tight">
            Welcome to Lunch Money Wrapped
          </h2>
          <p class="mb-8 text-sm text-gray-400 leading-relaxed">
            Connect your Lunch Money account to start seeing Wrapped-style recaps of your monthly spending.
          </p>
          <UButton
            to="/settings"
            size="lg"
            block
          >
            Get Started
          </UButton>
        </div>
      </div>
    </Transition>
  </div>
</template>
