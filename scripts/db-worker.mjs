// Runs the site's database calls on a worker thread so src/lib/cms/db.ts can offer the same simple
// synchronous calls (get / all / run / tx) it had with SQLite: the site's thread posts one statement,
// waits on a shared flag, and reads the answer. One connection, one statement at a time — the same
// order of events as before, so transactions behave exactly as they did.
import { workerData } from "node:worker_threads";
import { openBackend, prepare } from "./db-backend.mjs";

const { flag: sab, port, dataDir, patchesDir } = workerData;
const flag = new Int32Array(sab);
let db;
let opening;

async function connection() {
	if (db && !db.broken) return db;
	if (db?.broken) {
		await db.close();
		db = undefined;
	}
	opening ??= (async () => {
		const d = await openBackend({ dataDir });
		await prepare(d, { dataDir, patchesDir, log: (m) => console.log(m) });
		db = d;
	})().finally(() => (opening = undefined));
	await opening;
	return db;
}

port.on("message", async ({ sql, params }) => {
	let answer;
	try {
		const d = await connection();
		const r = await d.query(sql, params);
		answer = { rows: r.rows, rowCount: r.rowCount };
	} catch (e) {
		answer = { error: { message: e?.message ?? String(e), code: e?.code, detail: e?.detail } };
		if (process.env.HR_SQL_DEBUG) console.error("database error:", answer.error.message, "\n  SQL:", sql, "\n  params:", JSON.stringify(params).slice(0, 500));
	}
	port.postMessage(answer);
	Atomics.store(flag, 0, 1);
	Atomics.notify(flag, 0);
});
