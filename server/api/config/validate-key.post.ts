import { z } from "zod";

const bodySchema = z.object({
  apiKey: z.string().min(1),
});

export default defineEventHandler(async (event) => {
  const { apiKey } = await readValidatedBody(event, bodySchema.parse);

  try {
    const data = await $fetch<{ name: string }>("https://api.lunchmoney.dev/v2/me", {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    // Save the key immediately on successful validation
    const existing = loadConfig();
    saveConfig({
      lunchMoneyApiKey: apiKey,
      persons: existing?.persons ?? [],
    });

    return { valid: true, userName: data.name };
  }
  catch {
    return { valid: false, userName: null };
  }
});
