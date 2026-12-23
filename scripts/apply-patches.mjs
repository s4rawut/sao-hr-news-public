// Make the database ready for this version (see patches/README.md). Run from the site's data folder
// (in the container: /data — the container does this itself on every start).
//   - first run on PostgreSQL: copies everything from ./data.db (applying the old patches/*.sql to it first)
//   - then: patches/pg/*.sql, each once, in name order
// Usage: node apply-patches.mjs [patches-dir]     (DATABASE_URL as for the site; without it ./pgdata)
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openBackend, prepare } from "./db-backend.mjs";

const dir = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "patches"));
let db;
try {
	db = await openBackend();
	await prepare(db, { patchesDir: dir });
	const n = (await db.query("SELECT count(*) AS n FROM _hr_patches")).rows[0].n;
	console.log(`apply-patches: database ready (${db.kind}), ${n} patches applied in total`);
} catch (e) {
	console.error("apply-patches: FAILED -", e.message);
	process.exitCode = 1;
} finally {
	await db?.close();
}
