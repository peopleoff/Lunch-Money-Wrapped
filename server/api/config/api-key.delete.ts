export default defineEventHandler(() => {
  const existing = loadConfig();
  if (existing) {
    saveConfig({ ...existing, lunchMoneyApiKey: "" });
  }
  return { ok: true };
});
