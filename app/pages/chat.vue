<script setup lang="ts">
import DOMPurify from "dompurify";
import { marked } from "marked";

import type { ChatMessage } from "../../shared/types/chat";

useHead({ title: "Finance Chat" });

const { data: config } = await useFetch("/api/config");
const isConfigured = computed(() => !!config.value?.hasApiKey && !!config.value?.hasAnthropicKey);

const { streamChat } = useChatStream();

const messages = ref<ChatMessage[]>([]);
const input = ref("");
const sending = ref(false);
const toolStatus = ref("");
const errorMessage = ref("");
const scrollArea = ref<HTMLElement | null>(null);

const TOOL_LABELS: Record<string, string> = {
  get_spending_summary: "Crunching the numbers…",
  get_transactions: "Looking up transactions…",
  get_categories: "Fetching categories…",
  get_accounts: "Fetching accounts…",
  get_recurring: "Checking recurring charges…",
};

const EXAMPLES = [
  "How much did we spend last month?",
  "What were our top 5 categories this year?",
  "Who spent more in June?",
  "What subscriptions are we paying for?",
];

function renderMarkdown(md: string): string {
  if (import.meta.server)
    return "";
  return DOMPurify.sanitize(marked.parse(md, { async: false }));
}

async function scrollToBottom() {
  await nextTick();
  scrollArea.value?.scrollTo({ top: scrollArea.value.scrollHeight });
}

async function send(text?: string) {
  const content = (text ?? input.value).trim();
  if (!content || sending.value)
    return;

  input.value = "";
  errorMessage.value = "";
  messages.value.push({ role: "user", content });
  const history = [...messages.value];
  messages.value.push({ role: "assistant", content: "" });
  sending.value = true;
  await scrollToBottom();

  const current = messages.value[messages.value.length - 1]!;

  try {
    await streamChat(history, {
      onText: (t) => {
        toolStatus.value = "";
        current.content += t;
        scrollToBottom();
      },
      onTool: (name) => {
        toolStatus.value = TOOL_LABELS[name] ?? "Working…";
      },
      onError: (message) => {
        errorMessage.value = message;
      },
    });
  }
  catch {
    errorMessage.value = "Connection lost — try again.";
  }
  finally {
    sending.value = false;
    toolStatus.value = "";
    // Drop an empty assistant bubble if the request failed before any text.
    // Remove by identity (not a blind pop) in case "New chat" reassigned
    // messages.value while this request was still in flight.
    const idx = messages.value.indexOf(current);
    if (current.content === "" && idx !== -1)
      messages.value.splice(idx, 1);
    await scrollToBottom();
  }
}

function newChat() {
  messages.value = [];
  errorMessage.value = "";
}
</script>

