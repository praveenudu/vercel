import { INCOME_CATEGORIES, SCHEDULE_E_EXPENSES } from "../../shared/plans";
import { DOC_TYPES, type DocTypeId, type Extraction, type ExtractedTx } from "../../shared/intake";

const MAX_BYTES = 20 * 1024 * 1024;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

const EXPENSE_IDS = SCHEDULE_E_EXPENSES.map((c) => c.id) as string[];
const INCOME_IDS = INCOME_CATEGORIES.map((c) => c.id) as string[];
const DOC_IDS = DOC_TYPES.map((d) => d.id) as string[];

const SYSTEM = `You read documents for a small US landlord and turn them into bookkeeping records for IRS Form 1040 Schedule E (Supplemental Income — rental real estate).

Call record_document exactly once. Rules:
- Read only what is printed on the document. Never guess a number, date or name; use 0 or "" when it is not shown, and add a warning explaining what is missing or unclear.
- Amounts are plain positive numbers in US dollars (no currency symbols, no negatives). Use "type" to say income or expense.
- Dates are YYYY-MM-DD. If only a month/year is given use the last day of that period.
- Expense categories (Schedule E lines): ${SCHEDULE_E_EXPENSES.map((c) => `${c.id} = line ${c.line} ${c.label}`).join("; ")}.
- Income categories: ${INCOME_CATEGORIES.map((c) => `${c.id} = ${c.label}`).join("; ")}. Refundable security deposits are "deposits", never rent.
- Document types:
  * invoice: a repair/maintenance invoice, receipt or bill → one expense transaction (use repairs for fixes, cleaning_maintenance for routine upkeep/landscaping/cleaning, supplies for materials, utilities, advertising, legal_professional, etc.). Use the invoice date, or the paid date if the receipt shows one. Put the vendor in payee.
  * pm_statement: a property manager owner statement. Create one income transaction per rent/late-fee line (or one rolled-up line per statement period if only totals are shown) and one expense per fee or charge (management fee → management_fees, leasing/placement fee → commissions, repairs → repairs, etc.). Do NOT record owner draws, distributions, transfers, or reserve movements — they are not income or expense. If the statement shows a year-end total, still record the underlying lines and mention the total in the summary.
  * mortgage_1098: Form 1098. Box 1 mortgage interest → one mortgage_interest expense dated Dec 31 of the tax year. Box 5/points paid → add to mortgage_interest. Box 10 real-estate taxes paid from escrow → one taxes expense dated Dec 31. Put the lender in payee.
  * property_tax: a county/school property tax bill → one taxes expense; use the paid date if shown, else the due date. Mention if it is unpaid.
  * insurance: a landlord/dwelling policy or premium notice → one insurance expense for the premium actually paid in the document's period.
  * closing_statement: a purchase settlement statement → fill "property" (address, purchase price, closing date, land value only if the document allocates it). Do not create transactions for the purchase price. Loan-related costs and prepaid items can be listed as transactions only if clearly itemized.
  * lease: fill "lease" (tenant, term, monthly rent, deposit, property address). No transactions.
  * w2: fill "w2" from boxes 1, 2, 3, 4, 5, 6 and 17 and the employer name. No transactions.
  * bank_statement: a bank or credit-card statement (PDF or CSV export). Build a profit-and-loss feed from it:
      - Money in from tenants or a property manager → income (rents; late_fees if labelled; other_income for anything else rental-related). Money out for rental costs → expense using the right Schedule E category. One transaction per line, using the posting date. Put the counterparty in payee and the statement memo in description.
      - SKIP (do not output) anything that is not income or expense: transfers between the owner's own accounts, credit-card payments, owner contributions/draws/distributions, loan principal, security-deposit refunds, ATM cash, and personal spending unrelated to the rentals. Mortgage payments are mostly principal, so SKIP them and add a warning telling the owner to take mortgage interest from Form 1098. Count what you skipped in a warning, e.g. "Skipped 6 transfers and 2 mortgage payments".
      - Set accountLabel to the bank and last 4 digits (e.g. "Chase Business ****1234").
      - If the properties list is provided, set propertyId on each transaction ONLY when the memo/payee clearly points to one property (address, unit, or a known property name); otherwise omit it (the owner will assign it). Never guess.
      - If the statement is too long to finish, stop at a month boundary and add a warning saying which dates are covered.
  * other: summarize it; create transactions only if there are obvious, clearly-labelled amounts.
- taxYear is the tax year the document belongs to (not the upload date).
- propertyHint is the property address or name exactly as printed (empty if none).
- summary is one plain sentence a landlord would understand.
- Put every ambiguity in warnings (e.g. "Statement covers Jan–Mar only", "Total does not add up").`;

