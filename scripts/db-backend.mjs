// The site's database: PostgreSQL. Shared by the site (through src/lib/cms/db-worker.mjs) and the
// command-line scripts (apply-patches.mjs, admin-set-password.mjs).
//
//   DATABASE_URL set   → that PostgreSQL server (docker compose's own "db" service, or IT's server)
//   DATABASE_URL empty → PGlite: the same PostgreSQL, built in, stored in <data folder>/pgdata
//                        (development, the Render demo, a plain `docker run` without a database server)
//
// prepare() runs before the site uses the database. On the first run it copies everything from the old
// SQLite file (./data.db, IT's live data) into PostgreSQL, in one transaction (all or nothing). After
// that it applies the new patches in patches/pg/. The old data.db is left in place, plus a copy taken
// just before the move (data.db.before-postgresql).
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** Values come back as SQLite gave them: whole numbers and sums as numbers, true/false as 1/0. */
const toNumber = (v) => (v == null ? v : Number(v));
const PARSERS = {
	16: (v) => (v === "t" || v === "true" ? 1 : 0), // bool → 1 / 0
	20: toNumber, // int8 (count(*), bigint columns)
	1700: toNumber, // numeric (sum of bigint)
};

const lockFile = (dir) => `${dir}.lock`;
function alive(pid) {
	try {
		process.kill(pid, 0);
		return true;
	} catch (e) {
		return e.code === "EPERM";
	}
}

