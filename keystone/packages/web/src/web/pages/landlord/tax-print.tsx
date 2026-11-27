import { useEffect } from "react";
import { useParams, useSearch } from "wouter";
import { Printer } from "lucide-react";
import { Button, Loading, Empty } from "../../components/ui/kit";
import { LogoMark } from "../../components/logo";
import { useTaxPackage } from "../../queries/tax";
import { money, fmtDate } from "../../lib/format";
import { SCHEDULE_E_EXPENSES, categoryLabel } from "../../../shared/plans";
import { annualDepreciation, docTypeLabel } from "../../../shared/intake";

const FILING: Record<string, string> = { single: "Single", mfj: "Married filing jointly", mfs: "Married filing separately", hoh: "Head of household" };
const catToDoc: Record<string, string> = { lease: "Lease", tax_1098: "Form 1098", property_tax: "Property tax bill", insurance: "Insurance", receipt: "Invoice / receipt", pm_statement: "Property manager statement", closing: "Closing statement", w2: "W-2", w9: "W-9", tax_return: "Tax return / workpaper", other: "Other" };

const th = "text-left text-[11px] font-semibold uppercase tracking-wide text-gray-500 px-2 py-1.5 border-b border-gray-300";
const td = "px-2 py-1.5 border-b border-gray-100 text-[12.5px]";
const num = "text-right whitespace-nowrap tabular-nums";

