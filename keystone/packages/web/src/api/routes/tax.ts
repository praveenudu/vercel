import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import * as s from "../database/schema";
import { booksAccess, landlordOnly } from "../middleware/auth";
import { log } from "../lib/util";
import { buildTaxSummary } from "../lib/tax";
import type { ExtractedW2 } from "../../shared/intake";

async function load(lid: string, year: number, cpa: boolean) {
  const [props, txs, docsAll, vendors, invoices, profileRow, pending] = await Promise.all([
    db.select().from(s.properties).where(eq(s.properties.landlordId, lid)),
    db.select().from(s.transactions).where(eq(s.transactions.landlordId, lid)),
    db.select().from(s.documents).where(eq(s.documents.landlordId, lid)),
    db.select().from(s.vendors).where(eq(s.vendors.landlordId, lid)),
    db.select().from(s.invoices).where(and(eq(s.invoices.landlordId, lid), eq(s.invoices.status, "paid"))),
    db.select().from(s.taxProfiles).where(and(eq(s.taxProfiles.landlordId, lid), eq(s.taxProfiles.taxYear, year))),
    db.select().from(s.extractions).where(and(eq(s.extractions.landlordId, lid), eq(s.extractions.status, "pending"))),
  ]);
  const docs = cpa ? docsAll.filter((d) => d.sharedWithCpa) : docsAll;
  const p = profileRow[0];
  const profile = p ? { filingStatus: p.filingStatus, w2: JSON.parse(p.w2Json) as ExtractedW2[], na: JSON.parse(p.naJson) as string[], notes: p.notes } : null;
  const summary = buildTaxSummary({ year, props, txs, docs, vendors, paidInvoices: invoices, profile, pendingReview: cpa ? 0 : new Set(pending.map((x) => x.documentId)).size });
  return { summary, props, txs: txs.filter((t) => t.date.startsWith(String(year))), docs, profile };
}

async function upsertProfile(lid: string, year: number, patch: Partial<typeof s.taxProfiles.$inferInsert>) {
  const [row] = await db.select().from(s.taxProfiles).where(and(eq(s.taxProfiles.landlordId, lid), eq(s.taxProfiles.taxYear, year)));
  if (row) await db.update(s.taxProfiles).set(patch).where(eq(s.taxProfiles.id, row.id));
  else await db.insert(s.taxProfiles).values({ landlordId: lid, taxYear: year, ...patch });
}

const w2Input = z.object({ employer: z.string(), wages: z.number().min(0), fedWithheld: z.number().min(0), ssWages: z.number().min(0), ssWithheld: z.number().min(0), medicareWages: z.number().min(0), medicareWithheld: z.number().min(0), stateWithheld: z.number().min(0) });

export const tax = {
  /** Readiness checklist, per-property Schedule E figures, W-2 totals and warnings for one tax year. */
  summary: booksAccess.input(z.object({ year: z.number().int() })).handler(async ({ input, context }) => {
    const { summary, profile } = await load(context.lid, input.year, context.profile.role === "cpa");
    return { ...summary, notes: profile?.notes ?? "" };
  }),

  /** Everything the printable tax package needs: summary + the transactions and documents behind each number. */
  package: booksAccess.input(z.object({ year: z.number().int() })).handler(async ({ input, context }) => {
    const { summary, txs, docs, props, profile } = await load(context.lid, input.year, context.profile.role === "cpa");
    const owner = context.owner;
    return {
      summary,
      ownerName: owner.name,
      notes: profile?.notes ?? "",
      generatedAt: new Date().toISOString(),
      properties: props.map((p) => ({ id: p.id, name: p.name, address: [p.address, p.city, p.state, p.zip].filter(Boolean).join(", "), purchasePrice: p.purchasePrice, landPct: p.landPct, placedInService: p.placedInService })),
      transactions: txs.sort((a, b) => a.date.localeCompare(b.date)).map((t) => ({ id: t.id, propertyId: t.propertyId, date: t.date, amount: t.amount, type: t.type, category: t.category, payee: t.payee, description: t.description })),
      documents: docs.map((d) => ({ id: d.id, name: d.name, category: d.category, propertyId: d.propertyId, taxYear: d.taxYear })),
    };
  }),

  saveProfile: landlordOnly
    .input(z.object({ year: z.number().int(), filingStatus: z.string().optional(), w2: z.array(w2Input).optional(), notes: z.string().optional() }))
    .handler(async ({ input, context }) => {
      const patch: Partial<typeof s.taxProfiles.$inferInsert> = {};
      if (input.filingStatus !== undefined) patch.filingStatus = input.filingStatus;
      if (input.w2) patch.w2Json = JSON.stringify(input.w2);
      if (input.notes !== undefined) patch.notes = input.notes;
      await upsertProfile(context.lid, input.year, patch);
      await log(context.lid, "tax", null, `Updated ${input.year} tax profile`, context.user.name);
      return { ok: true };
    }),

  /** Mark a checklist item "not applicable" (e.g. no mortgage on a property) or put it back. */
  setNotApplicable: landlordOnly.input(z.object({ year: z.number().int(), key: z.string(), na: z.boolean() })).handler(async ({ input, context }) => {
    const [row] = await db.select().from(s.taxProfiles).where(and(eq(s.taxProfiles.landlordId, context.lid), eq(s.taxProfiles.taxYear, input.year)));
    const set = new Set<string>(row ? (JSON.parse(row.naJson) as string[]) : []);
    if (input.na) set.add(input.key);
    else set.delete(input.key);
    await upsertProfile(context.lid, input.year, { naJson: JSON.stringify([...set]) });
    return { ok: true };
  }),

  /** Inputs for the depreciation estimate. */
  setDepreciation: landlordOnly
    .input(z.object({ propertyId: z.number(), purchasePrice: z.number().int().min(0), landPct: z.number().int().min(0).max(95), placedInService: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/) }))
    .handler(async ({ input, context }) => {
      const { propertyId, ...rest } = input;
      const res = await db.update(s.properties).set(rest).where(and(eq(s.properties.id, propertyId), eq(s.properties.landlordId, context.lid))).returning();
      if (!res.length) throw new ORPCError("NOT_FOUND");
      return { ok: true };
    }),
};