/** Open the database. Returns { kind, query(sql, params) → { rows, rowCount }, exec(sql), close() }. */
export async function openBackend({ dataDir = process.cwd(), url = process.env.DATABASE_URL } = {}) {
	if (url) {
		const { default: pg } = await import("pg");
		let broken;
		const make = () => {
			const c = new pg.Client({
				connectionString: url,
				application_name: "hr-sao-web",
				types: { getTypeParser: (oid, format) => PARSERS[oid] ?? pg.types.getTypeParser(oid, format) },
			});
			c.on("error", (e) => (broken = e)); // connection lost: the next call reports it, the site reconnects
			return c;
		};
		let client = make();
		// the database server may still be starting (docker compose, a reboot): try for about a minute
		for (let i = 1; ; i++) {
			try {
				await client.connect();
				break;
			} catch (e) {
				if (i >= 30 || /password|authentication|does not exist|no pg_hba/i.test(e.message)) throw new Error(`cannot connect to PostgreSQL (DATABASE_URL): ${e.message}`);
				await new Promise((r) => setTimeout(r, 2000));
				client = make();
			}
		}
		await client.query("SET statement_timeout = '60s'");
		return {
			kind: "postgresql",
			get broken() {
				return broken;
			},
			async query(sql, params = []) {
				const r = await client.query({ text: sql, values: params });
				return { rows: r.rows ?? [], rowCount: r.rowCount ?? 0 };
			},
			async exec(sql) {
				await client.query(sql);
			},
			async close() {
				await client.end().catch(() => {});
			},
		};
	}
	// PGlite keeps its files in one folder that only one process may open at a time
	const dir = join(dataDir, "pgdata");
	const lock = lockFile(dir);
	if (existsSync(lock)) {
		const pid = Number(readFileSync(lock, "utf8").trim());
		if (pid && pid !== process.pid && alive(pid)) {
			throw new Error(`the database (${dir}) is open in another process (pid ${pid}) — stop the site first`);
		}
	}
	writeFileSync(lock, String(process.pid));
	const release = () => {
		try {
			if (Number(readFileSync(lock, "utf8")) === process.pid) rmSync(lock);
		} catch {
			/* already gone */
		}
	};
	process.once("exit", release);
	const { PGlite } = await import("@electric-sql/pglite");
	// PGlite's own start settings (version pinned in package.json) plus a small buffer cache: the site's
	// database is a few MB, and the default 128 MB is too much for a small server (the Render demo has 512 MB)
	const startParams = [
		...["--single", "-F", "-O", "-j", "-c", "search_path=public", "-c", "exit_on_error=false", "-c", "log_checkpoints=false"],
		...["-c", "max_worker_processes=0", "-c", "max_parallel_workers=0", "-c", "max_parallel_workers_per_gather=0", "-c", "io_method=sync"],
		...["-c", "max_parallel_maintenance_workers=0", "-c", "shared_buffers=16MB"],
	];
	// a new database folder: start from the empty one made when the Docker image was built. Creating it
	// here (initdb) needs about 650 MB for a moment — more than the Render demo's 512 MB; opening one ~190 MB
	const template = process.env.HR_PGLITE_TEMPLATE || fileURLToPath(new URL("../pglite-empty", import.meta.url));
	if (!existsSync(join(dir, "PG_VERSION")) && existsSync(join(template, "PG_VERSION"))) {
		if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir} is not empty but is not a database either — move it away first`);
		cpSync(template, dir, { recursive: true });
	}
	const db = await PGlite.create(dir, { parsers: PARSERS, startParams });
	return {
		kind: "pglite",
		broken: undefined,
		async query(sql, params = []) {
			const r = await db.query(sql, params);
			return { rows: r.rows ?? [], rowCount: r.affectedRows ?? 0 };
		},
		async exec(sql) {
			await db.exec(sql);
		},
		async close() {
			await db.close().catch(() => {});
			release();
		},
	};
}

const MARKER = "data.db.moved-to-postgresql.txt";
const quote = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Make the database ready: first-time import from data.db, then the patches in <patchesDir>/pg. */
export async function prepare(db, { dataDir = process.cwd(), patchesDir, log = console.log } = {}) {
	await db.exec("SELECT pg_advisory_lock(7270001)"); // two starts at once wait for each other
	try {
		const has = await db.query(`SELECT to_regclass('public._hr_meta') IS NOT NULL AS ok`);
		if (!has.rows[0]?.ok) await importFromSqlite(db, { dataDir, patchesDir, log });
		if (patchesDir) await applyPgPatches(db, join(patchesDir, "pg"), dataDir, log);
	} finally {
		await db.exec("SELECT pg_advisory_unlock(7270001)");
	}
}

async function importFromSqlite(db, { dataDir, patchesDir, log }) {
	const file = join(dataDir, "data.db");
	const marker = join(dataDir, MARKER);
	const any = await db.query(`SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public'`);
	if (any.rows[0].n > 0) {
		throw new Error("the PostgreSQL database already has tables but none of this site's — use an empty database for DATABASE_URL");
	}
	if (!existsSync(file)) throw new Error(`the database is empty and there is no ${file} to copy the content from`);
	if (existsSync(marker) && !process.env.HR_REIMPORT_SQLITE) {
		throw new Error(
			`the PostgreSQL database is empty, but the content was already moved from data.db on ${readFileSync(marker, "utf8").trim()}. ` +
				"Restore the PostgreSQL backup (data.db is older than what was in PostgreSQL). To copy data.db again anyway, set HR_REIMPORT_SQLITE=1 once.",
		);
	}
	const backup = join(dataDir, "data.db.before-postgresql");
	if (!existsSync(backup)) copyFileSync(file, backup);
	// the old patches first, so the copy has everything this version expects
	if (patchesDir) applySqlitePatches(file, patchesDir, dataDir, log);

	const src = new DatabaseSync(file, { readOnly: true });
	const master = src.prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'`).all();
	const virtual = master.filter((t) => t.type === "table" && /^\s*CREATE\s+VIRTUAL/i.test(t.sql ?? "")).map((t) => t.name);
	const skip = (name) => virtual.some((v) => name === v || (name.startsWith(`${v}_`) && /_(data|idx|content|docsize|config)$/.test(name)));
	const tables = master.filter((t) => t.type === "table" && !skip(t.name)).map((t) => t.name).sort();
	log(`database: copying ${tables.length} tables from data.db to ${db.kind === "pglite" ? "PostgreSQL (built in, pgdata/)" : "PostgreSQL"}`);

	await db.exec("BEGIN");
	try {
		let rowsTotal = 0;
		for (const t of tables) {
			const cols = src.prepare(`PRAGMA table_info(${quote(t)})`).all();
			const kinds = {};
			for (const c of cols) {
				kinds[c.name] = new Set(src.prepare(`SELECT DISTINCT typeof(${quote(c.name)}) AS k FROM ${quote(t)}`).all().map((r) => r.k));
			}
			const defs = cols.map((c) => {
				const type = pgType(c.type, kinds[c.name]);
				const dflt = pgDefault(c.dflt_value, type);
				return `${quote(c.name)} ${type}${c.notnull ? " NOT NULL" : ""}${dflt != null ? ` DEFAULT ${dflt}` : ""}`;
			});
			const pk = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk);
			if (pk.length) defs.push(`PRIMARY KEY (${pk.map((c) => quote(c.name)).join(", ")})`);
			await db.exec(`CREATE TABLE ${quote(t)} (${defs.join(", ")})`);

			const types = cols.map((c) => pgType(c.type, kinds[c.name]));
			const per = Math.max(1, Math.min(500, Math.floor(30000 / cols.length)));
			let batch = [];
			const flush = async () => {
				if (!batch.length) return;
				const params = [];
				const values = batch.map((row) => `(${row.map((v) => (params.push(v), `$${params.length}`)).join(", ")})`);
				await db.query(`INSERT INTO ${quote(t)} (${cols.map((c) => quote(c.name)).join(", ")}) VALUES ${values.join(", ")}`, params);
				batch = [];
			};
			let n = 0;
			for (const r of src.prepare(`SELECT * FROM ${quote(t)}`).iterate()) {
				batch.push(cols.map((c, i) => pgValue(r[c.name], types[i])));
				n++;
				if (batch.length >= per) await flush();
			}
			await flush();
			const copied = (await db.query(`SELECT count(*) AS n FROM ${quote(t)}`)).rows[0].n;
			if (copied !== n) throw new Error(`table ${t}: ${n} rows in data.db but ${copied} copied`);
			rowsTotal += n;
		}

		// indexes (unique ones keep the same rules as before); one that PostgreSQL cannot build is reported and left out
		for (const t of tables) {
			for (const ix of src.prepare(`PRAGMA index_list(${quote(t)})`).all()) {
				if (ix.origin === "pk") continue;
				const info = src.prepare(`PRAGMA index_xinfo(${quote(ix.name)})`).all().filter((c) => c.key);
				const row = master.find((m) => m.type === "index" && m.name === ix.name);
				let sql;
				if (row?.sql) {
					sql = row.sql.replace(/\bCOLLATE\s+NOCASE\b/gi, "").replace(/\bCREATE\s+(UNIQUE\s+)?INDEX\s+(IF\s+NOT\s+EXISTS\s+)?/i, (m, u) => `CREATE ${u ?? ""}INDEX `);
				} else if (!info.some((c) => c.cid < 0)) {
					sql = `CREATE ${ix.unique ? "UNIQUE " : ""}INDEX ${quote(ix.name.replace(/^sqlite_autoindex_/, `${t}_unique_`))} ON ${quote(t)} (${info
						.map((c) => quote(c.name) + (c.desc ? " DESC" : ""))
						.join(", ")})`;
				}
				if (!sql) {
					log(`database: index ${ix.name} not copied (expression)`);
					continue;
				}
				await db.exec("SAVEPOINT ix");
				try {
					await db.exec(sql);
					await db.exec("RELEASE SAVEPOINT ix");
				} catch (e) {
					await db.exec("ROLLBACK TO SAVEPOINT ix");
					log(`database: index ${ix.name} not copied (${e.message})`);
				}
			}
		}

		// foreign keys: enforced for new changes (NOT VALID = rows that were already there are not re-checked)
		for (const t of tables) {
			const fks = new Map();
			for (const f of src.prepare(`PRAGMA foreign_key_list(${quote(t)})`).all()) {
				const g = fks.get(f.id) ?? { table: f.table, from: [], to: [], del: f.on_delete, upd: f.on_update };
				g.from.push(f.from);
				g.to.push(f.to);
				fks.set(f.id, g);
			}
			for (const [id, g] of fks) {
				if (!tables.includes(g.table)) continue;
				let to = g.to;
				if (to.some((c) => c == null)) {
					to = src.prepare(`PRAGMA table_info(${quote(g.table)})`).all().filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
				}
				const act = (a) => (/^(CASCADE|SET NULL|SET DEFAULT|RESTRICT)$/i.test(a) ? a.toUpperCase() : "NO ACTION");
				await db.exec("SAVEPOINT fk");
				try {
					await db.exec(
						`ALTER TABLE ${quote(t)} ADD CONSTRAINT ${quote(`${t}_fk${id}`)} FOREIGN KEY (${g.from.map(quote).join(", ")}) REFERENCES ${quote(g.table)} (${to.map(quote).join(", ")}) ON DELETE ${act(g.del)} ON UPDATE ${act(g.upd)} NOT VALID`,
					);
					await db.exec("RELEASE SAVEPOINT fk");
				} catch (e) {
					await db.exec("ROLLBACK TO SAVEPOINT fk");
					log(`database: foreign key ${t} → ${g.table} not copied (${e.message})`);
				}
			}
		}

		await db.exec(`CREATE TABLE _hr_meta (key TEXT COLLATE "C" PRIMARY KEY, value TEXT COLLATE "C")`);
		const now = new Date().toISOString();
		await db.query(`INSERT INTO _hr_meta (key, value) VALUES ('imported_from_sqlite', $1), ('imported_rows', $2)`, [now, String(rowsTotal)]);
		await db.exec("COMMIT");
		src.close();
		writeFileSync(marker, `${now}\n`);
		log(`database: copied ${rowsTotal} rows in ${tables.length} tables; data.db is no longer used (left in place; the copy from before the move is data.db.before-postgresql)`);
	} catch (e) {
		await db.exec("ROLLBACK").catch(() => {});
		src.close();
		throw new Error(`copying data.db to PostgreSQL failed, nothing was changed: ${e.message}`);
	}
}

