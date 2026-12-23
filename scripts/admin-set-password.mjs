// Set (or reset) an admin's password from the server — for the first sign-in on a new server, or
// when every admin has forgotten their password. Run in the site's data folder (in the container:
// /data, the default working directory). Uses DATABASE_URL like the site; without it, the built-in
// database in ./pgdata (then stop the site first: only one program may open it).
//
//   node admin-set-password.mjs                         list accounts
//   node admin-set-password.mjs <username>              asks for the new password (not shown on screen)
//   node admin-set-password.mjs <username> --new-admin  creates the account as an admin, then asks
//
// The password is stored only as a scrypt hash in users.password_hash.
import { randomBytes, scryptSync } from "node:crypto";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { openBackend, prepare } from "./db-backend.mjs";

const [nameArg, flag] = process.argv.slice(2);
const fail = (msg) => {
	console.error(`admin-set-password: ${msg}`);
	process.exit(1);
};
let db;
try {
	db = await openBackend();
	await prepare(db, { patchesDir: join(dirname(fileURLToPath(import.meta.url)), "..", "patches") });
} catch (e) {
	fail(e.message);
}
const one = async (sql, ...params) => (await db.query(sql, params)).rows[0];

if (!nameArg) {
	const { rows } = await db.query(
		"SELECT username, name, role, disabled, password_hash IS NOT NULL AS has_pw FROM users WHERE email <> 'dev@emdash.local' ORDER BY role DESC, username",
	);
	console.log("Accounts (username):");
	for (const r of rows) console.log(`  ${r.username}  ${r.name ?? ""}  role=${r.role}${r.disabled ? " (disabled)" : ""}${r.has_pw ? "" : "  [no password yet]"}`);
	console.log("\nSet a password: node admin-set-password.mjs <username>   (add --new-admin to create a new admin account)");
	await db.close();
	process.exit(0);
}

const username = nameArg.trim().toLowerCase();
if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) fail("username: 3–32 characters, a–z 0–9 . _ -");
const user = await one("SELECT id FROM users WHERE username = $1", username);
if (!user && flag !== "--new-admin") fail(`no account ${username} — add --new-admin to create it`);

/** Read a line without echoing it. */
function askHidden(question) {
	return new Promise((resolve) => {
		const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
		const write = rl._writeToOutput?.bind(rl);
		rl._writeToOutput = (s) => (s.includes(question) || !write ? write?.(s) : write("*"));
		rl.question(question, (answer) => {
			rl.close();
			process.stdout.write("\n");
			resolve(answer);
		});
	});
}

const password = process.env.NEW_PASSWORD ?? (await askHidden("New password: "));
if (!process.env.NEW_PASSWORD && password !== (await askHidden("Again: "))) fail("the two passwords differ");
if (password.length < 8) fail("the password must be at least 8 characters");

const salt = randomBytes(16);
const digest = scryptSync(password.normalize("NFC"), salt, 64, { N: 16384, r: 8, p: 1 });
const hash = `scrypt$16384$8$1$${salt.toString("base64")}$${digest.toString("base64")}`;
const now = new Date().toISOString();
if (!user) {
	const id = Date.now().toString(36).toUpperCase().padStart(10, "0") + randomBytes(8).toString("hex").toUpperCase();
	await db.query(
		"INSERT INTO users (id, email, username, name, role, email_verified, created_at, updated_at, disabled, password_hash) VALUES ($1, $2, $3, NULL, 50, 0, $4, $5, 0, $6)",
		[id, `${username}@users.local`, username, now, now, hash],
	);
	console.log(`Created admin "${username}". Sign in at <site>/admin with this username and password.`);
} else {
	await db.query("UPDATE users SET password_hash = $1, disabled = 0, updated_at = $2 WHERE id = $3", [hash, now, user.id]);
	await db.query("DELETE FROM _hr_login_attempts WHERE key = $1", [`user:${username}`]);
	console.log(`Password set for "${username}". Sign in at <site>/admin with this username and password.`);
}
await db.close();
