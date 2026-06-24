import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { RowDataPacket } from "mysql2";
import { isDirectRun, type DbTaskOptions } from "./cli";
import { pool } from "./pool";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function columnExists(table: string, column: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  return rows.length > 0;
}

const PROFILE_ALTERATIONS: { table: string; column: string; ddl: string }[] = [
  {
    table: "nonprofits",
    column: "facebook_url",
    ddl: "ALTER TABLE nonprofits ADD COLUMN facebook_url VARCHAR(512) NULL",
  },
  {
    table: "nonprofits",
    column: "instagram_url",
    ddl: "ALTER TABLE nonprofits ADD COLUMN instagram_url VARCHAR(512) NULL",
  },
  {
    table: "nonprofits",
    column: "linkedin_url",
    ddl: "ALTER TABLE nonprofits ADD COLUMN linkedin_url VARCHAR(512) NULL",
  },
  {
    table: "nonprofits",
    column: "tiktok_url",
    ddl: "ALTER TABLE nonprofits ADD COLUMN tiktok_url VARCHAR(512) NULL",
  },
  {
    table: "nonprofits",
    column: "youtube_url",
    ddl: "ALTER TABLE nonprofits ADD COLUMN youtube_url VARCHAR(512) NULL",
  },
  {
    table: "nonprofits",
    column: "profile_status",
    ddl: `ALTER TABLE nonprofits ADD COLUMN profile_status ENUM(
      'preloaded', 'invited', 'claimed', 'verified', 'active', 'inactive'
    ) NOT NULL DEFAULT 'preloaded'`,
  },
  {
    table: "nonprofits",
    column: "claimed_by_user_id",
    ddl: "ALTER TABLE nonprofits ADD COLUMN claimed_by_user_id INT NULL",
  },
  {
    table: "nonprofits",
    column: "claim_date",
    ddl: "ALTER TABLE nonprofits ADD COLUMN claim_date DATETIME NULL",
  },
  {
    table: "nonprofits",
    column: "verification_date",
    ddl: "ALTER TABLE nonprofits ADD COLUMN verification_date DATETIME NULL",
  },
  {
    table: "businesses",
    column: "facebook_url",
    ddl: "ALTER TABLE businesses ADD COLUMN facebook_url VARCHAR(512) NULL",
  },
  {
    table: "businesses",
    column: "instagram_url",
    ddl: "ALTER TABLE businesses ADD COLUMN instagram_url VARCHAR(512) NULL",
  },
  {
    table: "businesses",
    column: "linkedin_url",
    ddl: "ALTER TABLE businesses ADD COLUMN linkedin_url VARCHAR(512) NULL",
  },
  {
    table: "businesses",
    column: "tiktok_url",
    ddl: "ALTER TABLE businesses ADD COLUMN tiktok_url VARCHAR(512) NULL",
  },
  {
    table: "businesses",
    column: "profile_status",
    ddl: `ALTER TABLE businesses ADD COLUMN profile_status ENUM(
      'preloaded', 'invited', 'claimed', 'verified', 'pending_onboarding', 'active', 'inactive'
    ) NOT NULL DEFAULT 'preloaded'`,
  },
  {
    table: "businesses",
    column: "claimed_by_user_id",
    ddl: "ALTER TABLE businesses ADD COLUMN claimed_by_user_id INT NULL",
  },
  {
    table: "businesses",
    column: "claim_date",
    ddl: "ALTER TABLE businesses ADD COLUMN claim_date DATETIME NULL",
  },
  {
    table: "businesses",
    column: "verification_date",
    ddl: "ALTER TABLE businesses ADD COLUMN verification_date DATETIME NULL",
  },
  {
    table: "campaigns",
    column: "created_by_user_id",
    ddl: "ALTER TABLE campaigns ADD COLUMN created_by_user_id INT NULL",
  },
];

async function applyProfileAlterations() {
  for (const { table, column, ddl } of PROFILE_ALTERATIONS) {
    if (await columnExists(table, column)) continue;
    await pool.query(ddl);
    console.log(`Added ${table}.${column}`);
  }

  await pool.query(
    `UPDATE nonprofits SET profile_status = 'verified'
     WHERE verification_status = 'verified' AND profile_status = 'preloaded'`,
  );
  await pool.query(
    `UPDATE nonprofits SET profile_status = 'claimed'
     WHERE claim_status = 'claimed' AND profile_status = 'preloaded'`,
  );
  await pool.query(
    `UPDATE businesses SET profile_status = 'active'
     WHERE business_status = 'active' AND profile_status = 'preloaded'`,
  );
  await pool.query(
    `UPDATE businesses SET profile_status = 'invited'
     WHERE business_status = 'invited' AND profile_status = 'preloaded'`,
  );
}

export async function migrateFoundation(options: DbTaskOptions = {}) {
  const schema = fs.readFileSync(path.join(__dirname, "schema-foundation.sql"), "utf-8");
  const statements = schema
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const statement of statements) {
    try {
      await pool.query(statement);
    } catch (err) {
      const mysqlErr = err as { errno?: number; code?: string };
      if (mysqlErr.errno === 1061 || mysqlErr.code === "ER_DUP_KEYNAME") continue;
      throw err;
    }
  }

  await applyProfileAlterations();

  console.log("ForkUp foundation schema applied (users, donations, imports, profile fields).");
  if (options.closePool !== false) {
    await pool.end();
  }
}

if (isDirectRun(import.meta.url)) {
  migrateFoundation().catch((err) => {
    console.error("Foundation migration failed:", err);
    process.exit(1);
  });
}
