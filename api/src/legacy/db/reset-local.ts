/**
 * Wipe all local dev data (users, org links, campaigns) and re-seed demo data.
 * Refuses to run against production.
 */
import type { PoolConnection } from "mysql2/promise";
import { isDirectRun, type DbTaskOptions } from "./cli";
import { config } from "../config";
import { pool } from "./pool";
import { seed } from "./seed";

/** Child tables first, then parents. FK checks disabled during wipe. */
const LOCAL_RESET_TABLES = [
  "auth_sessions",
  "organization_users",
  "donations",
  "organization_imports",
  "business_invitations",
  "nonprofit_campaign_invitations",
  "success_engine_actions",
  "settlements",
  "receipts",
  "participation_intents",
  "campaign_participants",
  "business_acceptances",
  "invitation_tokens",
  "campaign_business_locations",
  "campaign_methods",
  "campaigns",
  "supporters",
  "business_locations",
  "businesses",
  "nonprofits",
  "users",
];

async function wipeLocalTables(connection: PoolConnection) {
  await connection.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of LOCAL_RESET_TABLES) {
    try {
      await connection.query(`DELETE FROM ${table}`);
    } catch (err) {
      const mysqlErr = err as { errno?: number; code?: string };
      // Table may not exist on older local schemas — skip.
      if (mysqlErr.code === "ER_NO_SUCH_TABLE") continue;
      throw err;
    }
  }
  await connection.query("SET FOREIGN_KEY_CHECKS = 1");
}

export async function resetLocal(options: DbTaskOptions = {}) {
  if (config.databaseTarget === "production") {
    throw new Error(
      "refusing to reset — DATABASE_TARGET is production. Set DATABASE_TARGET=local in api/.env",
    );
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    console.log("Wiping local database tables…");
    await wipeLocalTables(connection);
    await connection.commit();
    console.log("Local database wiped.");
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }

  await seed({ closePool: false, force: true });
  if (options.closePool !== false) {
    await pool.end();
  }
  console.log("\nLocal reset complete. Clear browser storage before signing in again:");
  console.log("  DevTools → Application → Local Storage → localhost:3000 → Clear");
}

if (isDirectRun(import.meta.url)) {
  resetLocal().catch((err) => {
    console.error("Local reset failed:", err);
    process.exit(1);
  });
}
