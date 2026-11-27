import { useCallback, useState } from "react";
import { Link } from "wouter";
import { Sparkles, Upload, Loader2, CheckCircle2, AlertTriangle, Plus, Trash2, RefreshCw, X, FileText, ArrowRight } from "lucide-react";
import { PageHeader, Card, Button, Loading, Empty, Field, Input, Select, ErrorNote, Pill } from "../../components/ui/kit";
import { useIntakeQueue, useIntakeStatus, useAnalyzeDocument, useReanalyzeDocument, useDismissExtraction, useApplyExtraction } from "../../queries/intake";
import { useProperties } from "../../queries/properties";
import { uploadFile } from "../../lib/upload";
import { money, errMsg } from "../../lib/format";
import { cn } from "../../lib/utils";
import { INCOME_CATEGORIES, SCHEDULE_E_EXPENSES } from "../../../shared/plans";
import { DOC_TYPES, emptyW2, type DocTypeId, type Extraction, type ExtractedTx } from "../../../shared/intake";

const YEARS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i);
const blankExtraction = (): Extraction => ({ docType: "invoice", taxYear: new Date().getFullYear() - 1, propertyHint: "", accountLabel: "", summary: "", transactions: [], lease: null, w2: null, property: null, warnings: [] });

type Props = ReturnType<typeof useProperties>["data"];

export default function ImportPage() {
  const status = useIntakeStatus();
  const queue = useIntakeQueue();
  const props = useProperties(null);
  const analyze = useAnalyzeDocument();
  const [busy, setBusy] = useState<{ name: string; state: "uploading" | "reading" | "error"; error?: string }[]>([]);
  const [done, setDone] = useState<string[]>([]);
  const [drag, setDrag] = useState(false);

  const handleFiles = useCallback(
    async (files: File[]) => {
      for (const f of files) {
        setBusy((b) => [...b, { name: f.name, state: "uploading" }]);
        try {
          const up = await uploadFile(f);
          setBusy((b) => b.map((x) => (x.name === f.name ? { ...x, state: "reading" } : x)));
          await analyze.mutateAsync({ fileKey: up.key, name: f.name, contentType: up.contentType || "", size: up.size });
          setBusy((b) => b.filter((x) => x.name !== f.name));
        } catch (e) {
          setBusy((b) => b.map((x) => (x.name === f.name ? { ...x, state: "error", error: errMsg(e) } : x)));
        }
      }
    },
    [analyze],
  );

  const items = queue.data ?? [];
  return (
    <div>
      <PageHeader icon={<Sparkles />} title="Smart Import" subtitle="Drop in bank statements, leases, invoices, property-manager statements, 1098s, closing statements and W-2s. Claude reads them and fills in the details — you review before anything is saved." />

      {status.data && !status.data.aiConfigured && (
        <div className="mb-5 flex gap-3 rounded-lg border border-warn/30 bg-warn-tint p-4 text-sm text-warn">
          <AlertTriangle className="size-5 shrink-0" />
          <p>AI reading isn't turned on for this server yet (<code>ANTHROPIC_API_KEY</code> is missing). You can still upload documents and type the details in yourself.</p>
        </div>
      )}

      <label
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); void handleFiles([...e.dataTransfer.files]); }}
        className={cn("flex flex-col items-center justify-center gap-2 h-40 rounded-lg border-2 border-dashed bg-white cursor-pointer text-sm text-muted transition-colors", drag ? "border-brand bg-tint" : "border-line hover:border-brand")}
      >
        <Upload className="size-7 text-brand" />
        <span className="font-semibold text-ink">Drop files here or click to choose</span>
        <span>PDF, photos (PNG/JPG), CSV — up to 20 MB each. Several at once is fine.</span>
        <input type="file" multiple aria-label="Choose files to import" className="hidden" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,text/csv,text/plain,.csv,.txt,.pdf" onChange={(e) => { const fl = [...(e.target.files ?? [])]; e.target.value = ""; void handleFiles(fl); }} />
      </label>

      {busy.length > 0 && (
        <div className="mt-4 space-y-2">
          {busy.map((b) => (
            <div key={b.name} className="flex items-center gap-3 rounded-lg border border-line bg-white px-4 py-3 text-sm">
              {b.state === "error" ? <AlertTriangle className="size-4 text-bad" /> : <Loader2 className="size-4 animate-spin text-brand" />}
              <span className="font-semibold text-ink truncate">{b.name}</span>
              <span className={cn("text-muted", b.state === "error" && "text-bad")}>{b.state === "uploading" ? "Uploading…" : b.state === "reading" ? "Claude is reading it…" : b.error}</span>
              {b.state === "error" && <button className="ml-auto text-muted hover:text-ink cursor-pointer" aria-label="Dismiss" onClick={() => setBusy((x) => x.filter((y) => y.name !== b.name))}><X className="size-4" /></button>}
            </div>
          ))}
        </div>
      )}

      {done.length > 0 && (
        <div className="mt-4 space-y-2">
          {done.map((m, i) => (
            <div key={i} className="flex items-center gap-3 rounded-lg border border-ok/30 bg-ok-tint px-4 py-3 text-sm text-ok"><CheckCircle2 className="size-4 shrink-0" />{m}</div>
          ))}
          <Link href="/tax" className="inline-flex items-center gap-1 text-sm font-semibold text-brand">See your tax readiness <ArrowRight className="size-4" /></Link>
        </div>
      )}

      <h2 className="text-lg font-bold text-ink mt-8 mb-3">Needs your review{items.length ? ` (${items.length})` : ""}</h2>
      {queue.isLoading ? (
        <Loading />
      ) : !items.length ? (
        <Card><Empty icon={<FileText />} title="Nothing waiting">Upload a document above and it will show up here for a quick check before it goes into your books.</Empty></Card>
      ) : (
        <div className="space-y-4">
          {items.map((it) => (
            <ReviewCard key={it.extractionId} item={it} properties={props.data} onDone={(m) => setDone((d) => [m, ...d])} />
          ))}
        </div>
      )}
    </div>
  );
}

