import { appConfigSchema } from "../../shared/utils/schemas";

export default defineEventHandler(async (event) => {
  const body = await readValidatedBody(event, appConfigSchema.parse);

  // If the API key is empty, preserve the existing one from the saved config
  if (!body.lunchMoneyApiKey) {
    const existing = loadConfig();
    if (existing?.lunchMoneyApiKey) {
      body.lunchMoneyApiKey = existing.lunchMoneyApiKey;
    }
  }

  saveConfig(body);

  return { ok: true };
});
