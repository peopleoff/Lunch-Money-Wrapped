const BASE_URL = "https://api.lunchmoney.dev/v2";

export function lunchMoneyFetch<T>(path: string, query?: Record<string, string | number | boolean>) {
  const fileConfig = loadConfig();
  const apiKey = fileConfig?.lunchMoneyApiKey;

  if (!apiKey) {
    throw createError({ statusCode: 500, statusMessage: "No Lunch Money API key configured" });
  }

  return $fetch<T>(`${BASE_URL}${path}`, {
    query,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
}
