import { neon, Pool, types } from "@neondatabase/serverless";

// PostgreSQL OIDs: 1082 = DATE, 1114 = TIMESTAMP, 1184 = TIMESTAMPTZ
// Force pg to return raw strings instead of Javascript Date objects.
// This prevents Next.js / React 19 RSC serialization crashes:
// "Objects are not valid as a React child (found: [object Date])"
if (types && typeof types.setTypeParser === "function") {
  types.setTypeParser(1082, (val: string) => val);
  types.setTypeParser(1114, (val: string) => val);
  types.setTypeParser(1184, (val: string) => val);
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && process.env.NODE_ENV === "production") {
  throw new Error("DATABASE_URL environment variable is not defined for Neon DB.");
}

// Fallback placeholder connection string for local development setup
const activeDbUrl =
  databaseUrl ||
  "postgresql://neondb_owner:placeholder@ep-sample-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require";

/**
 * Neon Serverless HTTP SQL Tagged Template
 * Best for fast, connectionless single queries and Server Components.
 */
export const sql = neon(activeDbUrl);

/**
 * Neon Serverless Connection Pool
 * Used when transactions, multi-query batching, or session RLS parameters are required.
 */
let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({ connectionString: activeDbUrl });
  }
  return pool;
}

/**
 * Executes a database operation within a specific tenant (store) context.
 * Sets PostgreSQL session setting `app.current_store_id` so that Neon Row-Level Security
 * policies are strictly enforced for the execution lifecycle.
 */
export async function withStore<T>(
  storeId: string,
  fn: (client: { query: <R = unknown>(queryText: string, values?: unknown[]) => Promise<{ rows: R[] }> }) => Promise<T>
): Promise<T> {
  const connectionPool = getPool();
  const client = await connectionPool.connect();

  try {
    // Begin transaction and establish tenant context
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_store_id', $1, true)", [storeId]);

    const result = await fn(client);

    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
