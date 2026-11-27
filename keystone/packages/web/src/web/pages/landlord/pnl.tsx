import { useState } from "react";
import { Link } from "wouter";
import { TrendingUp, Download, Printer } from "lucide-react";
import { PageHeader, Card, Button, Loading, Select, StatBox, ErrorNote, Empty } from "../../components/ui/kit";
import { usePnl } from "../../queries/pnl";
import { money } from "../../lib/format";
import { cn } from "../../lib/utils";

const YEARS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function PnlPage() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [scope, setScope] = useState("llc");
  return (
    <div>
      <PageHeader icon={<TrendingUp />} title="Profit & Loss" subtitle="Income and expenses from your books, including everything imported from bank statements — by property or for the whole LLC." />
      <PnlBody year={year} scope={scope} setYear={setYear} setScope={setScope} />
    </div>
  );
}

export function PnlBody({ year, scope, setYear, setScope, readOnly }: { year: number; scope: string; setYear: (y: number) => void; setScope: (s: string) => void; readOnly?: boolean }) {
  const q = usePnl(year, scope);
  const d = q.data;
  const p = d?.statement;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3">
        <Select aria-label="Report scope" className="h-10 w-80" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="llc">Whole LLC — all properties + overhead</option>
          {(d?.properties ?? []).map((x) => <option key={x.id} value={`property:${x.id}`}>{x.name}</option>)}
          <option value="overhead">LLC overhead (not tied to a property)</option>
        </Select>
        <Select aria-label="Year" className="h-10 w-36" value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y} value={y}>{y}</option>)}</Select>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" icon={<Download className="size-4" />} disabled={!p} onClick={() => p && exportCsv(d!.name, p)}>CSV</Button>
          <Button variant="outline" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      {q.isLoading ? <Loading /> : !p ? <ErrorNote error={q.error} /> : (
        <>
          <div className="grid sm:grid-cols-3 gap-4">
            <StatBox label="Income" value={money(p.totals.income, { cents: false })} tone="ok" sub={`${year} · ${d!.name}`} />
            <StatBox label="Expenses" value={money(p.totals.expenses, { cents: false })} />
            <StatBox label="Net profit" value={money(p.totals.net, { cents: false })} tone={p.totals.net >= 0 ? "ok" : "bad"} sub={p.totals.income ? `${Math.round((p.totals.net / p.totals.income) * 100)}% margin` : undefined} />
          </div>

          {p.txCount === 0 ? (
            <Card><Empty icon={<TrendingUp />} title={`No transactions for ${year}`}>{readOnly ? "Nothing has been recorded for this period yet." : <>Upload a bank statement in <Link href="/import" className="font-semibold text-brand">Smart Import</Link> and it will fill this in.</>}</Empty></Card>
          ) : (
            <Card title={`${d!.name} · ${year}`} bodyClass="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] tabular-nums">
                  <thead>
                    <tr className="text-xs font-semibold uppercase tracking-wide text-muted bg-app/60">
                      <th className="sticky left-0 bg-app text-left px-4 py-2.5 min-w-52">&nbsp;</th>
                      {MONTHS.map((m) => <th key={m} className="text-right px-3 py-2.5">{m}</th>)}
                      <th className="text-right px-4 py-2.5">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    <Section title="Income" />
                    {p.income.map((l) => <Row key={l.category} label={l.label} vals={l.byMonth} total={l.total} />)}
                    <Row label="Total income" vals={p.incomeByMonth} total={p.totals.income} bold />
                    <Section title="Expenses" />
                    {p.expenses.map((l) => <Row key={l.category} label={l.label} vals={l.byMonth} total={l.total} />)}
                    <Row label="Total expenses" vals={p.expenseByMonth} total={p.totals.expenses} bold />
                    <Row label="Net profit" vals={p.netByMonth} total={p.totals.net} bold strong />
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          <p className="text-xs text-muted">Cash basis, from your ledger{d!.accounts.length ? ` (accounts: ${d!.accounts.join(", ")})` : ""}. Mortgage principal, transfers and owner draws aren't income or expense and aren't included. Refundable security deposits{p.depositsExcluded ? ` (${money(p.depositsExcluded)})` : ""} are left out of income.</p>
        </>
      )}
    </div>
  );
}

function Section({ title }: { title: string }) {
  return <tr><td colSpan={14} className="sticky left-0 px-4 pt-4 pb-1 text-xs font-bold uppercase tracking-wide text-brand">{title}</td></tr>;
}

function Row({ label, vals, total, bold, strong }: { label: string; vals: number[]; total: number; bold?: boolean; strong?: boolean }) {
  const cell = (v: number) => (v ? money(v, { cents: false }) : <span className="text-line">–</span>);
  return (
    <tr className={cn("border-t border-line/60", bold && "bg-app/50 font-bold", strong && "border-t-2 border-ink")}>
      <td className={cn("sticky left-0 px-4 py-2 whitespace-nowrap", bold ? "bg-app text-ink" : "bg-white text-body")}>{label}</td>
      {vals.map((v, i) => <td key={i} className={cn("text-right px-3 py-2 whitespace-nowrap", v < 0 && "text-bad")}>{cell(v)}</td>)}
      <td className={cn("text-right px-4 py-2 whitespace-nowrap font-semibold", total < 0 && "text-bad")}>{money(total, { cents: false })}</td>
    </tr>
  );
}

function exportCsv(name: string, p: NonNullable<ReturnType<typeof usePnl>["data"]>["statement"]) {
  const d = (c: number) => (c / 100).toFixed(2);
  const rows: (string | number)[][] = [["", ...MONTHS, "Total"], ["INCOME"]];
  for (const l of p.income) rows.push([l.label, ...l.byMonth.map(d), d(l.total)]);
  rows.push(["Total income", ...p.incomeByMonth.map(d), d(p.totals.income)], ["EXPENSES"]);
  for (const l of p.expenses) rows.push([l.label, ...l.byMonth.map(d), d(l.total)]);
  rows.push(["Total expenses", ...p.expenseByMonth.map(d), d(p.totals.expenses)], ["Net profit", ...p.netByMonth.map(d), d(p.totals.net)]);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" }));
  a.download = `pnl-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${p.year}.csv`;
  a.click();
}

export function CpaPnl() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [scope, setScope] = useState("llc");
  return (
    <div>
      <PageHeader icon={<TrendingUp />} title="Profit & Loss" subtitle="Cash-basis P&L by property or for the whole LLC." />
      <PnlBody year={year} scope={scope} setYear={setYear} setScope={setScope} readOnly />
    </div>
  );
}
