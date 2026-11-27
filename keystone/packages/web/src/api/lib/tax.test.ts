import { describe, expect, test } from "bun:test";
import { annualDepreciation } from "../../shared/intake";
import { buildTaxSummary } from "./tax";
import { matchProperty, normalizeExtraction } from "./extract";

describe("annualDepreciation (27.5-yr residential, mid-month)", () => {
  // $275,000 purchase, 20% land → $220,000 basis → $8,000/yr full year.
  const p = { purchasePrice: 27_500_000, landPct: 20, placedInService: "2024-06-15" };
  test("first year uses mid-month convention (June → 6.5/12)", () => {
    expect(annualDepreciation(p, 2024)).toBe(Math.round((22_000_000 / 27.5) * (6.5 / 12)));
  });
  test("full years are basis / 27.5", () => {
    expect(annualDepreciation(p, 2025)).toBe(800_000);
  });
  test("nothing before the in-service year", () => {
    expect(annualDepreciation(p, 2023)).toBe(0);
  });
  test("missing inputs yield 0", () => {
    expect(annualDepreciation({ ...p, placedInService: "" }, 2025)).toBe(0);
    expect(annualDepreciation({ ...p, purchasePrice: 0 }, 2025)).toBe(0);
  });
  test("stops once fully recovered", () => {
    const total = Array.from({ length: 40 }, (_, i) => annualDepreciation(p, 2024 + i)).reduce((a, b) => a + b, 0);
    expect(Math.abs(total - 22_000_000)).toBeLessThan(40); // rounding only
  });
});

const base = {
  year: 2025,
  props: [
    { id: 1, name: "Maple", address: "12 Maple St", purchasePrice: 27_500_000, landPct: 20, placedInService: "2024-06-15" },
    { id: 2, name: "Oak", address: "9 Oak Ave", purchasePrice: 0, landPct: 20, placedInService: "" },
  ],
  docs: [] as any[],
  vendors: [] as any[],
  paidInvoices: [] as any[],
  profile: null,
  pendingReview: 0,
};
const tx = (o: Partial<{ id: number; propertyId: number | null; date: string; amount: number; type: string; category: string }>) => ({ id: 1, propertyId: 1, date: "2025-03-01", amount: 100_00, type: "expense", category: "repairs", payee: "", description: "", source: "manual", ...o });

describe("buildTaxSummary", () => {
  test("income excludes security deposits; other-year rows are ignored", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ type: "income", category: "rents", amount: 1_000_00 }), tx({ id: 2, type: "income", category: "deposits", amount: 1_500_00 }), tx({ id: 3, type: "income", category: "rents", amount: 999_00, date: "2024-12-31" })] });
    expect(s.properties[0].income).toBe(1_000_00);
    expect(s.warnings.join(" ")).toContain("security deposits");
  });

  test("computed depreciation is added when no depreciation entry exists, and is flagged as an estimate", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ type: "income", category: "rents", amount: 12_000_00 })] });
    expect(s.properties[0].depreciation).toBe(800_000);
    expect(s.properties[0].depreciationComputed).toBe(true);
    expect(s.properties[0].net).toBe(12_000_00 - 800_000);
    expect(s.warnings.join(" ")).toContain("estimate");
  });

  test("a depreciation entry already in the books wins over the estimate (no double count)", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ category: "depreciation", amount: 500_000 })] });
    expect(s.properties[0].depreciation).toBe(500_000);
    expect(s.properties[0].depreciationComputed).toBe(false);
  });

  test("transactions with no property land in an Unassigned bucket and raise a warning", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ propertyId: null, amount: 50_00 }), tx({ id: 2, propertyId: 999, amount: 25_00 })] });
    const u = s.properties.find((p) => p.propertyId === null)!;
    expect(u.totalExpenses).toBe(75_00);
    expect(s.warnings.join(" ")).toContain("assigned to a property");
  });

  test("totals add every property", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ type: "income", category: "rents", amount: 10_000_00 }), tx({ id: 2, propertyId: 2, type: "income", category: "rents", amount: 5_000_00 }), tx({ id: 3, propertyId: 2, amount: 1_000_00 })] });
    expect(s.totals.income).toBe(15_000_00);
    expect(s.totals.net).toBe(15_000_00 - 1_000_00 - 800_000);
  });

  test("net loss warns about passive-loss limits", () => {
    const s = buildTaxSummary({ ...base, txs: [tx({ amount: 9_000_00 })] });
    expect(s.totals.net).toBeLessThan(0);
    expect(s.warnings.join(" ")).toContain("8582");
  });

  test("checklist: documents or matching transactions satisfy items; N/A marks are honored; readiness excludes N/A", () => {
    const s = buildTaxSummary({
      ...base,
      txs: [tx({ category: "mortgage_interest" })],
      docs: [{ id: 1, propertyId: 1, category: "property_tax", taxYear: 2025, createdAt: new Date() }],
      profile: { filingStatus: "mfj", w2: [], na: ["1:insurance", "profile:w2", "2:mortgage"] },
    });
    const st = (k: string) => s.checklist.find((c) => c.key === k)!.status;
    expect(st("1:mortgage")).toBe("done");
    expect(st("1:proptax")).toBe("done");
    expect(st("1:insurance")).toBe("na");
    expect(st("2:mortgage")).toBe("na");
    expect(st("1:depreciation")).toBe("done");
    expect(st("2:depreciation")).toBe("missing");
    expect(st("profile:filing")).toBe("done");
    expect(s.readiness.total).toBe(s.checklist.filter((c) => c.status !== "na").length);
  });

  test("documents from other tax years don't satisfy the checklist", () => {
    const s = buildTaxSummary({ ...base, txs: [], docs: [{ id: 1, propertyId: 1, category: "tax_1098", taxYear: 2023, createdAt: new Date() }] });
    expect(s.checklist.find((c) => c.key === "1:mortgage")!.status).toBe("missing");
  });

  test("vendors paid $600+ without a W-9 are flagged", () => {
    const s = buildTaxSummary({ ...base, txs: [], vendors: [{ id: 7, name: "Joe", company: "Joe's Plumbing", w9OnFile: false }], paidInvoices: [{ vendorId: 7, amount: 60_000, paidAt: "2025-04-01" }] });
    expect(s.warnings.join(" ")).toContain("Joe's Plumbing");
  });

  test("W-2 entries are dollars as printed; summary totals come out in cents", () => {
    const w = { employer: "A", wages: 50_000, fedWithheld: 6_000.5, ssWages: 0, ssWithheld: 0, medicareWages: 0, medicareWithheld: 0, stateWithheld: 0 };
    const s = buildTaxSummary({ ...base, txs: [], profile: { filingStatus: "single", w2: [w, { ...w, employer: "B", wages: 10_000, fedWithheld: 1_000 }], na: [] } });
    expect(s.w2.wages).toBe(6_000_000); // $60,000.00
    expect(s.w2.fedWithheld).toBe(700_050); // $7,000.50
    expect(s.w2.entries[0].wages).toBe(50_000);
  });
});

