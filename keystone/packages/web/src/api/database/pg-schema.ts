import { pgSchema } from "drizzle-orm/pg-core";

/** All Keystone tables live in their own Postgres schema, separate from `public`. */
export const app = pgSchema("keystone");
