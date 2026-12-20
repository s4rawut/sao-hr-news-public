/**
 * Page-view statistics (หลังบ้าน → สถิติผู้เข้าชม, the footer counter, and "เข้าชม … คน" on คลังข้อมูล pages).
 *
 * Each public page sends one small request after it loads (Base.astro → /api/view). The browser gets a
 * random visitor id in a cookie (no personal data). Totals are kept per Bangkok day and per path in
 * _hr_page_views: views = times opened, visitors = people (the same person opening the same page again
 * on the same day counts once). Path "*" is the whole site (one person on many pages in a day = 1).
 * _hr_page_seen only remembers today's / yesterday's ids to avoid double counting and is pruned.
 * Tables come from patches/2569-11-30-r6-page-views.sql; every function here tolerates them missing.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { all, get, getDb, run } from "./cms/db";
import { PORTAL_PATH, stripBase } from "../utils/base";
import { bangkokParts } from "../utils/thai-date";

export const SITE = "*";
const MAX_PATHS_PER_VISITOR_DAY = 300;

export function bangkokDay(d = new Date()): string {
	const { year, month, day } = bangkokParts(d);
	return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** "/posts/abc/" or "/posts/%E0%B8..." → "/posts/abc" (decoded, no trailing slash, no query) */
export function normalizePath(raw: string): string | null {
	let p = String(raw ?? "").split(/[?#]/)[0];
	try {
		p = decodeURIComponent(p);
	} catch {
		/* keep as sent */
	}
	p = stripBase(p.normalize("NFC"));
	if (!p.startsWith("/") || p.length > 300 || /[\s<>"]/.test(p)) return null;
	if (p.length > 1) p = p.replace(/\/+$/, "");
	if (/^\/(admin|api|_emdash|files|_astro|fonts|images|vendor)(\/|$)/.test(p)) return null;
	return p || "/";
}

let ready: boolean | undefined;
function tablesReady(): boolean {
	if (ready) return true;
	try {
		ready = !!get(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_hr_page_views'`);
		if (ready) importOldCounter();
	} catch {
		ready = false;
	}
	return ready;
}

/**
 * The footer counter used to keep its daily totals in data/visits.json. Those days are copied once into
 * the "*" rows so the totals and the report continue from the old numbers.
 */
function importOldCounter() {
	try {
		if (get(`SELECT 1 FROM _hr_page_views WHERE path = ? LIMIT 1`, SITE)) return;
		const old = JSON.parse(readFileSync(resolve("./data/visits.json"), "utf8")) as { days?: Record<string, number> };
		const ins = getDb().prepare(`INSERT OR IGNORE INTO _hr_page_views (day, path, views, visitors) VALUES (?, ?, ?, ?)`);
		for (const [day, n] of Object.entries(old.days ?? {})) if (/^\d{4}-\d\d-\d\d$/.test(day) && n > 0) ins.run(day, SITE, n, n);
	} catch {
		/* no old file */
	}
}

let prunedDay = "";
export function recordView(rawPath: string, title: string | undefined, vid: string): boolean {
	if (!tablesReady()) return false;
	const path = normalizePath(rawPath);
	if (!path || !/^[A-Za-z0-9_-]{16,64}$/.test(vid)) return false;
	const day = bangkokDay();
	const db = getDb();
	try {
		db.exec("BEGIN IMMEDIATE");
		if (prunedDay !== day) {
			const y = bangkokDay(new Date(Date.now() - 36 * 3600 * 1000));
			run(`DELETE FROM _hr_page_seen WHERE day < ?`, y);
			prunedDay = day;
		}
		const used = get<{ n: number }>(`SELECT count(*) n FROM _hr_page_seen WHERE day = ? AND vid = ?`, day, vid)?.n ?? 0;
		if (used >= MAX_PATHS_PER_VISITOR_DAY) {
			db.exec("COMMIT");
			return false;
		}
		// the landing page has its own row and is left out of the สบท. site's totals
		for (const p of path === PORTAL_PATH ? [path] : [path, SITE]) {
			const isNew = Number(run(`INSERT OR IGNORE INTO _hr_page_seen (day, path, vid) VALUES (?, ?, ?)`, day, p, vid).changes) > 0;
			run(
				`INSERT INTO _hr_page_views (day, path, views, visitors) VALUES (?, ?, 1, ?)
				 ON CONFLICT (day, path) DO UPDATE SET views = views + 1, visitors = visitors + excluded.visitors`,
				day,
				p,
				isNew ? 1 : 0,
			);
		}
		const t = String(title ?? "").trim().slice(0, 200);
		if (t) {
			run(
				`INSERT INTO _hr_page_titles (path, title, updated_at) VALUES (?, ?, datetime('now'))
				 ON CONFLICT (path) DO UPDATE SET title = excluded.title, updated_at = excluded.updated_at`,
				path,
				t,
			);
		}
		db.exec("COMMIT");
		return true;
	} catch {
		try {
			db.exec("ROLLBACK");
		} catch {
			/* not in a transaction */
		}
		return false;
	}
}

/** Footer counter: people today, this month, all time (whole site). */
export function siteTotals(): { today: number; month: number; total: number } {
	if (!tablesReady()) return { today: 0, month: 0, total: 0 };
	const day = bangkokDay();
	const r = get<{ today: number; month: number; total: number }>(
		`SELECT coalesce(sum(CASE WHEN day = ? THEN visitors END), 0) today,
		        coalesce(sum(CASE WHEN substr(day, 1, 7) = ? THEN visitors END), 0) month,
		        coalesce(sum(visitors), 0) total
		 FROM _hr_page_views WHERE path = ?`,
		day,
		day.slice(0, 7),
		SITE,
	);
	return r ?? { today: 0, month: 0, total: 0 };
}

/** People / views of one page, all time (shown on คลังข้อมูล pages). */
export function pageTotals(path: string): { visitors: number; views: number } {
	if (!tablesReady()) return { visitors: 0, views: 0 };
	const p = normalizePath(path);
	if (!p) return { visitors: 0, views: 0 };
	return (
		get<{ visitors: number; views: number }>(
			`SELECT coalesce(sum(visitors), 0) visitors, coalesce(sum(views), 0) views FROM _hr_page_views WHERE path = ?`,
			p,
		) ?? { visitors: 0, views: 0 }
	);
}

/* ---------- report (admin) ---------- */

export type Period = "day" | "month" | "year";
export type SeriesRow = { key: string; visitors: number; views: number };
export type PageRow = { path: string; title: string; section: string; visitors: number; views: number };

/** Whole-site totals grouped by day / month / year between two days (inclusive). */
export function siteSeries(period: Period, from: string, to: string): SeriesRow[] {
	if (!tablesReady()) return [];
	const len = period === "day" ? 10 : period === "month" ? 7 : 4;
	return all<SeriesRow>(
		`SELECT substr(day, 1, ${len}) key, sum(visitors) visitors, sum(views) views
		 FROM _hr_page_views WHERE path = ? AND day BETWEEN ? AND ? GROUP BY key ORDER BY key`,
		SITE,
		from,
		to,
	);
}

/** Every page opened between two days, most visited first. */
export function pageRows(from: string, to: string): PageRow[] {
	if (!tablesReady()) return [];
	return all<{ path: string; title: string | null; visitors: number; views: number }>(
		`SELECT v.path, t.title, sum(v.visitors) visitors, sum(v.views) views
		 FROM _hr_page_views v LEFT JOIN _hr_page_titles t ON t.path = v.path
		 WHERE v.path <> ? AND v.day BETWEEN ? AND ?
		 GROUP BY v.path ORDER BY visitors DESC, views DESC`,
		SITE,
		from,
		to,
	).map((r) => ({ path: r.path, title: r.title || r.path, section: sectionOf(r.path), visitors: r.visitors, views: r.views }));
}

/** The menu / part of the site a path belongs to. */
const SECTIONS: [RegExp, string][] = [
	[/^\/hr-portal$/, "หน้าแรก HR SAO (หน้ารวม)"],
	[/^\/$/, "หน้าแรก"],
	[/^\/(posts|category|tag)(\/|$)/, "คลังข้อมูล"],
	[/^\/recruitments(\/|$)/, "ข่าวรับสมัครสอบ"],
	[/^\/forms(\/|$)/, "แบบฟอร์ม"],
	[/^\/calendar(\/|$)/, "ปฏิทินกิจกรรม"],
	[/^\/search(\/|$)/, "ค้นหา"],
];
export function sectionOf(path: string): string {
	for (const [re, label] of SECTIONS) if (re.test(path)) return label;
	return "หน้าเว็บ / เมนูอื่น ๆ";
}

/** Totals per section (menu) from page rows. */
export function sectionRows(pages: PageRow[]): { section: string; visitors: number; views: number; pages: number }[] {
	const m = new Map<string, { section: string; visitors: number; views: number; pages: number }>();
	for (const p of pages) {
		const s = m.get(p.section) ?? { section: p.section, visitors: 0, views: 0, pages: 0 };
		s.visitors += p.visitors;
		s.views += p.views;
		s.pages += 1;
		m.set(p.section, s);
	}
	return [...m.values()].sort((a, b) => b.visitors - a.visitors);
}

export function firstDay(): string | undefined {
	if (!tablesReady()) return undefined;
	return get<{ d: string | null }>(`SELECT min(day) d FROM _hr_page_views`)?.d ?? undefined;
}
