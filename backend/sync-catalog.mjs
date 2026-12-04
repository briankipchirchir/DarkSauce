// Run locally only: node sync-catalog.mjs <comma-separated-existing-ids>
// Example: node sync-catalog.mjs 1,2,3,4,5,6,7,8,9,10,11,12,13,...
//
// Reads frontend/src/data.js, finds products whose id is NOT in the list you pass in,
// and writes a Flyway migration inserting just those rows. Nothing is printed to the
// console except a summary count and the output file path.

import { readFileSync, writeFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const here = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(here, "..", "frontend", "src", "data.js");

const existingIds = new Set(
  (process.argv[2] || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
);

if (existingIds.size === 0) {
  console.error("Pass the existing database ids as one comma-separated argument.");
  console.error("Get them with: psql ... -c \"select string_agg(id::text, ',') from products;\"");
  console.error("or from Supabase SQL Editor: select string_agg(id::text, ',' order by id) from products;");
  process.exit(1);
}

// Load data.js as a module (it's ESM: export const PRODUCTS = [...])
const { PRODUCTS } = await import(path.join(here, "..", "frontend", "src", "data.js"));

const missing = PRODUCTS.filter((p) => !existingIds.has(p.id));

if (missing.length === 0) {
  console.log("Nothing to sync. Every product in data.js already exists in the database.");
  process.exit(0);
}

const esc = (s) => (s == null ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);

const migDir = path.join(here, "src", "main", "resources", "db", "migration");
const existingMigrations = readdirSync(migDir).filter((f) => /^V(\d+)__/.test(f));
const nextVersion = Math.max(0, ...existingMigrations.map((f) => Number(f.match(/^V(\d+)__/)[1]))) + 1;
const outFile = path.join(migDir, `V${nextVersion}__sync_catalog.sql`);

const lines = missing.map((p) => {
  const stock = p.stock ?? 50;
  const badge = p.badge ?? null;
  const image = p.image ?? null;
  const imageFit = p.imageFit ?? "cover";
  const description = p.description ?? null;
  return ` (${p.id}, ${esc(p.category)}, ${esc(p.sub)}, ${esc(p.name)}, ${esc(description)}, ${p.price}, ${esc(image)}, ${esc(imageFit)}, ${stock}, ${esc(badge)})`;
});

const sql =
  `-- Auto-generated: syncs ${missing.length} product(s) present in data.js but missing from the database.\n` +
  `insert into products (id, category_id, subcategory, name, description, price, image, image_fit, stock, badge) values\n` +
  lines.join(",\n") +
  `;\n\n` +
  `select setval(pg_get_serial_sequence('products', 'id'), (select max(id) from products));\n`;

writeFileSync(outFile, sql);
console.log(`Wrote ${missing.length} missing product(s) to:`);
console.log(outFile);
console.log("Review the file yourself before applying it, then commit and push as usual.");
