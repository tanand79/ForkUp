import type { RowDataPacket } from "mysql2";
import { pool } from "./pool";

async function main() {
  const [rows] = await pool.query<RowDataPacket[]>("SHOW TABLES");
  const names = rows.map((r) => Object.values(r)[0]).sort();
  console.log(`Table count: ${names.length}`);
  for (const name of names) console.log(`  - ${name}`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
