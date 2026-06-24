import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { isDirectRun, type DbTaskOptions } from "./cli";
import { pool } from "./pool";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const LEGACY_TABLES = ["businesses", "campaigns"];

async function dropLegacyTables() {
  await pool.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of LEGACY_TABLES) {
    await pool.query(`DROP TABLE IF EXISTS ${table}`);
  }
  await pool.query("SET FOREIGN_KEY_CHECKS = 1");
}

export async function migrate(options: DbTaskOptions = {}) {
  if (process.env.DATABASE_TARGET !== "production") {
    await dropLegacyTables();
  }

  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf-8");
  const statements = schema
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const statement of statements) {
    try {
      await pool.query(statement);
    } catch (err) {
      const mysqlErr = err as { errno?: number; code?: string };
      if (mysqlErr.errno === 1061 || mysqlErr.code === "ER_DUP_KEYNAME") {
        continue;
      }
      throw err;
    }
  }

  console.log("ForkUp V1 database schema applied.");
  if (options.closePool !== false) {
    await pool.end();
  }
}

function printProductionHelp() {
  if (process.env.DATABASE_TARGET !== "production") return;
  console.error("\n--- Hostinger connection failed ---");
  console.error("Check DATABASE_URL_PRODUCTION in backend/.env (remote IP + encoded password).");
  console.error("hPanel → Remote MySQL → allow your PC's public IP.");
  console.error("Or import backend/hostinger-import.sql via phpMyAdmin (see HOSTINGER-DB.md).\n");
}

if (isDirectRun(import.meta.url)) {
  migrate().catch((err) => {
    console.error("Migration failed:", err);
    printProductionHelp();
    process.exit(1);
  });
}
