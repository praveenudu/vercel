import { describe, expect, test } from "bun:test";
import { buildPnl, parseScope } from "./pnl";
import { splitDuplicates } from "../../shared/intake";
import { normalizeExtraction } from "./extract";

const tx = (o: Partial<{ propertyId: number | null; date: string; amount: number; type: string; category: string }>) => ({ propertyId: 1, date: "2025-03-10", amount: 100_00, type: "expense", category: "repairs", ...o });
const data = [
  tx({ type: "income", category: "rents", amount: 2_000_00 }),
  tx({ propertyId: 2, type: "income", category: "rents", amount: 1_500_00, date: "2025-04-01" }),
  tx({ amount: 300_00 }),
  tx({ propertyId: 2, amount: 50_00, category: "utilities", date: "2025-04-05" }),
  tx({ propertyId: null, amount: 40_00, category: "legal_professional", date: "2025-01-15" }),
  tx({ propertyId: 999, amount: 10_00, category: "supplies" }), // deleted property → overhead
  tx({ type: "income", category: "deposits", amount: 900_00 }),
  tx({ date: "2024-12-31", type: "income", category: "rents", amount: 9_999_00 }), // other year
];

describe("buildPnl", () => {
  test("whole LLC sums every property and overhead; deposits and other years excluded", () => {
    const p = buildPnl(data, 2025, { kind: "llc" }, [1, 2]);
    expect(p.totals.income).toBe(3_500_00);
    expect(p.totals.expenses).toBe(400_00);
    expect(p.totals.net).toBe(3_100_00);
    expect(p.depositsExcluded).toBe(900_00);
  });
  test("one property only", () => {
    const p = buildPnl(data, 2025, { kind: "property", id: 1 }, [1, 2]);
    expect(p.totals.income).toBe(2_000_00);
    expect(p.totals.expenses).toBe(300_00);
  });
  test("overhead = no property or a property that no longer exists", () => {
    const p = buildPnl(data, 2025, { kind: "overhead" }, [1, 2]);
    expect(p.totals.expenses).toBe(50_00);
    expect(p.totals.income).toBe(0);
  });
  test("property + overhead scopes add up to the LLC (nothing lost or double counted)", () => {
    const sum = [buildPnl(data, 2025, { kind: "property", id: 1 }, [1, 2]), buildPnl(data, 2025, { kind: "property", id: 2 }, [1, 2]), buildPnl(data, 2025, { kind: "overhead" }, [1, 2])];
    const llc = buildPnl(data, 2025, { kind: "llc" }, [1, 2]);
    expect(sum.reduce((a, p) => a + p.totals.net, 0)).toBe(llc.totals.net);
  });
  test("monthly columns land in the right month", () => {
    const p = buildPnl(data, 2025, { kind: "property", id: 2 }, [1, 2]);
    expect(p.incomeByMonth[3]).toBe(1_500_00); // April
    expect(p.netByMonth[3]).toBe(1_450_00);
    expect(p.netByMonth[2]).toBe(0);
  });
  test("lines follow Schedule E order, income first rents", () => {
    const p = buildPnl(data, 2025, { kind: "llc" }, [1, 2]);
    expect(p.income[0].category).toBe("rents");
    expect(p.expenses.map((l) => l.category)).toEqual(["legal_professional", "repairs", "supplies", "utilities"].sort((a, b) => p.expenses.findIndex((l) => l.category === a) - p.expenses.findIndex((l) => l.category === b)));
  });
  test("parseScope", () => {
    expect(parseScope("llc")).toEqual({ kind: "llc" });
    expect(parseScope("property:12")).toEqual({ kind: "property", id: 12 });
    expect(parseScope("property:x")).toBeNull();
  });
});

describe("splitDuplicates (multiset)", () => {
  const sig = (s: string) => s;
  test("two identical legit charges in one import are both kept", () => {
    expect(splitDuplicates([], ["a", "a"], sig).fresh).toHaveLength(2);
  });
  test("re-importing the same statement skips exactly what is already there", () => {
    const r = splitDuplicates(["a", "a", "b"], ["a", "a", "b"], sig);
    expect(r.fresh).toHaveLength(0);
    expect(r.skipped).toBe(3);
  });
  test("a third identical row beyond what exists is new", () => {
    const r = splitDuplicates(["a", "a"], ["a", "a", "a"], sig);
    expect(r.fresh).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });
});

describe("normalizeExtraction propertyId", () => {
  test("keeps only ids the landlord actually owns", () => {
    const e = normalizeExtraction({ docType: "bank_statement", accountLabel: " Chase ****1234 ", transactions: [{ date: "2025-01-02", amount: 5, type: "expense", category: "repairs", propertyId: 2 }, { date: "2025-01-02", amount: 6, type: "expense", category: "repairs", propertyId: 777 }, { date: "2025-01-02", amount: 7, type: "expense", category: "repairs", propertyId: null }] }, [1, 2]);
    expect(e.accountLabel).toBe("Chase ****1234");
    expect(e.transactions.map((t) => t.propertyId)).toEqual([2, undefined, undefined]);
  });
});
