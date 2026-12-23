/**
 * "ประวัติสถานะเอกสาร" of คลังข้อมูล posts (field status_history, a list edited in admin). Each row:
 * { date?: "YYYY-MM-DD", action: ใช้งาน | ยกเลิก | ยกเลิกบางส่วน | แก้ไขเพิ่มเติม | กลับมาใช้งาน, by?: post id, note? }.
 * A document page shows its own rows (newest first) and, the other way round, the rows of other
 * documents that name it in "ตามเอกสาร" — so linking once shows on both pages.
 */
import { all } from "../lib/cms/db";

export type HistoryRow = { date?: string | null; action?: string | null; by?: string | null; note?: string | null };
export type DocLink = { href: string; title: string; date?: string };
export type HistoryItem = { date?: string; action: string; tone: string; doc?: DocLink; note?: string };

const TONES: Record<string, string> = {
	ใช้งาน: "ok",
	กลับมาใช้งาน: "ok",
	ยกเลิก: "cancel",
	ยกเลิกบางส่วน: "partial",
	แก้ไขเพิ่มเติม: "edit",
};
export const toneOf = (action: string) => TONES[action] ?? "other";

type PostRow = { id: string; slug: string | null; title: string; doc_date: string | null; published_at: string | null; status_history?: string | null };
const link = (p: PostRow): DocLink => ({
	href: `/posts/${p.slug || p.id}`,
	title: p.title,
	date: (p.doc_date || p.published_at || undefined) ?? undefined,
});

const parse = (v: unknown): HistoryRow[] => {
	try {
		const a = typeof v === "string" ? JSON.parse(v) : v;
		return Array.isArray(a) ? (a as HistoryRow[]).filter((r) => r && typeof r === "object") : [];
	} catch {
		return [];
	}
};

/** Newest dated rows first; rows without a date keep the order they were entered, after the dated ones. */
function sortRows<T extends { date?: string }>(rows: T[]): T[] {
	return rows
		.map((r, i) => ({ r, i }))
		.sort((a, b) => {
			if (a.r.date && b.r.date) return b.r.date.localeCompare(a.r.date) || b.i - a.i;
			if (a.r.date) return -1;
			if (b.r.date) return 1;
			return b.i - a.i;
		})
		.map((x) => x.r);
}

/** This document's own history, with the linked documents resolved (unpublished / deleted ones are shown without a link). */
export function ownHistory(value: unknown): HistoryItem[] {
	const rows = parse(value).filter((r) => r.action);
	const ids = [...new Set(rows.map((r) => r.by).filter((x): x is string => typeof x === "string" && !!x))];
	const posts = new Map<string, PostRow>();
	if (ids.length) {
		for (const p of all<PostRow>(
			`SELECT id, slug, title, doc_date, published_at FROM ec_posts
			 WHERE id IN (${ids.map(() => "?").join(",")}) AND status = 'published' AND deleted_at IS NULL`,
			...ids,
		))
			posts.set(p.id, p);
	}
	return sortRows(
		rows.map((r) => ({
			date: typeof r.date === "string" && /^\d{4}-\d\d-\d\d/.test(r.date) ? r.date.slice(0, 10) : undefined,
			action: String(r.action),
			tone: toneOf(String(r.action)),
			doc: r.by && posts.get(r.by) ? link(posts.get(r.by)!) : undefined,
			note: typeof r.note === "string" && r.note.trim() ? r.note.trim() : undefined,
		})),
	);
}

/** Rows of other documents that name this one in "ตามเอกสาร" (this document cancelled / brought back … them). */
export function affectedBy(postId: string): HistoryItem[] {
	let rows: (PostRow & { j: string })[] = [];
	try {
		// documents whose history mentions this id, then the entries that point at it (ids are unique 26-letter codes)
		const found = all<PostRow & { status_history: string | null }>(
			`SELECT p.id, p.slug, p.title, p.doc_date, p.published_at, p.status_history
			 FROM ec_posts p WHERE p.status_history LIKE ? AND p.id <> ? AND p.status = 'published' AND p.deleted_at IS NULL`,
			`%${postId}%`,
			postId,
		);
		rows = found.flatMap(({ status_history, ...p }) => {
			let list: unknown;
			try {
				list = JSON.parse(status_history ?? "[]");
			} catch {
				return [];
			}
			return Array.isArray(list)
				? list.filter((e) => e && typeof e === "object" && (e as { by?: unknown }).by === postId).map((e) => ({ ...p, j: JSON.stringify(e) }))
				: [];
		});
	} catch {
		return []; // column not there yet (patch not applied)
	}
	return sortRows(
		rows.flatMap((p) => {
			const r = parse(`[${p.j}]`)[0];
			if (!r?.action) return [];
			return [{
				date: typeof r.date === "string" && /^\d{4}-\d\d-\d\d/.test(r.date) ? r.date.slice(0, 10) : undefined,
				action: String(r.action),
				tone: toneOf(String(r.action)),
				doc: link(p),
				note: typeof r.note === "string" && r.note.trim() ? r.note.trim() : undefined,
			}];
		}),
	);
}