/** Print-ready tax package at /tax/:year/print (landlord or CPA). Use the browser's Print → Save as PDF. */
export function TaxPackagePrintPage() {
  const { year: y } = useParams<{ year: string }>();
  const year = Number(y);
  const q = useTaxPackage(year);
  const autoPrint = new URLSearchParams(useSearch()).get("print") === "1";
  useEffect(() => {
    if (q.data && autoPrint) setTimeout(() => window.print(), 500);
  }, [q.data, autoPrint]);
  if (q.isLoading) return <Loading />;
  if (!q.data) return <Empty title="Couldn't load the tax package" />;
  const p = q.data;
  const s = p.summary;
  const open = s.checklist.filter((c) => c.status === "missing");
  // Schedule E has three property columns (A, B, C) per page.
  const chunks: (typeof s.properties)[] = [];
  for (let i = 0; i < s.properties.length; i += 3) chunks.push(s.properties.slice(i, i + 3));
  const propInfo = (id: number | null) => p.properties.find((x) => x.id === id);
  const Section = ({ title, children, first }: { title: string; children: React.ReactNode; first?: boolean }) => (
    <section className={first ? "" : "mt-8 [break-before:page]"}>
      <h2 className="text-lg font-bold text-gray-900 border-b-2 border-gray-900 pb-1 mb-3">{title}</h2>
      {children}
    </section>
  );

  return (
    <div className="max-w-4xl mx-auto p-8 bg-white min-h-screen text-gray-900">
      <div className="no-print mb-4 flex items-center justify-between rounded-md bg-gray-100 px-4 py-2 text-sm text-gray-600">
        <span>Choose <b>Save as PDF</b> as the destination to keep a copy.</span>
        <Button variant="outline" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print / Save PDF</Button>
      </div>

      <header className="flex items-center gap-3 mb-6">
        <LogoMark className="size-10" />
        <div>
          <h1 className="text-2xl font-extrabold">Rental Tax Package · {year}</h1>
          <p className="text-sm text-gray-600">{p.ownerName} · Prepared {fmtDate(p.generatedAt)} · IRS Form 1040, Schedule E (Part I)</p>
        </div>
      </header>

      <Section first title="1. Summary for the 1040">
        <table className="w-full max-w-lg">
          <tbody>
            <tr><td className={td}>Filing status</td><td className={`${td} ${num}`}>{FILING[s.filingStatus] ?? "Not provided"}</td></tr>
            <tr><td className={td}>W-2 wages (box 1){s.w2.entries.length > 1 ? ` · ${s.w2.entries.length} W-2s` : ""}</td><td className={`${td} ${num}`}>{money(s.w2.wages)}</td></tr>
            <tr><td className={td}>Federal tax withheld (box 2)</td><td className={`${td} ${num}`}>{money(s.w2.fedWithheld)}</td></tr>
            <tr><td className={td}>State tax withheld (box 17)</td><td className={`${td} ${num}`}>{money(s.w2.stateWithheld)}</td></tr>
            <tr><td className={td}>Rental income (Schedule E line 3)</td><td className={`${td} ${num}`}>{money(s.totals.income)}</td></tr>
            <tr><td className={td}>Rental expenses incl. depreciation (line 20)</td><td className={`${td} ${num}`}>{money(s.totals.expenses)}</td></tr>
            <tr className="font-bold"><td className={td}>Net rental income or (loss) (line 26)</td><td className={`${td} ${num}`}>{money(s.totals.net)}</td></tr>
          </tbody>
        </table>
        {s.w2.entries.length > 0 && (
          <table className="w-full mt-4">
            <thead><tr><th className={th}>Employer</th><th className={`${th} ${num}`}>Wages</th><th className={`${th} ${num}`}>Fed. withheld</th><th className={`${th} ${num}`}>SS wages</th><th className={`${th} ${num}`}>Medicare wages</th><th className={`${th} ${num}`}>State withheld</th></tr></thead>
            <tbody>{s.w2.entries.map((w, i) => <tr key={i}><td className={td}>{w.employer || "—"}</td><td className={`${td} ${num}`}>{money(w.wages * 100)}</td><td className={`${td} ${num}`}>{money(w.fedWithheld * 100)}</td><td className={`${td} ${num}`}>{money(w.ssWages * 100)}</td><td className={`${td} ${num}`}>{money(w.medicareWages * 100)}</td><td className={`${td} ${num}`}>{money(w.stateWithheld * 100)}</td></tr>)}</tbody>
          </table>
        )}
        {p.notes && <p className="mt-4 text-sm"><b>Owner's notes:</b> {p.notes}</p>}
        {s.warnings.length > 0 && (
          <div className="mt-4 rounded border border-amber-300 bg-amber-50 px-4 py-3 text-sm">
            <p className="font-bold mb-1">For your preparer's attention</p>
            <ul className="list-disc pl-5 space-y-0.5">{s.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </div>
        )}
      </Section>

      <Section title="2. Schedule E · Part I">
        {chunks.map((chunk, ci) => (
          <table key={ci} className="w-full mb-6">
            <thead>
              <tr><th className={th}>Line</th><th className={th}>Item</th>{chunk.map((c, i) => <th key={i} className={`${th} ${num}`}>{String.fromCharCode(65 + i)} · {c.name}</th>)}{ci === chunks.length - 1 && <th className={`${th} ${num}`}>Total</th>}</tr>
              <tr><td className={td} /><td className={`${td} text-gray-500`}>Address</td>{chunk.map((c, i) => <td key={i} className={`${td} text-[11px] text-gray-500 text-right`}>{propInfo(c.propertyId)?.address ?? "—"}</td>)}{ci === chunks.length - 1 && <td className={td} />}</tr>
            </thead>
            <tbody>
              <tr><td className={td}>3</td><td className={td}>Rents received</td>{chunk.map((c, i) => <td key={i} className={`${td} ${num}`}>{money(c.income)}</td>)}{ci === chunks.length - 1 && <td className={`${td} ${num} font-semibold`}>{money(s.totals.income)}</td>}</tr>
              {SCHEDULE_E_EXPENSES.filter((e) => s.properties.some((c) => c.expenses[e.id])).map((e) => (
                <tr key={e.id}><td className={td}>{e.line}</td><td className={td}>{e.label}{e.id === "depreciation" && s.properties.some((c) => c.depreciationComputed) ? " (est.)" : ""}</td>{chunk.map((c, i) => <td key={i} className={`${td} ${num}`}>{c.expenses[e.id] ? money(c.expenses[e.id]) : "—"}</td>)}{ci === chunks.length - 1 && <td className={`${td} ${num} font-semibold`}>{money(s.properties.reduce((a, c) => a + (c.expenses[e.id] ?? 0), 0))}</td>}</tr>
              ))}
              <tr className="font-bold bg-gray-50"><td className={td}>20</td><td className={td}>Total expenses</td>{chunk.map((c, i) => <td key={i} className={`${td} ${num}`}>{money(c.totalExpenses)}</td>)}{ci === chunks.length - 1 && <td className={`${td} ${num}`}>{money(s.totals.expenses)}</td>}</tr>
              <tr className="font-bold bg-gray-50"><td className={td}>21</td><td className={td}>Income or (loss)</td>{chunk.map((c, i) => <td key={i} className={`${td} ${num}`}>{money(c.net)}</td>)}{ci === chunks.length - 1 && <td className={`${td} ${num}`}>{money(s.totals.net)}</td>}</tr>
            </tbody>
          </table>
        ))}
        <p className="text-xs text-gray-500">Refundable security deposits are excluded from rents received. Passive-activity loss limits (Form 8582) are not applied here.</p>
      </Section>

      <Section title="3. Depreciation schedule">
        <table className="w-full">
          <thead><tr><th className={th}>Property</th><th className={`${th} ${num}`}>Purchase price</th><th className={`${th} ${num}`}>Land %</th><th className={`${th} ${num}`}>Depreciable basis</th><th className={th}>In service</th><th className={`${th} ${num}`}>{year} depreciation</th><th className={th}>Source</th></tr></thead>
          <tbody>
            {p.properties.map((pr) => {
              const row = s.properties.find((x) => x.propertyId === pr.id);
              const basis = Math.round(pr.purchasePrice * (1 - pr.landPct / 100));
              const est = annualDepreciation(pr, year);
              return (
                <tr key={pr.id}><td className={td}>{pr.name}</td><td className={`${td} ${num}`}>{pr.purchasePrice ? money(pr.purchasePrice) : "—"}</td><td className={`${td} ${num}`}>{pr.landPct}%</td><td className={`${td} ${num}`}>{pr.purchasePrice ? money(basis) : "—"}</td><td className={td}>{pr.placedInService ? fmtDate(pr.placedInService) : "—"}</td><td className={`${td} ${num}`}>{row?.depreciation ? money(row.depreciation) : est ? money(est) : "—"}</td><td className={td}>{row?.depreciationComputed ? "Estimated (27.5 yr, mid-month)" : row?.depreciation ? "Entered in books" : "Not set up"}</td></tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-xs text-gray-500 mt-2">Residential rental property, straight-line over 27.5 years, mid-month convention. Form 4562 is required in the first year a property is placed in service.</p>
      </Section>

      <Section title="4. Income and expense detail">
        {s.properties.map((c) => {
          const rows = p.transactions.filter((t) => (c.propertyId == null ? !propInfo(t.propertyId) : t.propertyId === c.propertyId));
          if (!rows.length) return null;
          return (
            <div key={String(c.propertyId)} className="mb-6 [break-inside:avoid-page]">
              <h3 className="font-bold text-sm mb-1">{c.name}</h3>
              <table className="w-full">
                <thead><tr><th className={th}>Date</th><th className={th}>Category</th><th className={th}>Payee</th><th className={th}>Description</th><th className={`${th} ${num}`}>Amount</th></tr></thead>
                <tbody>
                  {rows.map((t) => <tr key={t.id}><td className={`${td} whitespace-nowrap`}>{t.date}</td><td className={td}>{categoryLabel(t.category)}</td><td className={td}>{t.payee}</td><td className={td}>{t.description}</td><td className={`${td} ${num}`}>{t.type === "expense" ? "−" : ""}{money(t.amount)}</td></tr>)}
                </tbody>
              </table>
            </div>
          );
        })}
      </Section>

      <Section title="5. Documents on file">
        {!p.documents.length ? <p className="text-sm text-gray-600">No documents on file for {year}.</p> : (
          <table className="w-full">
            <thead><tr><th className={th}>Document</th><th className={th}>Type</th><th className={th}>Property</th></tr></thead>
            <tbody>{p.documents.map((d) => <tr key={d.id}><td className={td}>{d.name}</td><td className={td}>{catToDoc[d.category] ?? docTypeLabel(d.category)}</td><td className={td}>{propInfo(d.propertyId)?.name ?? "All properties"}</td></tr>)}</tbody>
          </table>
        )}
        <h3 className="font-bold text-sm mt-6 mb-1">Still open</h3>
        {!open.length ? <p className="text-sm text-gray-600">Nothing — every checklist item is complete or marked not applicable.</p> : <ul className="list-disc pl-5 text-sm space-y-0.5">{open.map((c) => <li key={c.key}>{c.label}</li>)}</ul>}
      </Section>

      <footer className="mt-10 border-t border-gray-300 pt-3 text-[11px] text-gray-500">Generated by Keystone from the owner's records. This is a preparation worksheet, not a tax return; it has not been reviewed by a tax professional.</footer>
    </div>
  );
}