const TOOL = {
  name: "record_document",
  description: "Record the structured contents of the document.",
  input_schema: {
    type: "object",
    properties: {
      docType: { type: "string", enum: DOC_IDS },
      taxYear: { type: ["integer", "null"] },
      propertyHint: { type: "string" },
      accountLabel: { type: "string" },
      summary: { type: "string" },
      transactions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            date: { type: "string" },
            amount: { type: "number" },
            type: { type: "string", enum: ["income", "expense"] },
            category: { type: "string", enum: [...EXPENSE_IDS, ...INCOME_IDS] },
            payee: { type: "string" },
            description: { type: "string" },
            propertyId: { type: ["integer", "null"] },
          },
          required: ["date", "amount", "type", "category", "payee", "description"],
        },
      },
      lease: {
        type: ["object", "null"],
        properties: {
          tenantName: { type: "string" },
          tenantEmail: { type: "string" },
          startDate: { type: "string" },
          endDate: { type: "string" },
          rent: { type: "number" },
          deposit: { type: "number" },
          address: { type: "string" },
        },
      },
      w2: {
        type: ["object", "null"],
        properties: {
          employer: { type: "string" },
          wages: { type: "number" },
          fedWithheld: { type: "number" },
          ssWages: { type: "number" },
          ssWithheld: { type: "number" },
          medicareWages: { type: "number" },
          medicareWithheld: { type: "number" },
          stateWithheld: { type: "number" },
        },
      },
      property: {
        type: ["object", "null"],
        properties: {
          address: { type: "string" },
          purchasePrice: { type: "number" },
          closingDate: { type: "string" },
          landValue: { type: "number" },
        },
      },
      warnings: { type: "array", items: { type: "string" } },
    },
    required: ["docType", "taxYear", "propertyHint", "summary", "transactions", "warnings"],
  },
} as const;

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const isoDate = (v: unknown) => {
  const s = str(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + "T12:00:00Z").getTime()) ? s : "";
};

/** Turns the model's tool input into a safe, fully-populated Extraction (the model output is untrusted). */
export function normalizeExtraction(raw: unknown, validPropertyIds: number[] = []): Extraction {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const docType = (DOC_IDS.includes(r.docType) ? r.docType : "other") as DocTypeId;
  const warnings: string[] = Array.isArray(r.warnings) ? r.warnings.map(str).filter(Boolean) : [];
  const transactions: ExtractedTx[] = [];
  for (const t of Array.isArray(r.transactions) ? r.transactions : []) {
    const type = t?.type === "income" ? "income" : "expense";
    const ids = type === "income" ? INCOME_IDS : EXPENSE_IDS;
    const amount = Math.abs(num(t?.amount));
    if (!amount) continue;
    const category = ids.includes(t?.category) ? t.category : type === "income" ? "other_income" : "other";
    const date = isoDate(t?.date);
    if (!date) warnings.push(`A ${type} of $${amount.toFixed(2)} (${str(t?.payee) || str(t?.description) || "no description"}) had no readable date — set one before saving.`);
    const row: ExtractedTx = { date, amount: Math.round(amount * 100) / 100, type, category, payee: str(t?.payee), description: str(t?.description), include: true };
    if (Number.isInteger(t?.propertyId) && validPropertyIds.includes(t.propertyId)) row.propertyId = t.propertyId;
    transactions.push(row);
  }
  const year = Number.isInteger(r.taxYear) && r.taxYear > 1990 && r.taxYear < 2100 ? (r.taxYear as number) : null;
  const l = r.lease && typeof r.lease === "object" ? r.lease : null;
  const w = r.w2 && typeof r.w2 === "object" ? r.w2 : null;
  const p = r.property && typeof r.property === "object" ? r.property : null;
  return {
    docType,
    taxYear: year,
    propertyHint: str(r.propertyHint),
    accountLabel: str(r.accountLabel),
    summary: str(r.summary),
    transactions,
    lease: l ? { tenantName: str(l.tenantName), tenantEmail: str(l.tenantEmail), startDate: isoDate(l.startDate), endDate: isoDate(l.endDate), rent: num(l.rent), deposit: num(l.deposit), address: str(l.address) } : null,
    w2: w ? { employer: str(w.employer), wages: num(w.wages), fedWithheld: num(w.fedWithheld), ssWages: num(w.ssWages), ssWithheld: num(w.ssWithheld), medicareWages: num(w.medicareWages), medicareWithheld: num(w.medicareWithheld), stateWithheld: num(w.stateWithheld) } : null,
    property: p ? { address: str(p.address), purchasePrice: num(p.purchasePrice), closingDate: isoDate(p.closingDate), landValue: num(p.landValue) } : null,
    warnings,
  };
}