type Item = { extractionId: number; documentId: number; name: string; data: Extraction | null; propertyId: number | null; error: string | null };

function ReviewCard({ item, properties, onDone }: { item: Item; properties: Props; onDone: (msg: string) => void }) {
  const apply = useApplyExtraction();
  const dismiss = useDismissExtraction();
  const reanalyze = useReanalyzeDocument();
  const [manual, setManual] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const start = item.data ?? (manual ? blankExtraction() : null);
  const [ex, setEx] = useState<Extraction | null>(start);
  const [name, setName] = useState(item.name);
  const [propertyId, setPropertyId] = useState<string>(item.propertyId ? String(item.propertyId) : "");
  const [shared, setShared] = useState(true);
  const [lease, setLease] = useState({ create: false, unitId: "", trackFromThisMonth: true });
  const [applyProp, setApplyProp] = useState(true);
  const [account, setAccount] = useState(item.data?.accountLabel ?? "");

  if (!ex) {
    return (
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <AlertTriangle className="size-5 text-warn" />
          <div className="min-w-0"><p className="font-semibold text-ink truncate">{item.name}</p><p className="text-sm text-bad">{item.error ?? "Couldn't read this document."}</p></div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" icon={<RefreshCw className="size-4" />} loading={reanalyze.isPending} onClick={async () => { try { await reanalyze.mutateAsync({ documentId: item.documentId }); } catch (e) { setErr(errMsg(e)); } }}>Try again</Button>
            <Button size="sm" onClick={() => { setManual(true); setEx(blankExtraction()); }}>Enter manually</Button>
            <Button variant="ghost" size="sm" onClick={() => dismiss.mutate({ extractionId: item.extractionId })}>Dismiss</Button>
          </div>
        </div>
        <div className="mt-2"><ErrorNote error={err} /></div>
      </Card>
    );
  }

  const prop = (properties ?? []).find((p) => String(p.id) === propertyId);
  const set = (patch: Partial<Extraction>) => setEx((x) => (x ? { ...x, ...patch } : x));
  const setTx = (i: number, patch: Partial<ExtractedTx>) => set({ transactions: ex.transactions.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const isBank = ex.docType === "bank_statement";
  const chosen = ex.transactions.filter((t) => t.include);
  const unassigned = isBank ? chosen.filter((t) => t.propertyId == null).length : 0;
  const inc = chosen.filter((t) => t.type === "income").reduce((a, t) => a + t.amount, 0);
  const exp = chosen.filter((t) => t.type === "expense").reduce((a, t) => a + t.amount, 0);

  const save = async () => {
    setErr(null);
    if (chosen.length && !propertyId && !isBank) return setErr("Pick the property these transactions belong to — Schedule E is filed per property.");
    if (chosen.some((t) => !/^\d{4}-\d{2}-\d{2}$/.test(t.date))) return setErr("Every transaction you're adding needs a date.");
    if (lease.create && ex.lease && !propertyId) return setErr("Pick a property to create the lease under.");
    try {
      const res = await apply.mutateAsync({
        extractionId: item.extractionId,
        docType: ex.docType,
        name: name.trim() || item.name,
        accountLabel: account,
        taxYear: ex.taxYear,
        propertyId: isBank ? null : propertyId ? Number(propertyId) : null,
        sharedWithCpa: shared,
        transactions: ex.transactions.map((t) => (isBank ? { ...t, propertyId: t.propertyId ?? null } : { ...t })),
        w2: ex.w2 ?? null,
        property: applyProp && ex.property && propertyId ? { purchasePrice: ex.property.purchasePrice, closingDate: ex.property.closingDate, landValue: ex.property.landValue } : null,
        lease: lease.create && ex.lease && propertyId ? { unitId: lease.unitId ? Number(lease.unitId) : null, tenantName: ex.lease.tenantName || "Tenant", tenantEmail: ex.lease.tenantEmail, startDate: ex.lease.startDate, endDate: ex.lease.endDate, rent: ex.lease.rent, deposit: ex.lease.deposit, trackFromThisMonth: lease.trackFromThisMonth } : null,
      });
      const bits = [`${res.transactionsAdded} transaction${res.transactionsAdded === 1 ? "" : "s"} added`];
      if (res.duplicatesSkipped) bits.push(`${res.duplicatesSkipped} duplicate${res.duplicatesSkipped === 1 ? "" : "s"} skipped`);
      if (res.w2Saved) bits.push("W-2 saved");
      if (res.propertyUpdated) bits.push("property purchase details updated");
      if (res.leaseCreated) bits.push("lease created");
      onDone(`${name}: ${bits.join(", ")}.`);
    } catch (e) {
      setErr(errMsg(e));
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start gap-3 mb-4">
        <span className="size-10 rounded-md bg-tint text-brand grid place-items-center shrink-0"><Sparkles className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink truncate">{item.name}</p>
          {ex.summary && <p className="text-sm text-body mt-0.5">{ex.summary}</p>}
        </div>
        <Pill tone="amber">Review</Pill>
      </div>

      {ex.warnings.length > 0 && (
        <ul className="mb-4 space-y-1 rounded-md bg-warn-tint px-4 py-3 text-sm text-warn">
          {ex.warnings.map((w, i) => <li key={i} className="flex gap-2"><AlertTriangle className="size-4 shrink-0 mt-0.5" />{w}</li>)}
        </ul>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Field label="Document type"><Select value={ex.docType} onChange={(e) => set({ docType: e.target.value as DocTypeId })}>{DOC_TYPES.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</Select></Field>
        {isBank ? (
          <Field label="Account" hint="Bank + last 4 digits, so statements stay separate."><Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="Chase Business ****1234" /></Field>
        ) : (
          <Field label="Property" hint={ex.propertyHint ? `On document: ${ex.propertyHint}` : undefined}>
            <Select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}><option value="">{ex.docType === "w2" ? "Not property-specific" : "Choose property…"}</option>{(properties ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          </Field>
        )}
        <Field label="Tax year"><Select value={ex.taxYear ?? ""} onChange={(e) => set({ taxYear: e.target.value ? Number(e.target.value) : null })}><option value="">None</option>{YEARS.map((y) => <option key={y}>{y}</option>)}</Select></Field>
        <Field label="Filed as"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </div>

      {(ex.docType !== "w2" && ex.docType !== "lease") && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-sm font-bold text-ink">Transactions to add</h4>
            <div className="flex items-center gap-2">
              {isBank && ex.transactions.length > 0 && (
                <Select aria-label="Assign every line to" className="h-8 w-52 text-[13px]" value="" onChange={(e) => { const v = e.target.value; if (v) set({ transactions: ex.transactions.map((t) => ({ ...t, propertyId: v === "llc" ? null : Number(v) })) }); }}>
                  <option value="">Assign all lines to…</option><option value="llc">LLC-level (no property)</option>{(properties ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              )}
              <Button variant="subtle" size="sm" icon={<Plus className="size-4" />} onClick={() => set({ transactions: [...ex.transactions, { date: "", amount: 0, type: "expense", category: "repairs", payee: "", description: "", include: true }] })}>Add line</Button>
            </div>
          </div>
          {!ex.transactions.length ? (
            <p className="text-sm text-muted rounded-md bg-app px-4 py-3">Nothing to book from this document. It will just be filed with your {ex.taxYear ?? ""} tax documents.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-line">
              <table className="w-full text-sm">
                <thead><tr className="bg-app/60 text-left text-xs font-semibold uppercase tracking-wide text-muted"><th className="px-3 py-2 w-8"><span className="sr-only">Include</span></th><th className="px-3 py-2">Date</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Category</th>{isBank && <th className="px-3 py-2">Property</th>}<th className="px-3 py-2">Payee</th><th className="px-3 py-2">Description</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2 w-8"><span className="sr-only">Remove</span></th></tr></thead>
                <tbody>
                  {ex.transactions.map((t, i) => (
                    <tr key={i} className={cn("border-t border-line", !t.include && "opacity-45")}>
                      <td className="px-3 py-2"><input type="checkbox" aria-label="Include" className="size-4 accent-brand" checked={t.include} onChange={(e) => setTx(i, { include: e.target.checked })} /></td>
                      <td className="px-2 py-1.5"><Input type="date" className={cn("h-9 w-36", !t.date && t.include && "border-bad")} value={t.date} onChange={(e) => setTx(i, { date: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><Select className="h-9 w-32" value={t.type} onChange={(e) => setTx(i, { type: e.target.value as "income" | "expense", category: e.target.value === "income" ? "rents" : "repairs" })}><option value="expense">Expense</option><option value="income">Income</option></Select></td>
                      <td className="px-2 py-1.5"><Select className="h-9 w-52" value={t.category} onChange={(e) => setTx(i, { category: e.target.value })}>{t.type === "income" ? INCOME_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>) : SCHEDULE_E_EXPENSES.map((c) => <option key={c.id} value={c.id}>Line {c.line} · {c.label}</option>)}</Select></td>
                      {isBank && <td className="px-2 py-1.5"><Select aria-label="Property" className="h-9 w-44" value={t.propertyId == null ? "" : String(t.propertyId)} onChange={(e) => setTx(i, { propertyId: e.target.value ? Number(e.target.value) : null })}><option value="">LLC-level</option>{(properties ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></td>}
                      <td className="px-2 py-1.5"><Input className="h-9 w-36" value={t.payee} onChange={(e) => setTx(i, { payee: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><Input className="h-9 min-w-44" value={t.description} onChange={(e) => setTx(i, { description: e.target.value })} /></td>
                      <td className="px-2 py-1.5"><Input type="number" step="0.01" min="0" className="h-9 w-28 text-right" value={t.amount || ""} onChange={(e) => setTx(i, { amount: Number(e.target.value) })} /></td>
                      <td className="px-2 py-1.5"><button aria-label="Remove line" className="text-muted hover:text-bad cursor-pointer" onClick={() => set({ transactions: ex.transactions.filter((_, j) => j !== i) })}><Trash2 className="size-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {chosen.length > 0 && <p className="text-xs text-muted mt-2">Adds {chosen.length} line{chosen.length === 1 ? "" : "s"}: <span className="text-ok font-semibold">{money(Math.round(inc * 100))} income</span> · <span className="font-semibold text-ink">{money(Math.round(exp * 100))} expenses</span>. Lines already in your books are skipped automatically.{isBank && unassigned > 0 && <> {unassigned} line{unassigned === 1 ? " is" : "s are"} LLC-level (no property) — fine for shared costs like registered-agent or software fees; assign the rest to a property so each property's P&L is right.</>}</p>}
        </div>
      )}

      {ex.docType === "w2" && (
        <W2Fields w2={ex.w2 ?? emptyW2()} onChange={(w2) => set({ w2 })} />
      )}

      {(ex.docType === "closing_statement" || ex.property) && (
        <div className="mt-5 rounded-md border border-line p-4">
          <label className="flex items-center gap-2 text-sm font-bold text-ink cursor-pointer"><input type="checkbox" className="size-4 accent-brand" checked={applyProp} onChange={(e) => setApplyProp(e.target.checked)} />Update this property's purchase details (used for depreciation)</label>
          <div className="grid sm:grid-cols-3 gap-4 mt-3">
            <Field label="Purchase price ($)"><Input type="number" min="0" value={ex.property?.purchasePrice || ""} onChange={(e) => set({ property: { address: ex.property?.address ?? "", closingDate: ex.property?.closingDate ?? "", landValue: ex.property?.landValue ?? 0, purchasePrice: Number(e.target.value) } })} /></Field>
            <Field label="Closing / in-service date"><Input type="date" value={ex.property?.closingDate ?? ""} onChange={(e) => set({ property: { address: ex.property?.address ?? "", purchasePrice: ex.property?.purchasePrice ?? 0, landValue: ex.property?.landValue ?? 0, closingDate: e.target.value } })} /></Field>
            <Field label="Land value ($)" hint="Leave 0 to assume 20% — check your county appraisal."><Input type="number" min="0" value={ex.property?.landValue || ""} onChange={(e) => set({ property: { address: ex.property?.address ?? "", purchasePrice: ex.property?.purchasePrice ?? 0, closingDate: ex.property?.closingDate ?? "", landValue: Number(e.target.value) } })} /></Field>
          </div>
          {prop && <p className="text-xs text-muted mt-2">Applies to {prop.name}.</p>}
        </div>
      )}

      {ex.lease && (
        <div className="mt-5 rounded-md border border-line p-4">
          <h4 className="text-sm font-bold text-ink mb-3">Lease terms read from the document</h4>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Tenant"><Input value={ex.lease.tenantName} onChange={(e) => set({ lease: { ...ex.lease!, tenantName: e.target.value } })} /></Field>
            <Field label="Tenant email"><Input value={ex.lease.tenantEmail} onChange={(e) => set({ lease: { ...ex.lease!, tenantEmail: e.target.value } })} /></Field>
            <Field label="Monthly rent ($)"><Input type="number" min="0" value={ex.lease.rent || ""} onChange={(e) => set({ lease: { ...ex.lease!, rent: Number(e.target.value) } })} /></Field>
            <Field label="Start"><Input type="date" value={ex.lease.startDate} onChange={(e) => set({ lease: { ...ex.lease!, startDate: e.target.value } })} /></Field>
            <Field label="End"><Input type="date" value={ex.lease.endDate} onChange={(e) => set({ lease: { ...ex.lease!, endDate: e.target.value } })} /></Field>
            <Field label="Security deposit ($)"><Input type="number" min="0" value={ex.lease.deposit || ""} onChange={(e) => set({ lease: { ...ex.lease!, deposit: Number(e.target.value) } })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer mt-4"><input type="checkbox" className="size-4 accent-brand" checked={lease.create} onChange={(e) => setLease((l) => ({ ...l, create: e.target.checked }))} />Also create this lease in Keystone (rent roll, tenant ledger)</label>
          {lease.create && (
            <div className="mt-3 grid sm:grid-cols-2 gap-4">
              <Field label="Unit"><Select value={lease.unitId} onChange={(e) => setLease((l) => ({ ...l, unitId: e.target.value }))}><option value="">Create a new unit ("Main")</option>{(prop?.units ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
              <label className="flex items-start gap-2 text-sm text-body cursor-pointer mt-6"><input type="checkbox" className="size-4 accent-brand mt-0.5" checked={lease.trackFromThisMonth} onChange={(e) => setLease((l) => ({ ...l, trackFromThisMonth: e.target.checked }))} /><span>Start rent tracking this month. Keystone bills rent from the start date, so an older lease would show months of unpaid rent and late fees. Past income comes in through your property manager's statements.</span></label>
            </div>
          )}
          <p className="text-xs text-muted mt-3">No tenant email is sent when a lease is created this way.</p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <label className="flex items-center gap-2 text-sm font-semibold text-ink cursor-pointer"><input type="checkbox" aria-label="Share with my CPA" className="size-4 accent-brand" checked={shared} onChange={(e) => setShared(e.target.checked)} />Share with my CPA</label>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => dismiss.mutate({ extractionId: item.extractionId })}>Dismiss</Button>
          {item.data && <Button variant="outline" icon={<RefreshCw className="size-4" />} loading={reanalyze.isPending} onClick={() => reanalyze.mutate({ documentId: item.documentId })}>Re-read</Button>}
          <Button loading={apply.isPending} icon={<CheckCircle2 className="size-4" />} onClick={save}>Add to my books</Button>
        </div>
      </div>
      <div className="mt-3"><ErrorNote error={err} /></div>
    </Card>
  );
}

export function W2Fields({ w2, onChange }: { w2: ReturnType<typeof emptyW2>; onChange: (w: ReturnType<typeof emptyW2>) => void }) {
  const n = (k: keyof typeof w2) => (e: { target: { value: string } }) => onChange({ ...w2, [k]: Number(e.target.value) });
  return (
    <div className="mt-5 rounded-md border border-line p-4">
      <h4 className="text-sm font-bold text-ink mb-3">W-2 details</h4>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Field label="Employer" className="lg:col-span-2"><Input value={w2.employer} onChange={(e) => onChange({ ...w2, employer: e.target.value })} /></Field>
        <Field label="Box 1 · Wages ($)"><Input type="number" min="0" value={w2.wages || ""} onChange={n("wages")} /></Field>
        <Field label="Box 2 · Federal tax withheld ($)"><Input type="number" min="0" value={w2.fedWithheld || ""} onChange={n("fedWithheld")} /></Field>
        <Field label="Box 3 · Social security wages ($)"><Input type="number" min="0" value={w2.ssWages || ""} onChange={n("ssWages")} /></Field>
        <Field label="Box 4 · Social security tax ($)"><Input type="number" min="0" value={w2.ssWithheld || ""} onChange={n("ssWithheld")} /></Field>
        <Field label="Box 5 · Medicare wages ($)"><Input type="number" min="0" value={w2.medicareWages || ""} onChange={n("medicareWages")} /></Field>
        <Field label="Box 6 · Medicare tax ($)"><Input type="number" min="0" value={w2.medicareWithheld || ""} onChange={n("medicareWithheld")} /></Field>
        <Field label="Box 17 · State tax withheld ($)"><Input type="number" min="0" value={w2.stateWithheld || ""} onChange={n("stateWithheld")} /></Field>
      </div>
    </div>
  );
}
