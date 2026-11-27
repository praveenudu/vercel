import { useState } from "react";
import { Link } from "wouter";
import { Calculator, CheckCircle2, Circle, MinusCircle, Upload, AlertTriangle, Printer, Download, Plus, Trash2, FileText, Sparkles, Pencil } from "lucide-react";
import { PageHeader, Card, Button, Loading, Field, Input, Select, Textarea, Modal, ErrorNote, StatBox, Table, Pill } from "../../components/ui/kit";
import { useTaxSummary, useTaxPackage, useSaveTaxProfile, useSetNotApplicable, useSetDepreciation } from "../../queries/tax";
import { useProperties } from "../../queries/properties";
import { W2Fields } from "./import";
import { downloadScheduleECsv, downloadTransactionsCsv } from "../../lib/tax-csv";
import { money, errMsg } from "../../lib/format";
import { cn } from "../../lib/utils";
import { SCHEDULE_E_EXPENSES } from "../../../shared/plans";
import { emptyW2, annualDepreciation, type ExtractedW2 } from "../../../shared/intake";

const YEARS = Array.from({ length: 4 }, (_, i) => new Date().getFullYear() - i);
const FILING: [string, string][] = [["single", "Single"], ["mfj", "Married filing jointly"], ["mfs", "Married filing separately"], ["hoh", "Head of household"]];
const filingLabel = (v: string) => FILING.find((f) => f[0] === v)?.[1] ?? "Not set";
// Tax season runs into spring, so default to last year until mid-year.
const defaultYear = () => (new Date().getMonth() < 8 ? new Date().getFullYear() - 1 : new Date().getFullYear());

export default function TaxPage() {
  const [year, setYear] = useState(defaultYear());
  return (
    <div>
      <PageHeader icon={<Calculator />} title="Tax Prep" subtitle="Upload your paperwork, check what's missing, and hand your CPA a finished Schedule E package.">
        <Select className="h-12 w-44 text-[16px] text-ink" value={year} onChange={(e) => setYear(Number(e.target.value))}>{YEARS.map((y) => <option key={y} value={y}>Tax year {y}</option>)}</Select>
      </PageHeader>
      <TaxView year={year} />
    </div>
  );
}

