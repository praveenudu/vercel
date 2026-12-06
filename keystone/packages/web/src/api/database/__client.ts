// Postgres (Supabase) client. Define tables in ./schema.ts and query via:
// import { db } from "./database";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// Use the Supabase *transaction pooler* URL (port 6543) on Vercel. The pooler does not
// support prepared statements, so they are disabled. Keep the pool tiny for serverless.
const client = postgres(process.env.DATABASE_URL!, {
  prepare: false,
  max: 1,
  idle_timeout: 20,
});

export const db = drizzle(client, { schema });
