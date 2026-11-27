import { z } from "zod";
import { and, desc, eq, inArray } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import * as s from "../database/schema";
import { landlordOnly } from "../middleware/auth";
import { log, today } from "../lib/util";
import { getObjectBytes } from "../lib/s3";
import { aiConfigured, extractDocument, matchProperty } from "../lib/extract";
import { docTypeCategory, splitDuplicates, type Extraction } from "../../shared/intake";

const txInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Every transaction needs a date"),
  amount: z.number().positive(),
  type: z.enum(["income", "expense"]),
  category: z.string().min(1),
  payee: z.string().default(""),
  description: z.string().default(""),
  include: z.boolean().default(true),
  propertyId: z.number().nullable().optional(),
});

const w2Input = z.object({ employer: z.string(), wages: z.number(), fedWithheld: z.number(), ssWages: z.number(), ssWithheld: z.number(), medicareWages: z.number(), medicareWithheld: z.number(), stateWithheld: z.number() });

const cents = (dollars: number) => Math.round(dollars * 100);

async function analyzeDocument(lid: string, doc: typeof s.documents.$inferSelect) {
  const props = await db.select().from(s.properties).where(eq(s.properties.landlordId, lid));
  const [ex] = await db.insert(s.extractions).values({ landlordId: lid, documentId: doc.id, status: "pending" }).returning();
  try {
    if (!doc.fileKey) throw new Error("This document has no file attached.");
    const { bytes, contentType } = await getObjectBytes(doc.fileKey);
    const data = await extractDocument(bytes, doc.contentType || contentType, doc.name, { properties: props.map((p) => ({ id: p.id, label: `${p.name} (${p.address} ${p.city} ${p.state})`.trim() })) });
    await db.update(s.extractions).set({ docType: data.docType, dataJson: JSON.stringify(data) }).where(eq(s.extractions.id, ex.id));
    const propertyId = matchProperty(data.propertyHint || data.lease?.address || data.property?.address || "", props);
    return { extractionId: ex.id, documentId: doc.id, name: doc.name, data, propertyId, error: null as string | null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn't read this document.";
    await db.update(s.extractions).set({ status: "failed", error: message }).where(eq(s.extractions.id, ex.id));
    return { extractionId: ex.id, documentId: doc.id, name: doc.name, data: null as Extraction | null, propertyId: null as number | null, error: message };
  }
}

export const intake = {
  status: landlordOnly.handler(() => ({ aiConfigured: aiConfigured() })),

  /** Registers an uploaded file in the document vault and has Claude read it. */
  analyze: landlordOnly
    .input(z.object({ fileKey: z.string(), name: z.string(), contentType: z.string().default(""), size: z.number().default(0) }))
    .handler(async ({ input, context }) => {
      if (!input.fileKey.startsWith(`ws/${context.lid}/`)) throw new ORPCError("FORBIDDEN");
      const [doc] = await db
        .insert(s.documents)
        .values({ landlordId: context.lid, name: input.name, category: "other", fileKey: input.fileKey, contentType: input.contentType, size: input.size, uploadedBy: context.user.name })
        .returning();
      return analyzeDocument(context.lid, doc);
    }),

  /** Re-runs the AI on a document that failed or that the owner wants re-read. */
  reanalyze: landlordOnly.input(z.object({ documentId: z.number() })).handler(async ({ input, context }) => {
    const [doc] = await db.select().from(s.documents).where(and(eq(s.documents.id, input.documentId), eq(s.documents.landlordId, context.lid)));
    if (!doc) throw new ORPCError("NOT_FOUND");
    await db.update(s.extractions).set({ status: "dismissed" }).where(and(eq(s.extractions.documentId, doc.id), eq(s.extractions.landlordId, context.lid), inArray(s.extractions.status, ["pending", "failed"])));
    return analyzeDocument(context.lid, doc);
  }),

  /** Documents waiting for review (or that failed to read) so an interrupted session can be resumed. */
  queue: landlordOnly.handler(async ({ context }) => {
    const rows = await db.select().from(s.extractions).where(and(eq(s.extractions.landlordId, context.lid), inArray(s.extractions.status, ["pending", "failed"]))).orderBy(desc(s.extractions.createdAt));
    const docs = await db.select().from(s.documents).where(eq(s.documents.landlordId, context.lid));
    const props = await db.select().from(s.properties).where(eq(s.properties.landlordId, context.lid));
    const latest = new Map<number, (typeof rows)[number]>();
    for (const r of rows) if (!latest.has(r.documentId)) latest.set(r.documentId, r);
    return [...latest.values()].map((r) => {
      const data = r.status === "pending" && r.dataJson !== "{}" ? (JSON.parse(r.dataJson) as Extraction) : null;
      return {
        extractionId: r.id,
        documentId: r.documentId,
        name: docs.find((d) => d.id === r.documentId)?.name ?? "Document",
        data,
        propertyId: data ? matchProperty(data.propertyHint || data.lease?.address || data.property?.address || "", props) : null,
        error: r.status === "failed" ? r.error : data ? null : "This document is still being read — refresh in a moment.",
      };
    });
  }),

  dismiss: landlordOnly.input(z.object({ extractionId: z.number() })).handler(async ({ input, context }) => {
    await db.update(s.extractions).set({ status: "dismissed" }).where(and(eq(s.extractions.id, input.extractionId), eq(s.extractions.landlordId, context.lid)));
    return { ok: true };
  }),

  /** Commits the reviewed (and possibly edited) extraction into the books. */
  apply: landlordOnly
    .input(
      z.object({
        extractionId: z.number(),
        docType: z.string(),
        name: z.string().min(1),
        accountLabel: z.string().default(""),
        taxYear: z.number().int().nullable(),
        propertyId: z.number().nullable(),
        sharedWithCpa: z.boolean().default(true),
        transactions: z.array(txInput).default([]),
        w2: w2Input.nullable().optional(),
        property: z.object({ purchasePrice: z.number().min(0), closingDate: z.string(), landValue: z.number().min(0) }).nullable().optional(),
        lease: z
          .object({ unitId: z.number().nullable(), tenantName: z.string().min(1), tenantEmail: z.string().default(""), startDate: z.string(), endDate: z.string(), rent: z.number().min(0), deposit: z.number().min(0), trackFromThisMonth: z.boolean().default(true) })
          .nullable()
          .optional(),
      }),
    )
    .handler(async ({ input, context }) => {
      const lid = context.lid;
      const [ex] = await db.select().from(s.extractions).where(and(eq(s.extractions.id, input.extractionId), eq(s.extractions.landlordId, lid)));
      if (!ex) throw new ORPCError("NOT_FOUND");
      if (ex.status === "applied") throw new ORPCError("BAD_REQUEST", { message: "This document was already added to your books." });
      const [doc] = await db.select().from(s.documents).where(and(eq(s.documents.id, ex.documentId), eq(s.documents.landlordId, lid)));
      if (!doc) throw new ORPCError("NOT_FOUND");

      let prop: typeof s.properties.$inferSelect | undefined;
      if (input.propertyId) {
        [prop] = await db.select().from(s.properties).where(and(eq(s.properties.id, input.propertyId), eq(s.properties.landlordId, lid)));
        if (!prop) throw new ORPCError("NOT_FOUND", { message: "Property not found" });
      }
      const chosen = input.transactions.filter((t) => t.include);
      const isBank = input.docType === "bank_statement";
      // Bank statements may carry LLC-level (property-less) lines; everything else is filed per property for Schedule E.
      const propFor = (t: (typeof chosen)[number]) => (t.propertyId !== undefined ? t.propertyId : (prop?.id ?? null));
      if (chosen.length && !isBank && !prop && input.docType !== "other") throw new ORPCError("BAD_REQUEST", { message: "Pick the property these transactions belong to (Schedule E is filed per property)." });
      const owned = new Set((await db.select().from(s.properties).where(eq(s.properties.landlordId, lid))).map((p) => p.id));
      if (chosen.some((t) => propFor(t) != null && !owned.has(propFor(t)!))) throw new ORPCError("BAD_REQUEST", { message: "One of the lines points to a property that isn't yours." });

      const result = { transactionsAdded: 0, duplicatesSkipped: 0, w2Saved: false, propertyUpdated: false, leaseCreated: false };

      if (chosen.length) {
        const existing = await db.select().from(s.transactions).where(eq(s.transactions.landlordId, lid));
        const sig = (t: { propertyId: number | null; date: string; amount: number; type: string; category: string }) => `${t.propertyId}|${t.date}|${t.amount}|${t.type}|${t.category}`;
        const rows = chosen.map((t) => ({ landlordId: lid, propertyId: propFor(t), date: t.date, amount: cents(t.amount), type: t.type, category: t.category, payee: t.payee, description: t.description || input.name, source: "import", sourceId: doc.id, account: input.accountLabel.trim() || "Operating" }));
        const { fresh, skipped } = splitDuplicates(existing.map(sig), rows, sig);
        if (fresh.length) await db.insert(s.transactions).values(fresh);
        result.transactionsAdded = fresh.length;
        result.duplicatesSkipped = skipped;
      }

      if (input.w2) {
        const year = input.taxYear ?? new Date().getFullYear() - 1;
        const [tp] = await db.select().from(s.taxProfiles).where(and(eq(s.taxProfiles.landlordId, lid), eq(s.taxProfiles.taxYear, year)));
        const list = tp ? (JSON.parse(tp.w2Json) as z.infer<typeof w2Input>[]) : [];
        if (!list.some((w) => w.employer === input.w2!.employer && w.wages === input.w2!.wages)) list.push(input.w2);
        if (tp) await db.update(s.taxProfiles).set({ w2Json: JSON.stringify(list) }).where(eq(s.taxProfiles.id, tp.id));
        else await db.insert(s.taxProfiles).values({ landlordId: lid, taxYear: year, w2Json: JSON.stringify(list) });
        result.w2Saved = true;
      }

      if (input.property && prop) {
        const { purchasePrice, closingDate, landValue } = input.property;
        const patch: Partial<typeof s.properties.$inferInsert> = {};
        if (purchasePrice > 0) {
          patch.purchasePrice = cents(purchasePrice);
          if (landValue > 0) patch.landPct = Math.min(95, Math.max(0, Math.round((landValue / purchasePrice) * 100)));
        }
        if (/^\d{4}-\d{2}-\d{2}$/.test(closingDate)) patch.placedInService = closingDate;
        if (Object.keys(patch).length) {
          await db.update(s.properties).set(patch).where(eq(s.properties.id, prop.id));
          result.propertyUpdated = true;
        }
      }

      if (input.lease && prop) {
        const l = input.lease;
        let unitId = l.unitId;
        if (!unitId) {
          const [u] = await db.insert(s.units).values({ landlordId: lid, propertyId: prop.id, name: "Main", rent: cents(l.rent), deposit: cents(l.deposit), status: "occupied" }).returning();
          unitId = u.id;
        } else {
          const [u] = await db.select().from(s.units).where(and(eq(s.units.id, unitId), eq(s.units.landlordId, lid)));
          if (!u || u.propertyId !== prop.id) throw new ORPCError("BAD_REQUEST", { message: "That unit isn't part of the selected property." });
          await db.update(s.units).set({ status: "occupied", rent: cents(l.rent) || u.rent }).where(eq(s.units.id, unitId));
        }
        // Rent charges are generated from startDate to today. A lease signed before you started using Keystone would show
        // months of fake arrears and late fees, so by default tracking starts this month and the real term is kept in the notes.
        const trackFrom = l.trackFromThisMonth && l.startDate < today().slice(0, 7) + "-01" ? today().slice(0, 7) + "-01" : l.startDate;
        const [lease] = await db
          .insert(s.leases)
          .values({
            landlordId: lid,
            unitId,
            tenantName: l.tenantName,
            tenantEmail: l.tenantEmail,
            startDate: trackFrom,
            endDate: l.endDate || trackFrom,
            rent: cents(l.rent),
            deposit: 0,
            status: "active",
            signMethod: "upload",
            clauses: `Imported from ${doc.name}. Original term ${l.startDate || "?"} → ${l.endDate || "?"}. Security deposit held: $${l.deposit.toFixed(2)}.`,
          })
          .returning();
        await db.update(s.documents).set({ leaseId: lease.id }).where(eq(s.documents.id, doc.id));
        result.leaseCreated = true;
      }

      await db
        .update(s.documents)
        .set({ name: input.name, category: docTypeCategory(input.docType), taxYear: input.taxYear, propertyId: prop?.id ?? null, sharedWithCpa: input.sharedWithCpa })
        .where(eq(s.documents.id, doc.id));
      await db.update(s.extractions).set({ status: "applied", docType: input.docType }).where(eq(s.extractions.id, ex.id));
      await log(lid, "document", doc.id, `Imported ${input.name}: ${result.transactionsAdded} transaction(s) added`, context.user.name);
      return result;
    }),
};
