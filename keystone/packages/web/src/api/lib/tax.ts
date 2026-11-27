import { SCHEDULE_E_EXPENSES } from "../../shared/plans";
import { annualDepreciation, type ExtractedW2 } from "../../shared/intake";

/** Pure tax-prep logic. Everything here is cents. Kept free of DB access so it can be unit-tested. */

type Prop = { id: number; name: string; address: string; purchasePrice: number; landPct: number; placedInService: string };
type Tx = { id: number; propertyId: number | null; date: string; amount: number; type: string; category: string; payee: string; description: string; source: string };
type Doc = { id: number; propertyId: number | null; category: string; taxYear: number | null; createdAt: Date | string };
type Vendor = { id: number; name: string; company: string; w9OnFile: boolean };
type PaidInvoice = { vendorId: number; amount: number; paidAt: string | null };

export type ChecklistItem = {
  key: string; // stable id used for "not applicable" marks
  propertyId: number | null;
  label: string;
  hint: string;
  status: "done" | "missing" | "na";
  action?: "upload" | "depreciation" | "w2" | "profile" | "review";
};

export type PropertyTax = {
  propertyId: number | null;
  name: string;
  income: number; // Schedule E line 3 (excludes held security deposits)
  expenses: Record<string, number>; // by Schedule E category id (depreciation included)
  depreciationComputed: boolean; // true when line 18 is the estimate, not entered books
  depreciation: number;
  totalExpenses: number;
  net: number;
};

export type TaxSummary = {
  year: number;
  properties: PropertyTax[];
  totals: { income: number; expenses: number; depreciation: number; net: number };
  w2: { entries: ExtractedW2[]; wages: number; fedWithheld: number; stateWithheld: number };
  filingStatus: string;
  checklist: ChecklistItem[];
  warnings: string[];
  readiness: { done: number; total: number };
};

const inYear = (d: string, year: number) => d.startsWith(String(year));
const docYear = (d: Doc) => d.taxYear ?? new Date(d.createdAt).getFullYear();

