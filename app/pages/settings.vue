<script setup lang="ts">
useHead({ title: "Settings" });

// Load existing config
const { data: savedConfig, refresh: refreshConfig } = await useFetch("/api/config");

// Form state
const apiKey = ref("");
const apiKeyTouched = ref(false);
const anthropicKey = ref("");
const anthropicKeyTouched = ref(false);
const persons = ref<{ name: string; accountIds: number[] }[]>([]);

// Populate form from saved config
watchEffect(() => {
  if (savedConfig.value) {
    if (!apiKeyTouched.value) {
      apiKey.value = savedConfig.value.hasApiKey ? `••••••••${savedConfig.value.apiKeyLast4}` : "";
    }
    if (!anthropicKeyTouched.value) {
      anthropicKey.value = savedConfig.value.hasAnthropicKey ? `••••••••${savedConfig.value.anthropicKeyLast4}` : "";
    }
    const saved = savedConfig.value.persons.map(p => ({ ...p, accountIds: [...p.accountIds] }));
    persons.value = saved.length > 0 ? saved : [{ name: "", accountIds: [] }];
  }
});

// API key validation
const keyValidation = ref<{ valid: boolean; userName: string | null } | null>(null);
const keyTesting = ref(false);
const keyError = ref("");

function onApiKeyInput() {
  apiKeyTouched.value = true;
  keyValidation.value = null;
  keyError.value = "";
}

// Anthropic API key
const anthropicValidation = ref<{ valid: boolean } | null>(null);
const anthropicTesting = ref(false);
const anthropicError = ref("");
const confirmDeleteAnthropicKey = ref(false);

function onAnthropicKeyInput() {
  anthropicKeyTouched.value = true;
  anthropicValidation.value = null;
  anthropicError.value = "";
}

async function testAnthropicConnection() {
  if (!anthropicKey.value || !anthropicKeyTouched.value)
    return;
  anthropicTesting.value = true;
  anthropicError.value = "";
  try {
    const result = await $fetch("/api/config/validate-anthropic-key", {
      method: "POST",
      body: { apiKey: anthropicKey.value },
    });
    anthropicValidation.value = result;
    if (result.valid) {
      await refreshConfig();
      anthropicKeyTouched.value = false;
      anthropicKey.value = `••••••••${savedConfig.value?.anthropicKeyLast4 ?? ""}`;
    }
    else {
      anthropicError.value = "Invalid API key";
    }
  }
  catch {
    anthropicError.value = "Failed to test connection";
  }
  finally {
    anthropicTesting.value = false;
  }
}

async function removeAnthropicKey() {
  await $fetch("/api/config/anthropic-key", { method: "DELETE" });
  await refreshConfig();
  anthropicKey.value = "";
  anthropicKeyTouched.value = false;
  anthropicValidation.value = null;
}

async function testConnection() {
  if (!apiKey.value || !apiKeyTouched.value)
    return;
  keyTesting.value = true;
  keyError.value = "";
  try {
    const result = await $fetch("/api/config/validate-key", {
      method: "POST",
      body: { apiKey: apiKey.value },
    });
    keyValidation.value = result;
    if (result.valid) {
      // Key was saved server-side, refresh config and reset touched state
      await refreshConfig();
      apiKeyTouched.value = false;
      apiKey.value = `••••••••${savedConfig.value?.apiKeyLast4 ?? ""}`;
    }
    else {
      keyError.value = "Invalid API key";
    }
  }
  catch {
    keyError.value = "Failed to test connection";
  }
  finally {
    keyTesting.value = false;
  }
}

// Accounts
type Account = { id: number; name: string; display_name?: string; institution_name: string; type: string; subtype: string };
const accounts = ref<Account[]>([]);
const accountsLoading = ref(false);
const accountsError = ref("");

async function removeApiKey() {
  await $fetch("/api/config/api-key", { method: "DELETE" });
  await refreshConfig();
  apiKey.value = "";
  apiKeyTouched.value = false;
  keyValidation.value = null;
  accounts.value = [];
}

// Determine if we have a valid API key (either saved or just validated)
const hasValidKey = computed(() => {
  return keyValidation.value?.valid || (savedConfig.value?.hasApiKey && !apiKeyTouched.value);
});