export function TaxView({ year, readOnly }: { year: number; readOnly?: boolean }) {
  const q = useTaxSummary(year);
  const pkg = useTaxPackage(year);
  const props = useProperties(null);
  const setNa = useSetNotApplicable();
  const [depFor, setDepFor] = useState<number | null>(null);
  const [w2Open, setW2Open] = useState<{ index: number | null } | null>(null);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const t = q.data;
  const pct = t.readiness.total ? Math.round((t.readiness.done / t.readiness.total) * 100) : 0;
  const missing = t.checklist.filter((c) => c.status === "missing");
  const printHref = `/tax/${year}/print`;

  return (
    <div className="space-y-5">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 stagger">
        <StatBox label="Rental income" value={money(t.totals.income, { cents: false })} tone="ok" sub="Schedule E line 3" />
        <StatBox label="Expenses + depreciation" value={money(t.totals.expenses, { cents: false })} sub={t.totals.depreciation ? `incl. ${money(t.totals.depreciation, { cents: false })} depreciation` : "Schedule E line 20"} />
        <StatBox label="Net rental income" value={money(t.totals.net, { cents: false })} tone={t.totals.net >= 0 ? "ok" : "bad"} sub="Schedule E line 26" />
        <StatBox label="W-2 wages" value={money(t.w2.wages, { cents: false })} sub={t.w2.entries.length ? `${t.w2.entries.length} W-2${t.w2.entries.length > 1 ? "s" : ""} · ${money(t.w2.fedWithheld, { cents: false })} withheld` : "None entered"} />
      </div>

      <Card title="Is your tax package ready?" action={<span className="text-sm font-semibold text-muted">{t.readiness.done} of {t.readiness.total} items</span>}>
        <div className="h-2.5 rounded-full bg-app overflow-hidden mb-3"><div className={cn("h-full rounded-full transition-all", pct === 100 ? "bg-ok" : "bg-brand")} style={{ width: `${pct}%` }} /></div>
        <p className="text-sm text-body mb-4">{missing.length === 0 ? "Everything on the checklist is in. Review the numbers below, then generate your package." : `${missing.length} thing${missing.length > 1 ? "s" : ""} still missing. Upload documents in Smart Import and they'll check themselves off — or mark an item N/A if it doesn't apply.`}</p>
        <ul className="divide-y divide-line border border-line rounded-md">
          {t.checklist.map((c) => (
            <li key={c.key} className="flex flex-wrap items-center gap-3 px-4 py-3">
              {c.status === "done" ? <CheckCircle2 className="size-5 text-ok shrink-0" /> : c.status === "na" ? <MinusCircle className="size-5 text-muted shrink-0" /> : <Circle className="size-5 text-warn shrink-0" />}
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-semibold", c.status === "done" ? "text-ink" : c.status === "na" ? "text-muted line-through" : "text-ink")}>{c.label}</p>
                {c.status === "missing" && <p className="text-xs text-muted">{c.hint}</p>}
              </div>
              {!readOnly && c.status === "missing" && (
                <div className="flex gap-2">
                  {c.action === "upload" && <Link href="/import" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-brand text-white text-[13px] font-semibold hover:bg-brand-dark"><Upload className="size-3.5" />Upload</Link>}
                  {c.action === "review" && <Link href="/import" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-brand text-white text-[13px] font-semibold hover:bg-brand-dark"><Sparkles className="size-3.5" />Review</Link>}
                  {c.action === "depreciation" && c.propertyId && <Button size="sm" onClick={() => setDepFor(c.propertyId)}>Set up</Button>}
                  {c.action === "w2" && <><Link href="/import" className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-brand text-white text-[13px] font-semibold hover:bg-brand-dark"><Upload className="size-3.5" />Upload W-2</Link><Button size="sm" variant="outline" onClick={() => setW2Open({ index: null })}>Type it in</Button></>}
                  {!["review", "depreciation"].includes(c.action ?? "") && c.key !== "profile:filing" && <Button size="sm" variant="ghost" onClick={() => setNa.mutate({ year, key: c.key, na: true })}>N/A</Button>}
                </div>
              )}
              {!readOnly && c.status === "na" && <Button size="sm" variant="ghost" onClick={() => setNa.mutate({ year, key: c.key, na: false })}>Undo</Button>}
            </li>
          ))}
        </ul>
      </Card>

      {t.warnings.length > 0 && (
        <Card title="Worth a look before you file">
          <ul className="space-y-2 text-sm text-body">{t.warnings.map((w, i) => <li key={i} className="flex gap-2"><AlertTriangle className="size-4 text-warn shrink-0 mt-0.5" />{w}</li>)}</ul>
        </Card>
      )}

      <TaxpayerCard year={year} readOnly={readOnly} filingStatus={t.filingStatus} w2={t.w2.entries} notes={t.notes} onEditW2={(i) => setW2Open({ index: i })} onAddW2={() => setW2Open({ index: null })} />

      <Card title="Schedule E by property" info="IRS Form 1040 Schedule E, Part I. Security deposits are excluded from income." bodyClass="p-0">
        <Table>
          <thead>
            <tr><th>Line</th><th>Item</th>{t.properties.map((p) => <th key={String(p.propertyId)} className="!text-right">{p.name}</th>)}<th className="!text-right">Total</th></tr>
          </thead>
          <tbody>
            <Row line="3" label="Rents received" vals={t.properties.map((p) => p.income)} />
            {SCHEDULE_E_EXPENSES.filter((c) => t.properties.some((p) => p.expenses[c.id])).map((c) => (
              <Row key={c.id} line={String(c.line)} label={c.label} vals={t.properties.map((p) => p.expenses[c.id] ?? 0)} est={c.id === "depreciation" && t.properties.some((p) => p.depreciationComputed)} />
            ))}
            <Row line="20" label="Total expenses" vals={t.properties.map((p) => p.totalExpenses)} bold />
            <Row line="21" label="Income or (loss)" vals={t.properties.map((p) => p.net)} bold />
          </tbody>
        </Table>
      </Card>

      <Card title="Your tax package">
        <p className="text-sm text-body mb-4">A single document for your CPA: 1040 summary, Schedule E for every property, depreciation schedule, the income and expense detail behind each number, a document index, and anything still open. Use <b>Print → Save as PDF</b> in your browser.</p>
        <div className="flex flex-wrap gap-2">
          <a href={printHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 h-10 px-4 rounded-md bg-brand text-white text-sm font-semibold hover:bg-brand-dark"><Printer className="size-4" />Open tax package (PDF)</a>
          <Button variant="outline" icon={<Download className="size-4" />} disabled={!pkg.data} onClick={() => pkg.data && downloadScheduleECsv(pkg.data)}>Schedule E (CSV)</Button>
          <Button variant="outline" icon={<Download className="size-4" />} disabled={!pkg.data} onClick={() => pkg.data && downloadTransactionsCsv(pkg.data)}>All transactions (CSV)</Button>
          {!readOnly && <Link href="/documents" className="inline-flex items-center gap-2 h-10 px-4 rounded-md text-sm font-semibold text-body hover:bg-app"><FileText className="size-4" />Manage what your CPA can see</Link>}
        </div>
        <p className="text-xs text-muted mt-4">This is a preparation worksheet, not a filed return. Your CPA reviews it, applies passive-loss and depreciation rules, and files.</p>
      </Card>

      {depFor != null && <DepreciationModal property={(props.data ?? []).find((p) => p.id === depFor)} year={year} onClose={() => setDepFor(null)} />}
      {w2Open && <W2Modal year={year} entries={t.w2.entries} index={w2Open.index} onClose={() => setW2Open(null)} />}
    </div>
  );
}

function Row({ line, label, vals, bold, est }: { line: string; label: string; vals: number[]; bold?: boolean; est?: boolean }) {
  const total = vals.reduce((a, b) => a + b, 0);
  return (
    <tr className={cn(bold && "bg-app/50 font-bold")}>
      <td className="text-muted">{line}</td>
      <td className={cn(bold ? "text-ink" : "text-body")}>{label}{est && <Pill tone="amber" className="ml-2">estimate</Pill>}</td>
      {vals.map((v, i) => <td key={i} className={cn("text-right whitespace-nowrap", v < 0 && "text-bad")}>{money(v)}</td>)}
      <td className={cn("text-right whitespace-nowrap font-semibold", total < 0 && "text-bad")}>{money(total)}</td>
    </tr>
  );
}

function TaxpayerCard({ year, readOnly, filingStatus, w2, notes, onEditW2, onAddW2 }: { year: number; readOnly?: boolean; filingStatus: string; w2: ExtractedW2[]; notes: string; onEditW2: (i: number) => void; onAddW2: () => void }) {
  const save = useSaveTaxProfile();
  const [note, setNote] = useState(notes);
  return (
    <Card title="Taxpayer info" action={!readOnly && <Button size="sm" variant="outline" icon={<Plus className="size-4" />} onClick={onAddW2}>Add W-2</Button>}>
      <div className="grid md:grid-cols-2 gap-5">
        <div>
          <Field label="Filing status">
            {readOnly ? <p className="text-sm text-ink">{filingLabel(filingStatus)}</p> : <Select value={filingStatus} onChange={(e) => save.mutate({ year, filingStatus: e.target.value })}><option value="">Choose…</option>{FILING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}
          </Field>
          <Field label="Notes for your CPA" className="mt-4">
            <Textarea value={note} readOnly={readOnly} onChange={(e) => setNote(e.target.value)} onBlur={() => !readOnly && note !== notes && save.mutate({ year, notes: note })} placeholder="Sold a property? Refinanced? Anything unusual this year." />
          </Field>
        </div>
        <div>
          <p className="text-[13px] font-semibold text-ink mb-1.5">W-2s</p>
          {!w2.length ? <p className="text-sm text-muted rounded-md bg-app px-4 py-3">No W-2 entered for {year}.</p> : (
            <ul className="divide-y divide-line border border-line rounded-md">
              {w2.map((w, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink">{w.employer || "Employer"}</span>
                  <span className="text-body">{money(Math.round(w.wages * 100), { cents: false })}</span>
                  {!readOnly && <button aria-label="Edit W-2" className="text-muted hover:text-brand cursor-pointer" onClick={() => onEditW2(i)}><Pencil className="size-4" /></button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Card>
  );
}

function W2Modal({ year, entries, index, onClose }: { year: number; entries: ExtractedW2[]; index: number | null; onClose: () => void }) {
  const save = useSaveTaxProfile();
  const [w, setW] = useState<ExtractedW2>(index != null ? entries[index] : emptyW2());
  const [err, setErr] = useState<string | null>(null);
  const commit = async (list: ExtractedW2[]) => {
    try { await save.mutateAsync({ year, w2: list }); onClose(); } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <Modal open wide onClose={onClose} title={index != null ? "Edit W-2" : "Add W-2"} footer={<>
      {index != null && <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => commit(entries.filter((_, i) => i !== index))}>Remove</Button>}
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button loading={save.isPending} onClick={() => commit(index != null ? entries.map((e, i) => (i === index ? w : e)) : [...entries, w])}>Save</Button>
    </>}>
      <p className="text-sm text-muted mb-1">Amounts as printed on the W-2, in dollars.</p>
      <W2Fields w2={w} onChange={setW} />
      <div className="mt-3"><ErrorNote error={err} /></div>
    </Modal>
  );
}

type Prop = NonNullable<ReturnType<typeof useProperties>["data"]>[number];
function DepreciationModal({ property, year, onClose }: { property?: Prop; year: number; onClose: () => void }) {
  const set = useSetDepreciation();
  const [f, setF] = useState({ price: property?.purchasePrice ? String(property.purchasePrice / 100) : "", land: String(property?.landPct ?? 20), date: property?.placedInService ?? "" });
  const [err, setErr] = useState<string | null>(null);
  if (!property) return null;
  const cents = Math.round(Number(f.price || 0) * 100);
  const est = annualDepreciation({ purchasePrice: cents, landPct: Number(f.land), placedInService: f.date }, year);
  return (
    <Modal open onClose={onClose} title={`Depreciation · ${property.name}`} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={set.isPending} onClick={async () => { try { await set.mutateAsync({ propertyId: property.id, purchasePrice: cents, landPct: Number(f.land), placedInService: f.date }); onClose(); } catch (e) { setErr(errMsg(e)); } }}>Save</Button></>}>
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Purchase price ($)" hint="From your closing statement."><Input type="number" min="0" value={f.price} onChange={(e) => setF((x) => ({ ...x, price: e.target.value }))} /></Field>
        <Field label="Land value (%)" hint="Land isn't depreciable. Use your county appraisal split."><Input type="number" min="0" max="95" value={f.land} onChange={(e) => setF((x) => ({ ...x, land: e.target.value }))} /></Field>
        <Field label="Placed in service" hint="When it was first ready to rent." className="sm:col-span-2"><Input type="date" value={f.date} onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))} /></Field>
      </div>
      <p className="mt-4 rounded-md bg-tint px-4 py-3 text-sm text-ink">Estimated {year} depreciation: <b>{money(est)}</b> <span className="text-muted">(27.5-year straight-line, mid-month)</span></p>
      <div className="mt-3"><ErrorNote error={err} /></div>
    </Modal>
  );
}
