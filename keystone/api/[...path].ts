// Vercel entrypoint: serves the Hono + oRPC API (all /api/* routes) as a Node function.
// The Bun-only server (packages/web/src/__server.ts) is not used on Vercel.
import { handle } from "hono/vercel";
import app from "../packages/web/src/api";

export const config = { runtime: "nodejs" };

const handler = handle(app);
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