async function fetchAccounts() {
  accountsLoading.value = true;
  accountsError.value = "";
  try {
    const data = await $fetch("/api/accounts");
    accounts.value = [
      ...data.plaid_accounts.map((a: any) => ({ ...a })),
      ...data.manual_accounts.map((a: any) => ({ ...a })),
    ];
  }
  catch {
    accountsError.value = "Failed to fetch accounts. Make sure your API key is saved first.";
  }
  finally {
    accountsLoading.value = false;
  }
}

// Load accounts when we have a valid key
watch(hasValidKey, (valid) => {
  if (valid && accounts.value.length === 0)
    fetchAccounts();
}, { immediate: true });

// Account assignment helpers
function getAccountOwner(accountId: number): string | null {
  for (const p of persons.value) {
    if (p.accountIds.includes(accountId))
      return p.name;
  }
  return null;
}

function assignAccount(accountId: number, target: string) {
  // Remove from everywhere first
  for (const p of persons.value) {
    p.accountIds = p.accountIds.filter(id => id !== accountId);
  }

  if (target === "__none__") {
    // Just unassign
  }
  else {
    const person = persons.value.find(p => p.name === target);
    if (person)
      person.accountIds.push(accountId);
  }
  autoSave();
}

// Person management
function addPerson() {
  persons.value.push({ name: "", accountIds: [] });
  autoSave();
}

function removePerson(index: number) {
  persons.value.splice(index, 1);
  autoSave();
}

// Auto-save
const autoSaveStatus = ref<"idle" | "saving" | "saved" | "error">("idle");
let saveTimer: ReturnType<typeof setTimeout> | undefined;

async function saveNow() {
  autoSaveStatus.value = "saving";
  try {
    await $fetch("/api/config", {
      method: "PUT",
      body: {
        lunchMoneyApiKey: "",
        persons: persons.value.filter(p => p.name.trim()),
      },
    });
    autoSaveStatus.value = "saved";
    setTimeout(() => {
      autoSaveStatus.value = "idle";
    }, 2000);
  }
  catch {
    autoSaveStatus.value = "error";
  }
}

function autoSave() {
  saveNow();
}

function autoSaveDebounced() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(), 500);
}

// Confirm dialogs
const confirmDeleteKey = ref(false);
const confirmDeletePerson = ref<number | null>(null);

const personDeleteOpen = computed({
  get: () => confirmDeletePerson.value !== null,
  set: (v) => {
    if (!v)
      confirmDeletePerson.value = null;
  },
});
const personDeleteName = computed(() =>
  confirmDeletePerson.value !== null
    ? persons.value[confirmDeletePerson.value]?.name || `Person ${confirmDeletePerson.value + 1}`
    : "",
);
function confirmRemovePerson() {
  if (confirmDeletePerson.value !== null) {
    removePerson(confirmDeletePerson.value);
    confirmDeletePerson.value = null;
  }
}

function accountLabel(account: Account): string {
  const name = account.display_name || account.name;
  return account.institution_name ? `${name} (${account.institution_name})` : name;
}
</script>