describe("normalizeExtraction (model output is untrusted)", () => {
  test("coerces junk safely", () => {
    const e = normalizeExtraction({ docType: "nonsense", taxYear: "2025", transactions: [{ date: "03/01/2025", amount: "-$1,200.50", type: "expense", category: "made_up", payee: " ACME ", description: 5 }, { amount: 0 }], warnings: ["x", 3] });
    expect(e.docType).toBe("other");
    expect(e.taxYear).toBeNull();
    expect(e.transactions).toHaveLength(1);
    expect(e.transactions[0]).toMatchObject({ amount: 1200.5, category: "other", payee: "ACME", date: "", include: true });
    expect(e.warnings.join(" ")).toContain("no readable date");
  });
  test("income gets income categories; valid data passes through", () => {
    const e = normalizeExtraction({ docType: "pm_statement", taxYear: 2025, propertyHint: "12 Maple", summary: "s", transactions: [{ date: "2025-01-31", amount: 1500, type: "income", category: "rents", payee: "Tenant", description: "Jan" }, { date: "2025-01-31", amount: 120, type: "expense", category: "management_fees", payee: "Linnemann", description: "fee" }], warnings: [] });
    expect(e.transactions.map((t) => t.category)).toEqual(["rents", "management_fees"]);
    expect(e.taxYear).toBe(2025);
  });
  test("an expense category on an income row falls back to other_income", () => {
    const e = normalizeExtraction({ transactions: [{ date: "2025-01-31", amount: 5, type: "income", category: "repairs" }] });
    expect(e.transactions[0].category).toBe("other_income");
  });
  test("garbage input doesn't throw", () => {
    expect(normalizeExtraction(null).docType).toBe("other");
    expect(normalizeExtraction("x").transactions).toEqual([]);
  });
});

describe("matchProperty", () => {
  const props = [{ id: 1, name: "Maple House", address: "12 Maple Street" }, { id: 2, name: "Oak", address: "9 Oak Avenue" }];
  test("matches on printed address", () => {
    expect(matchProperty("12 Maple Street, Leander TX 78641", props)).toBe(1);
    expect(matchProperty("9 OAK AVE", props)).toBe(2);
  });
  test("no match for unknown addresses or empty hint", () => {
    expect(matchProperty("500 Elm Road", props)).toBeNull();
    expect(matchProperty("", props)).toBeNull();
  });
});
