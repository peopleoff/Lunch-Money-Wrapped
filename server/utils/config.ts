import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { AppConfig } from "../../shared/types/config";

const CONFIG_PATH = join(process.cwd(), "data", "config.json");

let _cachedConfig: AppConfig | null = null;

export function loadConfig(): AppConfig | null {
  if (_cachedConfig)
    return _cachedConfig;

  if (!existsSync(CONFIG_PATH))
    return null;

  try {
    const raw = readFileSync(CONFIG_PATH, "utf-8");
    _cachedConfig = JSON.parse(raw) as AppConfig;
    return _cachedConfig;
  }
  catch {
    return null;
  }
}

export function saveConfig(config: AppConfig): void {
  const dir = join(process.cwd(), "data");
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), "utf-8");
  _cachedConfig = config;
}

export function invalidateConfigCache(): void {
  _cachedConfig = null;
}

export function getHasHousehold(): boolean {
  const config = loadConfig();
  return (config?.persons.length ?? 0) > 0;
}

export function getPersonNames(): string[] {
  const config = loadConfig();
  if (!config || config.persons.length === 0)
    return [];
  return config.persons.map(p => p.name);
}

export function getPersonForTransaction(tx: { plaid_account_id: number | null; manual_account_id: number | null }): string | null {
  const config = loadConfig();

  if (!config || config.persons.length === 0)
    return null;

  const id = tx.plaid_account_id ?? tx.manual_account_id;
  if (id === null)
    return null;

  for (const p of config.persons) {
    if (p.accountIds.includes(id))
      return p.name;
  }

  return null;
}