<template>
  <div class="grain-overlay relative min-h-screen bg-linear-to-b from-gray-950 via-gray-950 to-violet-950/50 text-white">
    <div class="deco-circle bg-violet-600/15 top-20 -right-32 h-64 w-64" />
    <div class="deco-circle bg-pink-600/15 bottom-40 -left-20 h-48 w-48" />

    <div class="relative mx-auto max-w-2xl px-6 py-12">
      <!-- Header -->
      <div class="mb-10 flex items-center gap-4">
        <NuxtLink
          to="/"
          class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white/60 transition-colors hover:bg-white/20 hover:text-white"
        >
          <UIcon name="i-lucide-arrow-left" class="h-5 w-5" />
        </NuxtLink>
        <div>
          <h1 class="font-display text-3xl font-black tracking-tight">
            Settings
          </h1>
          <p class="text-sm text-gray-400">
            Configure your Lunch Money connection and household
          </p>
        </div>
      </div>

      <!-- API Key Section -->
      <section class="mb-8 rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
        <h2 class="mb-4 font-display text-lg font-bold">
          Lunch Money API Key
        </h2>
        <div class="flex gap-3">
          <UFormField class="flex-1">
            <UInput
              v-model="apiKey"
              type="text"
              placeholder="Enter your API key"
              size="lg"
              @input="onApiKeyInput"
            />
          </UFormField>
          <UButton
            :loading="keyTesting"
            :disabled="!apiKey || !apiKeyTouched"
            color="neutral"
            variant="subtle"
            size="lg"
            @click="testConnection"
          >
            Test Connection
          </UButton>
        </div>
        <p v-if="keyError" class="mt-2 text-sm text-red-400">
          {{ keyError }}
        </p>
        <p v-else-if="keyValidation?.valid" class="mt-2 text-sm text-emerald-400">
          Connected as {{ keyValidation.userName }}
        </p>
        <div v-else-if="savedConfig?.hasApiKey && !apiKeyTouched" class="mt-2 flex items-center gap-3">
          <p class="text-sm text-gray-500">
            API key is configured (ending in {{ savedConfig.apiKeyLast4 }})
          </p>
          <UButton
            color="error"
            variant="ghost"
            size="xs"
            icon="i-lucide-trash-2"
            @click="confirmDeleteKey = true;"
          >
            Remove
          </UButton>
        </div>
        <p class="mt-3 text-xs text-gray-500">
          Find your API key at <NuxtLink to="https://my.lunchmoney.app/developers" external>
            Lunch Money
          </NuxtLink> under Settings &rarr; Developers
        </p>
      </section>

      <!-- Anthropic API Key Section -->
      <section class="mb-8 rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
        <h2 class="mb-4 font-display text-lg font-bold">
          Anthropic API Key
        </h2>
        <p class="mb-4 text-sm text-gray-400">
          Powers the finance chat assistant. Usage is billed to your Anthropic account.
        </p>
        <div class="flex gap-3">
          <UFormField class="flex-1">
            <UInput
              v-model="anthropicKey"
              type="text"
              placeholder="sk-ant-..."
              size="lg"
              @input="onAnthropicKeyInput"
            />
          </UFormField>
          <UButton
            :loading="anthropicTesting"
            :disabled="!anthropicKey || !anthropicKeyTouched"
            color="neutral"
            variant="subtle"
            size="lg"
            @click="testAnthropicConnection"
          >
            Test Connection
          </UButton>
        </div>
        <p v-if="anthropicError" class="mt-2 text-sm text-red-400">
          {{ anthropicError }}
        </p>
        <p v-else-if="anthropicValidation?.valid" class="mt-2 text-sm text-emerald-400">
          Key verified
        </p>
        <div v-else-if="savedConfig?.hasAnthropicKey && !anthropicKeyTouched" class="mt-2 flex items-center gap-3">
          <p class="text-sm text-gray-500">
            API key is configured (ending in {{ savedConfig.anthropicKeyLast4 }})
          </p>
          <UButton
            color="error"
            variant="ghost"
            size="xs"
            icon="i-lucide-trash-2"
            @click="confirmDeleteAnthropicKey = true;"
          >
            Remove
          </UButton>
        </div>
        <p class="mt-3 text-xs text-gray-500">
          Create a key at <NuxtLink to="https://console.anthropic.com/settings/keys" external>
            console.anthropic.com
          </NuxtLink>
        </p>
      </section>

      <!-- Household Section -->
      <section class="mb-8 rounded-2xl bg-white/5 p-6 ring-1 ring-white/10">
        <div class="mb-4 flex items-center justify-between">
          <div>
            <div class="flex items-center gap-3">
              <h2 class="font-display text-lg font-bold">
                Household
              </h2>
              <span v-if="autoSaveStatus === 'saving'" class="text-xs text-gray-500">Saving...</span>
              <span v-else-if="autoSaveStatus === 'saved'" class="text-xs text-emerald-400">Saved</span>
              <span v-else-if="autoSaveStatus === 'error'" class="text-xs text-red-400">Error saving</span>
            </div>
            <p class="text-sm text-gray-400">
              Add people and assign their accounts
            </p>
          </div>
        </div>

        <!-- Persons -->
        <div class="mb-4 space-y-4">
          <div
            v-for="(person, i) in persons"
            :key="i"
            class="rounded-xl bg-white/5 p-4 ring-1 ring-white/10"
          >
            <div class="mb-3 flex items-center gap-3">
              <UFormField class="flex-1">
                <UInput
                  v-model="person.name"
                  :placeholder="`Person ${i + 1}`"
                  size="lg"
                  @update:model-value="autoSaveDebounced"
                />
              </UFormField>
              <UButton
                color="error"
                variant="ghost"
                size="sm"
                icon="i-lucide-trash-2"
                @click="confirmDeletePerson = i;"
              />
            </div>
            <div v-if="accounts.length > 0" class="space-y-1">
              <p class="mb-2 text-xs font-medium text-gray-400 uppercase">
                Assigned accounts
              </p>
              <div
                v-for="account in accounts"
                :key="account.id"
                class="flex items-center gap-2"
              >
                <UCheckbox
                  :model-value="person.accountIds.includes(account.id)"
                  :label="accountLabel(account)"
                  :disabled="!person.accountIds.includes(account.id) && getAccountOwner(account.id) !== null"
                  @update:model-value="(val: boolean | 'indeterminate') => assignAccount(account.id, val === true ? person.name : '__none__')"
                />
                <span
                  v-if="!person.accountIds.includes(account.id) && getAccountOwner(account.id)"
                  class="text-xs text-gray-600"
                >
                  ({{ getAccountOwner(account.id) }})
                </span>
              </div>
            </div>
          </div>
        </div>

        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-plus"
          block
          @click="addPerson"
        >
          Add Person
        </UButton>

        <!-- Load accounts button when no accounts loaded -->
        <div v-if="accounts.length === 0 && hasValidKey" class="mt-4">
          <UButton
            :loading="accountsLoading"
            color="neutral"
            variant="subtle"
            block
            @click="fetchAccounts"
          >
            Load Accounts
          </UButton>
          <p v-if="accountsError" class="mt-2 text-sm text-red-400">
            {{ accountsError }}
          </p>
        </div>
        <p v-else-if="accounts.length === 0 && !hasValidKey" class="mt-4 text-sm text-gray-600">
          Add and test your API key first to load accounts.
        </p>
      </section>
    </div>

    <!-- Confirm: Remove API Key -->
    <UModal
      v-model:open="confirmDeleteKey"
      title="Remove API Key?"
      :close="false"
    >
      <template #body>
        <p class="text-sm text-gray-400">
          This will disconnect your Lunch Money account. You can re-add it later.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-3">
          <UButton
            color="neutral"
            variant="subtle"
            @click="confirmDeleteKey = false;"
          >
            Cancel
          </UButton>
          <UButton color="error" @click="removeApiKey(); confirmDeleteKey = false">
            Remove
          </UButton>
        </div>
      </template>
    </UModal>

    <!-- Confirm: Remove Anthropic Key -->
    <UModal
      v-model:open="confirmDeleteAnthropicKey"
      title="Remove Anthropic API Key?"
      :close="false"
    >
      <template #body>
        <p class="text-sm text-gray-400">
          The finance chat assistant will stop working until you add a key again.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-3">
          <UButton
            color="neutral"
            variant="subtle"
            @click="confirmDeleteAnthropicKey = false;"
          >
            Cancel
          </UButton>
          <UButton color="error" @click="removeAnthropicKey(); confirmDeleteAnthropicKey = false">
            Remove
          </UButton>
        </div>
      </template>
    </UModal>

    <!-- Confirm: Remove Person -->
    <UModal
      v-model:open="personDeleteOpen"
      title="Remove Person?"
      :close="false"
    >
      <template #body>
        <p class="text-sm text-gray-400">
          {{ personDeleteName }} and all their account assignments will be removed.
        </p>
      </template>
      <template #footer>
        <div class="flex justify-end gap-3">
          <UButton
            color="neutral"
            variant="subtle"
            @click="confirmDeletePerson = null;"
          >
            Cancel
          </UButton>
          <UButton color="error" @click="confirmRemovePerson">
            Remove
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