function pgType(declared, kinds) {
	const t = String(declared ?? "").toUpperCase();
	const has = (k) => kinds?.has(k);
	if (/BLOB/.test(t) || has("blob")) return "bytea";
	if (has("text")) return 'text COLLATE "C"';
	if (/INT/.test(t)) return has("real") ? "double precision" : "bigint";
	if (/REAL|FLOA|DOUB|NUMERIC|DECIMAL/.test(t)) return "double precision";
	return 'text COLLATE "C"'; // TEXT, JSON, VARCHAR, none: text that sorts exactly as before (byte order)
}

function pgDefault(d, type) {
	if (d == null) return null;
	let s = String(d).trim();
	while (/^\(.*\)$/s.test(s)) s = s.slice(1, -1).trim();
	if (/^datetime\(\s*'now'\s*\)$/i.test(s) || /^CURRENT_TIMESTAMP$/i.test(s)) return `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')`;
	if (/^strftime\(\s*'%Y-%m-%dT%H:%M:%fZ'\s*,\s*'now'\s*\)$/i.test(s)) return `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
	if (/^NULL$/i.test(s)) return null;
	if (/^-?\d+(\.\d+)?$/.test(s)) return type.startsWith("text") ? `'${s}'` : s;
	if (/^'([^']|'')*'$/.test(s)) return type === "bigint" || type === "double precision" ? (/^'-?\d+(\.\d+)?'$/.test(s) ? s.slice(1, -1) : null) : s;
	return null;
}

function pgValue(v, type) {
	if (v == null) return null;
	if (type === "bytea") return v instanceof Uint8Array ? Buffer.from(v) : Buffer.from(String(v));
	if (type.startsWith("text")) return String(v).replace(/\u0000/g, ""); // PostgreSQL text cannot hold NUL
	return typeof v === "bigint" ? v.toString() : v;
}

/** The SQLite patches (patches/*.sql) — used only on the old data.db, just before it is copied. */
export function applySqlitePatches(file, dir, dataDir, log = console.log) {
	const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];
	const db = new DatabaseSync(file);
	db.exec("PRAGMA busy_timeout = 10000");
	db.exec("CREATE TABLE IF NOT EXISTS _hr_patches (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
	const done = new Set(db.prepare("SELECT name FROM _hr_patches").all().map((r) => r.name));
	try {
		for (const f of files) {
			if (done.has(f)) continue;
			copyPatchUploads(dir, f, dataDir);
			db.exec("BEGIN");
			try {
				db.exec(readFileSync(join(dir, f), "utf8"));
				db.prepare("INSERT INTO _hr_patches (name, applied_at) VALUES (?, ?)").run(f, new Date().toISOString());
				db.exec("COMMIT");
				log(`apply-patches: applied ${f} (to data.db, before the move)`);
			} catch (e) {
				db.exec("ROLLBACK");
				throw new Error(`patch ${f} failed: ${e.message}`);
			}
		}
	} finally {
		db.close();
	}
}

/** Pictures that come with a patch: patches/uploads/<patch name>/ → ./uploads (never over an existing file). */
function copyPatchUploads(dir, f, dataDir) {
	const name = f.replace(/\.sql$/, "");
	// patches/pg/<name>.sql may keep its pictures in patches/pg/uploads/<name>/ or patches/uploads/<name>/
	const dirs = [join(dir, "uploads", name), ...(basename(dir) === "pg" ? [join(dir, "..", "uploads", name)] : [])];
	for (const src of dirs) {
		if (!existsSync(src)) continue;
		const to = join(dataDir, "uploads");
		mkdirSync(to, { recursive: true });
		for (const n of readdirSync(src)) if (!existsSync(join(to, n))) copyFileSync(join(src, n), join(to, n));
	}
}

/** The PostgreSQL patches (patches/pg/*.sql): each runs once, in name order, all or nothing. */
export async function applyPgPatches(db, dir, dataDir = process.cwd(), log = console.log) {
	await db.exec(`CREATE TABLE IF NOT EXISTS _hr_patches (name TEXT COLLATE "C" PRIMARY KEY, applied_at TEXT COLLATE "C" NOT NULL)`);
	const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sql")).sort() : [];
	const done = new Set((await db.query("SELECT name FROM _hr_patches")).rows.map((r) => r.name));
	let applied = 0;
	for (const f of files) {
		if (done.has(f)) continue;
		copyPatchUploads(dir, f, dataDir);
		await db.exec("BEGIN");
		try {
			await db.exec(readFileSync(join(dir, f), "utf8"));
			await db.query("INSERT INTO _hr_patches (name, applied_at) VALUES ($1, $2)", [f, new Date().toISOString()]);
			await db.exec("COMMIT");
			log(`apply-patches: applied ${f}`);
			applied++;
		} catch (e) {
			await db.exec("ROLLBACK").catch(() => {});
			throw new Error(`patch ${f} failed, nothing from it was kept: ${e.message}`);
		}
	}
	return applied;
}