function contentBlock(bytes: Uint8Array, contentType: string, filename: string) {
  const ct = contentType.split(";")[0].trim().toLowerCase();
  const lower = filename.toLowerCase();
  const b64 = () => Buffer.from(bytes).toString("base64");
  if (ct === "application/pdf" || lower.endsWith(".pdf")) return { type: "document", source: { type: "base64", media_type: "application/pdf", data: b64() } };
  if (IMAGE_TYPES.has(ct)) return { type: "image", source: { type: "base64", media_type: ct, data: b64() } };
  if (ct === "text/csv" || ct === "text/plain" || lower.endsWith(".csv") || lower.endsWith(".txt")) return { type: "text", text: `File: ${filename}\n\n${Buffer.from(bytes).toString("utf8").slice(0, 200_000)}` };
  throw new Error("Unsupported file type. Upload a PDF, photo (PNG/JPG/WebP), CSV or text file. For Word or Excel files, export to PDF first.");
}

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY);
}

/** Sends the document to Claude and returns a normalized Extraction. */
export async function extractDocument(bytes: Uint8Array, contentType: string, filename: string, hints: { properties: { id: number; label: string }[] }): Promise<Extraction> {
  if (!aiConfigured()) throw new Error("AI import isn't configured yet — set ANTHROPIC_API_KEY (or AI_GATEWAY_API_KEY + AI_GATEWAY_BASE_URL) on the server.");
  if (bytes.byteLength > MAX_BYTES) throw new Error("File is larger than 20 MB — split it or compress it first.");
  const base = (process.env.ANTHROPIC_API_KEY ? "https://api.anthropic.com" : process.env.AI_GATEWAY_BASE_URL || "https://api.anthropic.com").replace(/\/+$/, "");
  const key = process.env.ANTHROPIC_API_KEY || process.env.AI_GATEWAY_API_KEY!;
  const block = contentBlock(bytes, contentType, filename);
  const res = await fetch(`${base}/v1/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, authorization: `Bearer ${key}`, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: process.env.INTAKE_MODEL || "claude-sonnet-5-5",
      max_tokens: 16000,
      system: SYSTEM,
      tools: [TOOL],
      tool_choice: { type: "tool", name: TOOL.name },
      messages: [
        {
          role: "user",
          content: [
            block,
            { type: "text", text: `The landlord's properties are: ${hints.properties.length ? hints.properties.map((p) => `[id ${p.id}] ${p.label}`).join("; ") : "(none yet)"}. Filename: ${filename}. Extract this document.` },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`AI request failed (${res.status}). ${body.slice(0, 200)}`);
  }
  const json = (await res.json()) as { stop_reason?: string; content?: { type: string; name?: string; input?: unknown }[] };
  if (json.stop_reason === "max_tokens") throw new Error("This document is too long to read in one go. Upload it one month (or one quarter) at a time, or export a CSV.");
  const use = json.content?.find((c) => c.type === "tool_use" && c.name === TOOL.name);
  if (!use) throw new Error("The AI didn't return a result for this document. Try again, or enter it manually.");
  return normalizeExtraction(use.input, hints.properties.map((p) => p.id));
}

/** Best-effort match of the address printed on a document to one of the landlord's properties. */
export function matchProperty(hint: string, props: { id: number; name: string; address: string }[]) {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const h = norm(hint);
  if (!h) return null;
  const streetNum = h.match(/^\d+/)?.[0];
  let best: { id: number; score: number } | null = null;
  for (const p of props) {
    const a = norm(p.address);
    const n = norm(p.name);
    let score = 0;
    if (a && (h.includes(a) || a.includes(h))) score = 100;
    else if (n && (h.includes(n) || n.includes(h))) score = 80;
    else if (streetNum && a.startsWith(streetNum)) {
      const hw = new Set(h.split(" "));
      const shared = a.split(" ").filter((w) => w.length > 2 && hw.has(w)).length;
      score = shared >= 1 ? 40 + shared * 10 : 0;
    }
    if (score && (!best || score > best.score)) best = { id: p.id, score };
  }
  return best && best.score >= 50 ? best.id : null;
}
