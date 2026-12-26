// Puts both regions, their operators and the benchmarks into the database in DATABASE_URL, as its owner: npm run seed
// With --file it writes them to public/seed.json instead, for supabase/seed.sql.
import { writeFileSync } from "node:fs";
import { getTableColumns } from "drizzle-orm";
import { REGIONS } from "../src/lib/city/types";
import { db } from "../src/lib/db/client";
import { federatedRuns, operatorSilos, regions } from "../src/lib/db/schema";
import { ensureRegions, rowsOf } from "../src/lib/demo/seed";

type Table = typeof regions | typeof operatorSilos | typeof federatedRuns;
const named = (table: Table, row: object) => Object.fromEntries(Object.entries(getTableColumns(table)).flatMap(([key, column]) => (key in row ? [[column.name, (row as Record<string, unknown>)[key]]] : [])));

if (process.argv.includes("--file")) {
  const rows = REGIONS.map(rowsOf);
  const file = JSON.stringify({ regions: rows.map((r) => named(regions, r.region)), operator_silos: rows.flatMap((r) => r.silos.map((s) => named(operatorSilos, s))), federated_runs: rows.flatMap((r) => r.runs.map((x) => named(federatedRuns, x))) });
  writeFileSync(new URL("../public/seed.json", import.meta.url), file + "\n");
} else {
  console.log((await ensureRegions()) ? "Both regions are stored." : "The database is up to date.");
  await db().$client.end();
}
