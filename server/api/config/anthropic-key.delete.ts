export default defineEventHandler(() => {
  const existing = loadConfig();
  if (existing) {
    saveConfig({ ...existing, anthropicApiKey: "" });
  }
  return { ok: true };
});
