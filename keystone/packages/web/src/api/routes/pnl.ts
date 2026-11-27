import { z } from "zod";
import { eq } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { db } from "../database";
import * as s from "../database/schema";
import { booksAccess } from "../middleware/auth";
import { buildPnl, parseScope } from "../lib/pnl";

export const pnl = {
  /** Cash-basis P&L for one property, LLC-level overhead, or the whole LLC (everything). */
  statement: booksAccess.input(z.object({ year: z.number().int(), scope: z.string() })).handler(async ({ input, context }) => {
    const scope = parseScope(input.scope);
    if (!scope) throw new ORPCError("BAD_REQUEST", { message: "Unknown scope" });
    const [props, txs] = await Promise.all([db.select().from(s.properties).where(eq(s.properties.landlordId, context.lid)), db.select().from(s.transactions).where(eq(s.transactions.landlordId, context.lid))]);
    if (scope.kind === "property" && !props.some((p) => p.id === scope.id)) throw new ORPCError("NOT_FOUND");
    const statement = buildPnl(txs, input.year, scope, props.map((p) => p.id));
    const name = scope.kind === "llc" ? "All properties + LLC overhead" : scope.kind === "overhead" ? "LLC overhead (not tied to a property)" : props.find((p) => p.id === scope.id)!.name;
    const accounts = [...new Set(txs.filter((t) => t.date.startsWith(String(input.year))).map((t) => t.account))].sort();
    return { statement, name, ownerName: context.owner.name, properties: props.map((p) => ({ id: p.id, name: p.name })), accounts };
  }),
};
