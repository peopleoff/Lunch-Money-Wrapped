import { z } from "zod";

// Route param validation for recap endpoint (e.g. "2026-03")
// Validates format then transforms into typed year/month numbers
export const recapSlugSchema = z.object({
  slug: z.string().regex(/^\d{4}-\d{2}$/, "Expected format: YYYY-MM"),
}).transform(({ slug }) => {
  const [yearStr, monthStr] = slug.split("-") as [string, string];
  return { year: Number(yearStr), month: Number(monthStr) };
});

export type RecapSlug = z.output<typeof recapSlugSchema>;

// Lunch Money transaction shape (fields we use)
export const lmTransactionSchema = z.object({
  id: z.number(),
  date: z.string(),
  amount: z.string(),
  currency: z.string(),
  to_base: z.number(),
  payee: z.string().nullable(),
  original_name: z.string().nullable(),
  category_id: z.number().nullable(),
  notes: z.string().nullable(),
  status: z.string(),
  is_pending: z.boolean(),
  is_split_parent: z.boolean(),
  split_parent_id: z.number().nullable(),
  is_group_parent: z.boolean(),
  group_parent_id: z.number().nullable(),
  plaid_account_id: z.number().nullable(),
  manual_account_id: z.number().nullable(),
  tag_ids: z.array(z.number()),
});

export type LmTransaction = z.infer<typeof lmTransactionSchema>;

// Lunch Money category shape (fields we use)
export const lmCategorySchema = z.object({
  id: z.number(),
  name: z.string(),
  is_income: z.boolean(),
  exclude_from_budget: z.boolean(),
  exclude_from_totals: z.boolean(),
  is_group: z.boolean(),
  group_id: z.number().nullable(),
});

export type LmCategory = z.infer<typeof lmCategorySchema>;

// App config schema for settings page
export const appConfigSchema = z.object({
  lunchMoneyApiKey: z.string().default(""),
  anthropicApiKey: z.string().default(""),
  persons: z.array(z.object({
    name: z.string().min(1, "Name is required"),
    accountIds: z.array(z.number()),
  })).default([]),
});
