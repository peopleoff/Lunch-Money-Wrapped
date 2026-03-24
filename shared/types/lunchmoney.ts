import type { LmCategory, LmTransaction } from "../utils/schemas";

export type TransactionsResponse = {
  transactions: LmTransaction[];
  has_more: boolean;
};

export type CategoriesResponse = {
  categories: LmCategory[];
};
