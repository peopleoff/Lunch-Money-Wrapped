import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

const bodySchema = z.object({
  apiKey: z.string().min(1),
});

export default defineEventHandler(async (event) => {
  const { apiKey } = await readValidatedBody(event, bodySchema.parse);

  try {
    const client = new Anthropic({ apiKey });
    await client.models.list({ limit: 1 });

    // Save the key immediately on successful validation
    const existing = loadConfig();
    saveConfig({
      lunchMoneyApiKey: existing?.lunchMoneyApiKey ?? "",
      persons: existing?.persons ?? [],
      anthropicApiKey: apiKey,
    });

    return { valid: true };
  }
  catch {
    return { valid: false };
  }
});