export function buildTaxSummary(i: {
  year: number;
  props: Prop[];
  txs: Tx[];
  docs: Doc[];
  vendors: Vendor[];
  paidInvoices: PaidInvoice[];
  profile: { filingStatus: string; w2: ExtractedW2[]; na: string[] } | null;
  pendingReview: number;
}): TaxSummary {
  const { year } = i;
  const txs = i.txs.filter((t) => inYear(t.date, year));
  const docs = i.docs.filter((d) => docYear(d) === year);
  const na = new Set(i.profile?.na ?? []);
  const warnings: string[] = [];

  const mk = (propertyId: number | null, name: string, ptx: Tx[], prop?: Prop): PropertyTax => {
    const income = ptx.filter((t) => t.type === "income" && t.category !== "deposits").reduce((a, t) => a + t.amount, 0);
    const expenses: Record<string, number> = {};
    for (const t of ptx.filter((x) => x.type === "expense")) expenses[t.category] = (expenses[t.category] ?? 0) + t.amount;
    // Depreciation is computed from the property's basis unless the books already carry a depreciation entry.
    let computed = false;
    if (prop && !expenses.depreciation) {
      const d = annualDepreciation(prop, year);
      if (d > 0) {
        expenses.depreciation = d;
        computed = true;
      }
    }
    const totalExpenses = Object.values(expenses).reduce((a, b) => a + b, 0);
    return { propertyId, name, income, expenses, depreciationComputed: computed, depreciation: expenses.depreciation ?? 0, totalExpenses, net: income - totalExpenses };
  };

  const properties = i.props.map((p) => mk(p.id, p.name, txs.filter((t) => t.propertyId === p.id), p));
  const unassigned = txs.filter((t) => t.propertyId == null || !i.props.some((p) => p.id === t.propertyId));
  if (unassigned.length) {
    properties.push(mk(null, "Unassigned (no property)", unassigned));
    warnings.push(`${unassigned.length} transaction${unassigned.length > 1 ? "s aren't" : " isn't"} assigned to a property. Schedule E is filed per property, so assign them in Cash Management.`);
  }

  const totals = {
    income: properties.reduce((a, p) => a + p.income, 0),
    expenses: properties.reduce((a, p) => a + p.totalExpenses, 0),
    depreciation: properties.reduce((a, p) => a + p.depreciation, 0),
    net: properties.reduce((a, p) => a + p.net, 0),
  };

  const other = txs.filter((t) => t.type === "expense" && t.category === "other");
  if (other.length) warnings.push(`${other.length} expense${other.length > 1 ? "s are" : " is"} filed under "Other" (${fmt(other.reduce((a, t) => a + t.amount, 0))}). Re-categorize any that fit a specific Schedule E line.`);
  const deposits = txs.filter((t) => t.type === "income" && t.category === "deposits").reduce((a, t) => a + t.amount, 0);
  if (deposits) warnings.push(`${fmt(deposits)} of security deposits was left out of rental income (refundable deposits are not income until kept).`);
  if (properties.some((p) => p.depreciationComputed)) warnings.push("Depreciation (line 18) is an estimate from purchase price, land %, and in-service date using the 27.5-year mid-month method. Your CPA must confirm it and file Form 4562 for newly placed property.");
  if (totals.net < 0) warnings.push("The rentals show a net loss. Passive-activity limits (Form 8582) may restrict how much you can deduct against W-2 income — your CPA will apply that.");
  if (i.pendingReview) warnings.push(`${i.pendingReview} imported document${i.pendingReview > 1 ? "s are" : " is"} still waiting for review in Smart Import and isn't in these numbers yet.`);

  const vendorPaid = new Map<number, number>();
  for (const inv of i.paidInvoices.filter((x) => (x.paidAt ?? "").startsWith(String(year)))) vendorPaid.set(inv.vendorId, (vendorPaid.get(inv.vendorId) ?? 0) + inv.amount);
  const need1099 = i.vendors.filter((v) => (vendorPaid.get(v.id) ?? 0) >= 60000 && !v.w9OnFile);
  if (need1099.length) warnings.push(`${need1099.length} vendor${need1099.length > 1 ? "s were" : " was"} paid $600 or more without a W-9 on file: ${need1099.map((v) => v.company || v.name).join(", ")}. 1099-NEC forms are due January 31.`);

  const checklist: ChecklistItem[] = [];
  const push = (key: string, propertyId: number | null, label: string, hint: string, ok: boolean, action: ChecklistItem["action"]) =>
    checklist.push({ key, propertyId, label, hint, status: ok ? "done" : na.has(key) ? "na" : "missing", action });

  for (const p of i.props) {
    const pd = docs.filter((d) => d.propertyId === p.id);
    const pt = txs.filter((t) => t.propertyId === p.id);
    const has = (cat: string) => pd.some((d) => d.category === cat);
    const hasTx = (cat: string) => pt.some((t) => t.category === cat);
    push(`${p.id}:income`, p.id, `${p.name}: rental income`, "A property-manager annual statement, or rent payments recorded in Keystone.", has("pm_statement") || pt.some((t) => t.type === "income"), "upload");
    push(`${p.id}:mortgage`, p.id, `${p.name}: Form 1098 (mortgage interest)`, "From your lender in January. Mark N/A if there's no mortgage.", has("tax_1098") || hasTx("mortgage_interest"), "upload");
    push(`${p.id}:proptax`, p.id, `${p.name}: property tax bill`, "County/school tax bill, or the escrow amount on your 1098.", has("property_tax") || hasTx("taxes"), "upload");
    push(`${p.id}:insurance`, p.id, `${p.name}: insurance premium`, "Landlord policy declarations or premium receipt.", has("insurance") || hasTx("insurance"), "upload");
    push(`${p.id}:depreciation`, p.id, `${p.name}: depreciation set up`, "Needs purchase price and the date it was first rented/ready to rent.", p.purchasePrice > 0 && !!p.placedInService, "depreciation");
  }
  push("profile:w2", null, "W-2 wages", "Upload your W-2 or enter it by hand. Mark N/A if you had no W-2 job.", (i.profile?.w2.length ?? 0) > 0, "w2");
  push("profile:filing", null, "Filing status", "Single, married filing jointly, etc.", !!i.profile?.filingStatus, "profile");
  if (i.pendingReview) checklist.push({ key: "review", propertyId: null, label: `${i.pendingReview} imported document${i.pendingReview > 1 ? "s" : ""} to review`, hint: "Confirm what the AI read before it lands in your books.", status: "missing", action: "review" });

  const counted = checklist.filter((c) => c.status !== "na");
  const w2 = i.profile?.w2 ?? [];
  return {
    year,
    properties,
    totals,
    // W-2 entries are stored as printed (dollars); the summary totals are cents like everything else here.
    w2: { entries: w2, wages: toCents(w2.reduce((a, w) => a + w.wages, 0)), fedWithheld: toCents(w2.reduce((a, w) => a + w.fedWithheld, 0)), stateWithheld: toCents(w2.reduce((a, w) => a + w.stateWithheld, 0)) },
    filingStatus: i.profile?.filingStatus ?? "",
    checklist,
    warnings,
    readiness: { done: counted.filter((c) => c.status === "done").length, total: counted.length },
  };
}

const toCents = (dollars: number) => Math.round(dollars * 100);
const fmt = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Schedule E line order used by the printable package. */
export const SCHEDULE_E_ROWS = SCHEDULE_E_EXPENSES;
