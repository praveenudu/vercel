/** Shared between the API (extraction + apply) and the web app (review forms). Money in extractions is DOLLARS (what a human reads off a document); the API converts to cents on apply. */

export const DOC_TYPES = [
  { id: "lease", label: "Lease agreement", category: "lease" },
  { id: "invoice", label: "Invoice / repair / receipt", category: "receipt" },
  { id: "pm_statement", label: "Property manager statement", category: "pm_statement" },
  { id: "mortgage_1098", label: "Form 1098 (mortgage interest)", category: "tax_1098" },
  { id: "property_tax", label: "Property tax bill", category: "property_tax" },
  { id: "insurance", label: "Insurance policy / premium", category: "insurance" },
  { id: "closing_statement", label: "Closing / settlement statement", category: "closing" },
  { id: "w2", label: "Form W-2 (wages)", category: "w2" },
  { id: "bank_statement", label: "Bank statement (for P&L)", category: "bank_statement" },
  { id: "other", label: "Other", category: "other" },
] as const;

export type DocTypeId = (typeof DOC_TYPES)[number]["id"];

export const docTypeLabel = (id: string) => DOC_TYPES.find((d) => d.id === id)?.label ?? id;
export const docTypeCategory = (id: string) => DOC_TYPES.find((d) => d.id === id)?.category ?? "other";

export type ExtractedTx = {
  date: string; // YYYY-MM-DD
  amount: number; // dollars, always positive
  type: "income" | "expense";
  category: string; // Schedule E expense id or income category id
  payee: string;
  description: string;
  include: boolean;
  /** Bank statements: which property this line belongs to. null = LLC-level (not property-specific); undefined = use the document's property. */
  propertyId?: number | null;
};

export type ExtractedLease = {
  tenantName: string;
  tenantEmail: string;
  startDate: string;
  endDate: string;
  rent: number; // dollars / month
  deposit: number; // dollars
  address: string;
};

export type ExtractedW2 = {
  employer: string;
  wages: number; // box 1
  fedWithheld: number; // box 2
  ssWages: number; // box 3
  ssWithheld: number; // box 4
  medicareWages: number; // box 5
  medicareWithheld: number; // box 6
  stateWithheld: number; // box 17
};

export type ExtractedProperty = {
  address: string;
  purchasePrice: number; // dollars
  closingDate: string; // placed-in-service default
  landValue: number; // dollars, 0 if the document doesn't split land/building
};

export type Extraction = {
  docType: DocTypeId;
  taxYear: number | null;
  propertyHint: string; // address / name as printed on the document
  accountLabel: string; // bank statements: "Chase Business ****1234"
  summary: string;
  transactions: ExtractedTx[];
  lease: ExtractedLease | null;
  w2: ExtractedW2 | null;
  property: ExtractedProperty | null;
  warnings: string[];
};

export const emptyW2 = (): ExtractedW2 => ({ employer: "", wages: 0, fedWithheld: 0, ssWages: 0, ssWithheld: 0, medicareWages: 0, medicareWithheld: 0, stateWithheld: 0 });

/** Residential rental property depreciates straight-line over 27.5 years using the mid-month convention. */
export const RESIDENTIAL_LIFE_YEARS = 27.5;

/**
 * Depreciation for one property in one tax year, in cents. Mid-month convention: the first year gets
 * (12 - monthPlacedInService + 0.5) / 12 of a full year. Stops once the basis is fully recovered.
 */
export function annualDepreciation(opts: { purchasePrice: number; landPct: number; placedInService: string }, year: number) {
  const { purchasePrice, landPct, placedInService } = opts;
  if (!purchasePrice || !placedInService) return 0;
  const start = new Date(placedInService + "T12:00:00Z");
  if (Number.isNaN(start.getTime())) return 0;
  const startYear = start.getUTCFullYear();
  if (year < startYear) return 0;
  const basis = Math.round(purchasePrice * (1 - Math.min(Math.max(landPct, 0), 100) / 100));
  const full = basis / RESIDENTIAL_LIFE_YEARS;
  if (year === startYear) {
    const month = start.getUTCMonth() + 1;
    return Math.round(full * ((12 - month + 0.5) / 12));
  }
  const firstYear = full * ((12 - (start.getUTCMonth() + 1) + 0.5) / 12);
  const priorYears = year - startYear - 1;
  const recovered = firstYear + full * priorYears;
  const remaining = Math.max(0, basis - recovered);
  return Math.round(Math.min(full, remaining));
}

/**
 * Decides which imported rows are genuinely new. Existing books are matched as a multiset: if the books already hold two
 * identical rows, two incoming copies are duplicates; a third is new. (A plain "seen" set would wrongly drop a second
 * legitimate identical charge on the same day, which is common on bank statements.)
 */
export function splitDuplicates<T>(existingSigs: string[], incoming: T[], sig: (t: T) => string) {
  const have = new Map<string, number>();
  for (const s of existingSigs) have.set(s, (have.get(s) ?? 0) + 1);
  const fresh: T[] = [];
  let skipped = 0;
  for (const row of incoming) {
    const k = sig(row);
    const n = have.get(k) ?? 0;
    if (n > 0) {
      have.set(k, n - 1);
      skipped++;
    } else fresh.push(row);
  }
  return { fresh, skipped };
}
