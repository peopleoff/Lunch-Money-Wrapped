export type PersonConfig = {
  name: string;
  accountIds: number[];
};

export type LunchMoneyWrappedConfig = {
  persons: PersonConfig[];
};

export type AppConfig = LunchMoneyWrappedConfig & {
  lunchMoneyApiKey: string;
  anthropicApiKey?: string;
};
