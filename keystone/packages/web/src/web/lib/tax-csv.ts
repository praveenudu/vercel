import { SCHEDULE_E_EXPENSES, categoryLabel } from "../../shared/plans";

const cell = (c: unknown) => `"${String(c ?? "").replace(/"/g, '""')}"`;
const download = (name: string, rows: unknown[][]) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(",")).join("\n")], { type: "text/csv" }));
  a.download = name;
  a.click();
};
const d = (cents: number) => (cents / 100).toFixed(2);

type Pkg = {
  summary: { year: number; properties: { propertyId: number | null; name: string; income: number; expenses: Record<string, number>; totalExpenses: number; net: number }[] };
  transactions: { propertyId: number | null; date: string; amount: number; type: string; category: string; payee: string; description: string }[];
  properties: { id: number; name: string }[];
};

export function downloadScheduleECsv(p: Pkg) {
  const props = p.summary.properties;
  const rows: unknown[][] = [["Schedule E line", "Item", ...props.map((x) => x.name), "Total"]];
  const line = (ln: string, label: string, f: (x: (typeof props)[number]) => number) => rows.push([ln, label, ...props.map((x) => d(f(x))), d(props.reduce((a, x) => a + f(x), 0))]);
  line("3", "Rents received", (x) => x.income);
  for (const c of SCHEDULE_E_EXPENSES) if (props.some((x) => x.expenses[c.id])) line(String(c.line), c.label, (x) => x.expenses[c.id] ?? 0);
  line("20", "Total expenses", (x) => x.totalExpenses);
  line("21", "Income or (loss)", (x) => x.net);
  download(`keystone-schedule-e-${p.summary.year}.csv`, rows);
}

export function downloadTransactionsCsv(p: Pkg) {
  const rows: unknown[][] = [["Property", "Date", "Type", "Schedule E category", "Line", "Payee", "Description", "Amount"]];
  for (const t of p.transactions) {
    const line = SCHEDULE_E_EXPENSES.find((c) => c.id === t.category)?.line ?? (t.type === "income" ? 3 : "");
    rows.push([p.properties.find((x) => x.id === t.propertyId)?.name ?? "Unassigned", t.date, t.type, categoryLabel(t.category), line, t.payee, t.description, d(t.type === "expense" ? -t.amount : t.amount)]);
  }
  download(`keystone-transactions-${p.summary.year}.csv`, rows);
}
