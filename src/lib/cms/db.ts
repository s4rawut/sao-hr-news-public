/**
 * The site's own database access (replaces EmDash): PostgreSQL, with the same tables EmDash created.
 * The statements run on a worker thread (scripts/db-worker.mjs → scripts/db-backend.mjs), so the calls
 * here stay simple and synchronous: get / all / run / tx, written with `?` placeholders.
 *
 *   DATABASE_URL set   → that PostgreSQL server (docker compose's "db" service, or IT's own server)
 *   DATABASE_URL empty → PostgreSQL built in (PGlite), stored in ./pgdata
 *
 * On the first start the content of ./data.db (the SQLite file the site used before) is copied in.
 * The app runs with its working directory at the data folder (the container's /data volume, or
 * the project folder locally), so ./uploads, ./data and ./pgdata are relative to process.cwd().
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { MessageChannel, receiveMessageOnPort, Worker, type MessagePort } from "node:worker_threads";
import { toPg } from "./sql-pg";

export const DATA_DIR = process.cwd();
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");

/** Where the app's own files are (scripts/, patches/): /app in the container, the project folder locally. */
function appDir(): string {
	const candidates = [process.env.HR_APP_DIR, process.argv[1] && path.resolve(path.dirname(process.argv[1]), "..", ".."), process.cwd()];
	for (const c of candidates) if (c && existsSync(path.join(c, "scripts", "db-worker.mjs"))) return c;
	throw new Error("scripts/db-worker.mjs not found — set HR_APP_DIR to the site's folder");
}

type Bridge = { worker: Worker; port: MessagePort; flag: Int32Array; depth: number };
type Answer = { rows: Row[]; rowCount: number; error?: { message: string; code?: string; detail?: string } };

// one worker per process, also across hot reloads in development (two would open the same files)
const g = globalThis as unknown as { __hrDb?: Bridge };

function bridge(): Bridge {
	if (g.__hrDb) return g.__hrDb;
	const dir = appDir();
	const flag = new Int32Array(new SharedArrayBuffer(4));
	const { port1, port2 } = new MessageChannel();
	const worker = new Worker(path.join(dir, "scripts", "db-worker.mjs"), {
		workerData: { flag: flag.buffer, port: port2, dataDir: DATA_DIR, patchesDir: path.join(dir, "patches") },
		transferList: [port2],
	});
	worker.unref();
	worker.on("error", (e: unknown) => console.error("database worker:", e));
	worker.on("exit", () => {
		if (g.__hrDb?.worker === worker) g.__hrDb = undefined;
	});
	g.__hrDb = { worker, port: port1, flag, depth: 0 };
	return g.__hrDb;
}

const translated = new Map<string, string>();
function pgSql(sql: string): string {
	let t = translated.get(sql);
	if (t === undefined) {
		t = toPg(sql);
		if (translated.size < 5000) translated.set(sql, t);
	}
	return t;
}

/** SQLite took 1/0 for true/false; keep accepting what the code passes. */
const param = (v: unknown) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);

function call(sql: string, params: unknown[]): Answer {
	const b = bridge();
	Atomics.store(b.flag, 0, 0);
	b.port.postMessage({ sql: pgSql(sql), params: params.map(param) });
	// the first call also opens the database (and on a new install copies data.db), which can take a while
	for (;;) {
		if (Atomics.wait(b.flag, 0, 0, 120_000) !== "timed-out") break;
		console.error("database: still waiting for an answer …");
	}
	const m = receiveMessageOnPort(b.port);
	if (!m) throw new Error("database: no answer");
	const a = m.message as Answer;
	if (a.error) {
		const err = new Error(a.error.message) as Error & { code?: string; detail?: string };
		err.code = a.error.code;
		err.detail = a.error.detail;
		throw err;
	}
	return a;
}

export type Row = Record<string, unknown>;

export function all<T = Row>(sql: string, ...params: unknown[]): T[] {
	return call(sql, params).rows as T[];
}

export function get<T = Row>(sql: string, ...params: unknown[]): T | undefined {
	return call(sql, params).rows[0] as T | undefined;
}

export function run(sql: string, ...params: unknown[]): { changes: number } {
	return { changes: call(sql, params).rowCount };
}

/** Run fn inside one transaction (all or nothing). A tx inside a tx becomes a savepoint. */
export function tx<T>(fn: () => T): T {
	const b = bridge();
	const name = `sp${b.depth}`;
	call(b.depth ? `SAVEPOINT ${name}` : "BEGIN", []);
	b.depth++;
	try {
		const result = fn();
		b.depth--;
		call(b.depth ? `RELEASE SAVEPOINT ${name}` : "COMMIT", []);
		return result;
	} catch (err) {
		b.depth--;
		call(b.depth ? `ROLLBACK TO SAVEPOINT ${name}` : "ROLLBACK", []);
		throw err;
	}
}

/** Table names come from the schema tables; only allow plain identifiers. */
export function ident(name: string): string {
	if (!/^[a-z_][a-z0-9_]*$/i.test(name)) throw new Error(`bad identifier: ${name}`);
	return `"${name}"`;
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** ULID (time-ordered id), the same id format EmDash used. */
export function ulid(now = Date.now()): string {
	let time = "";
	let t = now;
	for (let i = 0; i < 10; i++) {
		time = CROCKFORD[t % 32] + time;
		t = Math.floor(t / 32);
	}
	const bytes = randomBytes(16);
	let rand = "";
	for (let i = 0; i < 16; i++) rand += CROCKFORD[bytes[i] % 32];
	return time + rand;
}

export const nowIso = () => new Date().toISOString();

/**
 * Bumped on every admin write, so in-process caches (schema, menus …) know to reload.
 */
let version = 0;
export const dataVersion = () => version;
export const touch = () => {
	version++;
};
