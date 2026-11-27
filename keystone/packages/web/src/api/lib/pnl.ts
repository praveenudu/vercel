import { INCOME_CATEGORIES, SCHEDULE_E_EXPENSES, categoryLabel } from "../../shared/plans";

/** Cash-basis profit & loss from the ledger. Pure and cents-only so it can be unit-tested. */

export type PnlScope = { kind: "llc" } | { kind: "property"; id: number } | { kind: "overhead" };
type Tx = { propertyId: number | null; date: string; amount: number; type: string; category: string };
export type PnlLine = { category: string; label: string; byMonth: number[]; total: number };
export type Pnl = {
  year: number;
  months: string[]; // YYYY-MM
  income: PnlLine[];
  expenses: PnlLine[];
  incomeByMonth: number[];
  expenseByMonth: number[];
  netByMonth: number[];
  totals: { income: number; expenses: number; net: number };
  depositsExcluded: number;
  txCount: number;
};

export function parseScope(s: string): PnlScope | null {
  if (s === "llc") return { kind: "llc" };
  if (s === "overhead") return { kind: "overhead" };
  const m = /^property:(\d+)$/.exec(s);
  return m ? { kind: "property", id: Number(m[1]) } : null;
}

export function buildPnl(txs: Tx[], year: number, scope: PnlScope, knownPropertyIds: number[] = []): Pnl {
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const known = new Set(knownPropertyIds);
  // "LLC overhead" = costs/income not tied to any property (also catches rows pointing at a deleted property).
  const inScope = (t: Tx) =>
    t.date.startsWith(String(year)) &&
    (scope.kind === "llc" || (scope.kind === "property" ? t.propertyId === scope.id : t.propertyId == null || !known.has(t.propertyId)));
  const rows = txs.filter(inScope);

  const lines = (type: "income" | "expense", order: string[]) => {
    const map = new Map<string, number[]>();
    for (const t of rows.filter((x) => x.type === type && !(type === "income" && x.category === "deposits"))) {
      const arr = map.get(t.category) ?? Array(12).fill(0);
      arr[Number(t.date.slice(5, 7)) - 1] += t.amount;
      map.set(t.category, arr);
    }
    const idx = (c: string) => (order.includes(c) ? order.indexOf(c) : 999);
    return [...map.entries()].sort((a, b) => idx(a[0]) - idx(b[0]) || a[0].localeCompare(b[0])).map(([category, byMonth]) => ({ category, label: categoryLabel(category), byMonth, total: byMonth.reduce((a, b) => a + b, 0) }));
  };
  const income = lines("income", INCOME_CATEGORIES.map((c) => c.id));
  const expenses = lines("expense", SCHEDULE_E_EXPENSES.map((c) => c.id));
  const sum = (ls: PnlLine[]) => months.map((_, i) => ls.reduce((a, l) => a + l.byMonth[i], 0));
  const incomeByMonth = sum(income);
  const expenseByMonth = sum(expenses);
  const totalIncome = incomeByMonth.reduce((a, b) => a + b, 0);
  const totalExpenses = expenseByMonth.reduce((a, b) => a + b, 0);
  return {
    year,
    months,
    income,
    expenses,
    incomeByMonth,
    expenseByMonth,
    netByMonth: incomeByMonth.map((v, i) => v - expenseByMonth[i]),
    totals: { income: totalIncome, expenses: totalExpenses, net: totalIncome - totalExpenses },
    depositsExcluded: rows.filter((t) => t.type === "income" && t.category === "deposits").reduce((a, t) => a + t.amount, 0),
    txCount: rows.length,
  };
}
