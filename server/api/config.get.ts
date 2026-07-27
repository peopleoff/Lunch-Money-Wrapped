export default defineEventHandler(() => {
  const config = loadConfig();

  if (!config) {
    return {
      hasApiKey: false,
      apiKeyLast4: null,
      hasAnthropicKey: false,
      anthropicKeyLast4: null,
      persons: [],
    };
  }

  return {
    hasApiKey: !!config.lunchMoneyApiKey,
    apiKeyLast4: config.lunchMoneyApiKey
      ? config.lunchMoneyApiKey.slice(-4)
      : null,
    hasAnthropicKey: !!config.anthropicApiKey,
    anthropicKeyLast4: config.anthropicApiKey
      ? config.anthropicApiKey.slice(-4)
      : null,
    persons: config.persons,
  };
});
