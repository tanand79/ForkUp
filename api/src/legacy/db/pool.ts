import mysql from "mysql2/promise";
import type { Pool } from "mysql2/promise";
import { config } from "../config";

let poolInstance: Pool | null = null;

function createPool() {
  const raw = config.databaseUrl;
  const useSsl = shouldUseSsl(raw);
  const uri = raw.replace(/[?&]ssl=(true|false)/i, "").replace(/\?$/, "");

  if (useSsl) {
    const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false";
    return mysql.createPool({
      uri,
      ssl: { rejectUnauthorized },
    });
  }

  return mysql.createPool(uri);
}

function shouldUseSsl(raw: string): boolean {
  if (!/[?&]ssl=true/i.test(raw)) return false;

  const hostMatch = raw.match(/@([^/?]+)/);
  const host = hostMatch?.[1]?.split(":")[0]?.toLowerCase() ?? "";
  return host !== "localhost" && host !== "127.0.0.1";
}

export function getPool(): Pool {
  if (!poolInstance) {
    poolInstance = createPool();
  }
  return poolInstance;
}

export const pool = new Proxy({} as Pool, {
  get(_target, prop, receiver) {
    const value = Reflect.get(getPool(), prop, receiver);
    return typeof value === "function" ? value.bind(getPool()) : value;
  },
});