<template>
  <div class="grain-overlay relative flex h-screen flex-col bg-linear-to-b from-gray-950 via-gray-950 to-violet-950/50 text-white">
    <div class="deco-circle bg-violet-600/15 top-20 -right-32 h-64 w-64" />
    <div class="deco-circle bg-pink-600/15 bottom-40 -left-20 h-48 w-48" />

    <!-- Header -->
    <div class="relative mx-auto w-full max-w-2xl px-6 pt-10 pb-4">
      <div class="flex items-center gap-4">
        <NuxtLink
          to="/"
          class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/60 transition-colors hover:bg-white/20 hover:text-white"
        >
          <UIcon name="i-lucide-arrow-left" class="h-5 w-5" />
        </NuxtLink>
        <div class="flex-1">
          <h1 class="font-display text-3xl font-black tracking-tight">
            Finance Chat
          </h1>
          <p class="text-sm text-gray-400">
            Ask anything about your Lunch Money data
          </p>
        </div>
        <UButton
          v-if="messages.length > 0"
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-plus"
          :disabled="sending"
          @click="newChat"
        >
          New chat
        </UButton>
      </div>
    </div>

    <!-- Not configured -->
    <div v-if="!isConfigured" class="relative mx-auto w-full max-w-2xl flex-1 px-6">
      <div class="rounded-2xl bg-white/5 p-8 text-center ring-1 ring-white/10">
        <UIcon name="i-lucide-key-round" class="mx-auto mb-4 h-8 w-8 text-white/40" />
        <p class="mb-2 font-display text-lg font-bold">
          Almost there
        </p>
        <p class="mb-6 text-sm text-gray-400">
          The chat assistant needs both a Lunch Money and an Anthropic API key.
        </p>
        <UButton to="/settings">
          Open Settings
        </UButton>
      </div>
    </div>

    <template v-else>
      <!-- Messages -->
      <div ref="scrollArea" class="relative mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-6 py-4">
        <!-- Empty state -->
        <div v-if="messages.length === 0" class="flex h-full flex-col items-center justify-center gap-6">
          <p class="text-sm text-gray-500">
            Try one of these:
          </p>
          <div class="flex flex-wrap justify-center gap-2">
            <button
              v-for="example in EXAMPLES"
              :key="example"
              class="cursor-pointer rounded-full bg-white/5 px-4 py-2 text-sm text-gray-300 ring-1 ring-white/10 transition-colors hover:bg-white/10 hover:text-white"
              @click="send(example)"
            >
              {{ example }}
            </button>
          </div>
        </div>

        <div v-else class="space-y-4 pb-4">
          <div
            v-for="(msg, i) in messages"
            :key="i"
            :class="msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'"
          >
            <div
              v-if="msg.role === 'user'"
              class="max-w-[85%] rounded-2xl rounded-br-md bg-violet-600/80 px-4 py-2.5 text-sm whitespace-pre-wrap"
            >
              {{ msg.content }}
            </div>
            <div
              v-else-if="msg.content"
              class="chat-markdown max-w-[85%] rounded-2xl rounded-bl-md bg-white/5 px-4 py-2.5 text-sm ring-1 ring-white/10"
              v-html="renderMarkdown(msg.content)"
            />
          </div>

          <!-- Tool / thinking status -->
          <div v-if="sending && toolStatus" class="flex items-center gap-2 text-xs text-gray-500">
            <UIcon name="i-lucide-loader-circle" class="h-3.5 w-3.5 animate-spin" />
            {{ toolStatus }}
          </div>
          <div v-else-if="sending && messages[messages.length - 1]?.content === ''" class="flex items-center gap-2 text-xs text-gray-500">
            <UIcon name="i-lucide-loader-circle" class="h-3.5 w-3.5 animate-spin" />
            Thinking…
          </div>

          <p v-if="errorMessage" class="text-sm text-red-400">
            {{ errorMessage }}
          </p>
        </div>
      </div>

      <!-- Input -->
      <div class="relative mx-auto w-full max-w-2xl px-6 pb-8">
        <form class="flex gap-3" @submit.prevent="send()">
          <UInput
            v-model="input"
            class="flex-1"
            size="lg"
            placeholder="Ask about your finances…"
            :disabled="sending"
            autofocus
          />
          <UButton
            type="submit"
            size="lg"
            icon="i-lucide-send"
            :loading="sending"
            :disabled="!input.trim()"
          />
        </form>
      </div>
    </template>
  </div>
</template>

<style scoped>
.chat-markdown :deep(p) {
  margin-bottom: 0.5rem;
}
.chat-markdown :deep(p:last-child) {
  margin-bottom: 0;
}
.chat-markdown :deep(table) {
  width: 100%;
  margin: 0.5rem 0;
  border-collapse: collapse;
  font-size: 0.8125rem;
}
.chat-markdown :deep(th),
.chat-markdown :deep(td) {
  padding: 0.25rem 0.5rem;
  text-align: left;
  border-bottom: 1px solid rgb(255 255 255 / 0.1);
}
.chat-markdown :deep(th) {
  color: rgb(255 255 255 / 0.6);
  font-weight: 600;
}
.chat-markdown :deep(ul),
.chat-markdown :deep(ol) {
  margin: 0.5rem 0;
  padding-left: 1.25rem;
  list-style: disc;
}
.chat-markdown :deep(ol) {
  list-style: decimal;
}
.chat-markdown :deep(strong) {
  font-weight: 700;
}
.chat-markdown :deep(code) {
  background: rgb(255 255 255 / 0.1);
  border-radius: 0.25rem;
  padding: 0.0625rem 0.25rem;
  font-size: 0.75rem;
}
</style>
