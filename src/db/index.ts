import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-http";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

// Neon HTTP (production) and node-postgres (local) share this query API.
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Without DATABASE_URL the app runs in demo mode on seeded data (see lib/skills/store.ts).
export function isDbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

function createDb(): Db {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and add your Neon connection string.");
  if (new URL(url).hostname.endsWith(".neon.tech")) {
    return drizzleNeon({ client: neon(url), schema });
  }
  // Local PostgreSQL for development and tests.
  return drizzlePg({ client: new Pool({ connectionString: url }), schema });
}

const globalForDb = globalThis as unknown as { __db?: Db };

export function getDb(): Db {
  globalForDb.__db ??= createDb();
  return globalForDb.__db;
}

export { schema };
