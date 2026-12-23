/**
 * "ใส่รหัสก่อนเข้าชมเว็บไซต์": a password page in front of the whole site (pages, admin, files).
 *
 * Everything is in the database, nothing in the code: options row `hr:site_gate` =
 *   { "mode": "off" | "demo" | "all", "username": "…", "hash": "scrypt$…" }
 *   off  = no password page
 *   demo = only on a test copy (DEMO_MODE=1, e.g. Render) — IT's real site stays open
 *   all  = on every server
 * Admins change it in ตั้งค่าเว็บไซต์. A visitor who signs in gets a signed cookie (30 days) that
 * stops working when the password is changed.
 */
import { timingSafeEqual } from "node:crypto";
import { dataVersion, get, nowIso, run } from "./cms/db";
import { passwordStamp, sign, verifyPassword } from "./admin/auth";
import { isDemo } from "./admin/demo";

export const GATE_PATH = "/__gate";
export const GATE_COOKIE = "hr_gate";
const DAYS = 30;
const MAX_FAILURES = 10;
const LOCK_MINUTES = 15;

export type GateMode = "off" | "demo" | "all";
export type GateConfig = { mode: GateMode; username: string; hash: string };

let cache: { at: number; version: number; value: GateConfig | null } | undefined;

export function gateConfig(): GateConfig | null {
	if (cache && cache.version === dataVersion() && Date.now() - cache.at < 10_000) return cache.value;
	let value: GateConfig | null = null;
	try {
		const row = get<{ value: string }>(`SELECT value FROM options WHERE name = 'hr:site_gate'`);
		const v = row ? (JSON.parse(row.value) as Partial<GateConfig>) : null;
		if (v && typeof v.username === "string" && typeof v.hash === "string") {
			value = { mode: v.mode === "all" || v.mode === "demo" ? v.mode : "off", username: v.username, hash: v.hash };
		}
	} catch {
		value = null; // no row / broken value: no password page
	}
	cache = { at: Date.now(), version: dataVersion(), value };
	return value;
}

export function saveGateConfig(c: GateConfig) {
	run(`INSERT INTO options (name, value) VALUES ('hr:site_gate', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value`, JSON.stringify(c));
	cache = undefined;
}

/** Is the password page on for this server? */
export function gateOn(): GateConfig | null {
	const c = gateConfig();
	if (!c || !c.hash) return null;
	return c.mode === "all" || (c.mode === "demo" && isDemo()) ? c : null;
}

const payload = (c: GateConfig, exp: number) => `gate.${exp}.${passwordStamp(c.username + "\n" + c.hash)}`;

export function hasPass(cookie: string | undefined, c: GateConfig): boolean {
	if (!cookie) return false;
	const [exp, mac] = cookie.split(".");
	if (!exp || !mac || Number(exp) < Date.now()) return false;
	const expected = sign(payload(c, Number(exp)));
	return mac.length === expected.length && timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

export function passCookie(c: GateConfig): string {
	const exp = Date.now() + DAYS * 86_400_000;
	return `${exp}.${sign(payload(c, exp))}`;
}
export const PASS_MAX_AGE = DAYS * 86_400;

/** Check a sign-in; too many wrong tries from one address lock it for a while. */
export function checkGate(c: GateConfig, username: string, password: string, who: string): string | null {
	const key = `gate:${who}`.slice(0, 120);
	const a = get<{ failures: number; locked_until: string | null }>(`SELECT failures, locked_until FROM _hr_login_attempts WHERE key = ?`, key);
	if (a?.locked_until && Date.parse(a.locked_until) > Date.now()) return `ใส่รหัสผิดหลายครั้ง ลองใหม่ใน ${Math.ceil((Date.parse(a.locked_until) - Date.now()) / 60_000)} นาที`;
	const ok = verifyPassword(password, c.hash) && username.trim().toLowerCase() === c.username.trim().toLowerCase();
	if (ok) {
		run(`DELETE FROM _hr_login_attempts WHERE key = ?`, key);
		return null;
	}
	const failures = (a?.failures ?? 0) + 1;
	const locked = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000).toISOString() : null;
	run(
		`INSERT INTO _hr_login_attempts (key, failures, locked_until, updated_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
		key,
		locked ? 0 : failures,
		locked,
		nowIso(),
	);
	return locked ? `ใส่รหัสผิด ${MAX_FAILURES} ครั้ง ล็อกชั่วคราว ${LOCK_MINUTES} นาที` : "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/** The password page (self-contained: no site files are reachable before signing in). */
export function gatePage(next: string, error?: string, username = ""): Response {
	const html = `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>เข้าสู่เว็บไซต์ | HR SAO</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font-family:"K2D","Sarabun","Noto Sans Thai",system-ui,sans-serif;background:linear-gradient(135deg,#0d6379,#14879f 55%,#e9f6f8);color:#17323a}
main{width:min(400px,100%);background:#fff;border-radius:18px;padding:32px 28px;box-shadow:0 20px 50px rgb(0 0 0/22%)}
h1{margin:0 0 4px;font-size:1.35rem;color:#0d6379}p{margin:0 0 20px;color:#4b6168;font-size:.95rem;line-height:1.6}
label{display:block;font-weight:600;margin:14px 0 6px}input{width:100%;font:inherit;padding:11px 13px;border:1px solid #b9cfd4;border-radius:10px}
input:focus{outline:3px solid #9fd8e3;border-color:#0d6379}button{width:100%;margin-top:22px;font:inherit;font-weight:700;padding:12px;border:0;border-radius:10px;background:#0d6379;color:#fff;cursor:pointer}
button:hover{background:#0a4f61}.err{background:#fdecec;color:#a11d1d;border-radius:10px;padding:10px 12px;margin-bottom:6px;font-size:.92rem}
</style></head><body><main>
<h1>HR SAO WEBSITE</h1><p>เว็บไซต์นี้เปิดให้เฉพาะผู้ที่ได้รับรหัส กรุณาใส่ชื่อผู้ใช้และรหัสผ่าน</p>
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ""}
<form method="post" action="${GATE_PATH}"><input type="hidden" name="next" value="${esc(next)}">
<label for="u">ชื่อผู้ใช้</label><input id="u" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${esc(username)}" ${username ? "" : "autofocus"}>
<label for="p">รหัสผ่าน</label><input id="p" name="password" type="password" autocomplete="current-password" required ${username ? "autofocus" : ""}>
<button type="submit">เข้าสู่เว็บไซต์</button></form></main></body></html>`;
	return new Response(html, {
		status: error ? 401 : 200,
		headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" },
	});
}

/** Only addresses on this site may be returned to after signing in. */
export const safeNext = (n: unknown) => {
	const s = typeof n === "string" ? n : "";
	return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") && !s.includes(GATE_PATH) ? s : "/";
};
