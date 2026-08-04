export type DuplicateTransaction = {
  id: number;
  date: string;
  payee: string | null;
  originalName: string | null; // raw bank string, shown when it differs from payee
  categoryName: string | null;
  status: string;
  notes: string | null;
};

export type DuplicateGroup = {
  payee: string;
  amountCents: number; // original-currency cents, absolute value
  currency: string;
  accountName: string | null;
  transactions: DuplicateTransaction[];
};

export type DuplicatesResponse = {
  year: number;
  month: number;
  windowDays: number;
  scannedCount: number; // eligible transactions inside the month
  potentialDoubleCountCents: number; // Σ per group: (count − 1) × |to_base|
  groups: DuplicateGroup[]; // sorted by amountCents descending
};
