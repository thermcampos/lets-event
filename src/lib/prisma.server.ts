import postgres from "@prisma/orm-postgres/runtime";
import { contractFromJson } from "@prisma/orm-postgres/static";
import { Pool } from "pg";
import type { Contract } from "../prisma/contract.d";
import contractJson from "../prisma/contract.json" with { type: "json" };

const contract = contractFromJson<Contract>(contractJson);

function createClient(pool: Pool) {
  return postgres({ contract, pg: pool });
}

const globalForDb = globalThis as unknown as {
  db: ReturnType<typeof createClient> | undefined;
  pool: Pool | undefined;
};

const pool =
  globalForDb.pool || new Pool({ connectionString: process.env.DATABASE_URL });

export const db = globalForDb.db ?? createClient(pool);

if (process.env.NODE_ENV !== "production") {
  globalForDb.db = db;
  globalForDb.pool = pool;
}
