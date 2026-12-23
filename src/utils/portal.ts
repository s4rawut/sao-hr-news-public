/** Data shared by the pages at the domain's own root: "/" and portal_pages such as /committee-home/. */
import { getEmDashCollection } from "../lib/cms";
import { get } from "../lib/cms/db";
import { DOMAIN_ROOT } from "./base";
import { embedSrc } from "../lib/cms/portable-text";

/** Pages not made here are WordPress on this same domain; its address is typed in full in admin. */
export const DOMAIN = "hr-sao.audit.go.th";

type Entry = Record<string, any>;

export async function portalList(name: string): Promise<Entry[]> {
	const { entries } = await getEmDashCollection(name, { limit: 500 });
	return entries.map((e) => e.data as Entry).sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
}

export const lines = (t: unknown) => String(t ?? "").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

/** Rows gathered under the same name, in the order the names first appear. */
export function groupBy<T>(rows: T[], name: (row: T, i: number) => string): [string, T[]][] {
	const groups = new Map<string, T[]>();
	rows.forEach((r, i) => groups.set(name(r, i), [...(groups.get(name(r, i)) ?? []), r]));
	return [...groups];
}

/** The parts a portal page can have (also the choices of section_order in admin) and the field each one shows. */
const PARTS: [string, string][] = [
	["แบนเนอร์เลื่อน", "slides"],
	["เนื้อหา", "content"],
	["รูปพร้อมลิงก์", "cards"],
	["บุคลากร", "people"],
	["อินโฟกราฟิก", "images"],
	["เอกสาร", "documents"],
	["กิจกรรม", "activities"],
	["ปฏิทิน / สื่อจากเว็บอื่น", "embeds"],
];

/** The filled parts of a page: first as arranged in section_order, then any part not listed there. */
export function pageParts(page: Entry): { part: string; heading: string }[] {
	const filled = PARTS.filter(([, field]) => Array.isArray(page[field]) && page[field].length > 0).map(([part]) => part);
	const order = (Array.isArray(page.section_order) ? (page.section_order as Entry[]) : []).filter((o, i, all) => filled.includes(o.part) && all.findIndex((x) => x.part === o.part) === i);
	return [...order.map((o) => ({ part: o.part as string, heading: (o.heading as string) || "" })), ...filled.filter((p) => !order.some((o) => o.part === p)).map((part) => ({ part, heading: "" }))];
}

/** Something to show in a frame: a web address, or the whole <iframe …> code copied from Google Calendar, Canva … */
export const embedUrl = (typed: unknown): string | null => embedSrc(typed) ?? null;

/** "PDF", "PNG" … from a file name or address; "" for a web page. */
export const fileKind = (name: unknown) => (/\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|webp|gif|zip)(?:[?#]|$)/i.exec(String(name ?? ""))?.[1] ?? "").toUpperCase();

/** Is there a published page at "/<slug>/"? The slug may have several parts ("activity/x"). */
export function isPortalPage(slug: string): boolean {
	try {
		return !!get(`SELECT 1 FROM ec_portal_pages WHERE slug = ? AND status = 'published' AND deleted_at IS NULL`, slug.normalize("NFC").replace(/^\/+|\/+$/g, ""));
	} catch {
		return false; // patch not applied yet
	}
}

/** "/activity/กิจกรรม-1/" for the slug "activity/กิจกรรม-1". */
export const pagePath = (slug: string) => `/${slug.split("/").map(encodeURIComponent).join("/")}/`;

/** A page whose menu others share; may be unpublished (e.g. a page that only holds a menu). */
export function menuPage(slug: string): Entry | undefined {
	try {
		const row = get<Entry>(`SELECT title, tabs FROM ec_portal_pages WHERE slug = ? AND deleted_at IS NULL`, slug.normalize("NFC"));
		if (row) row.tabs = JSON.parse(row.tabs || "[]");
		return row;
	} catch {
		return undefined;
	}
}

/** Links inside rich text that point at pages of this domain become links on the domain being viewed. */
export const portalHtml = (html: string) =>
	html.replace(/(<a\s[^>]*href=")(https?:\/\/hr-sao\.audit\.go\.th\/[^"]*)"/g, (_m, a, url) => `${a}${portalLink(url.replace(/&amp;/g, "&")).replace(/&/g, "&amp;")}"`);

/**
 * A link typed in admin. "https://hr-sao.audit.go.th/committee-home/" becomes a link on the domain being
 * viewed when that page is made here (so it also works on a test address); WordPress pages stay as typed.
 */
export function portalLink(url: string): string {
	const u = url.trim();
	if (!URL.canParse(u)) return u;
	const { hostname, pathname, search, hash } = new URL(u);
	if (hostname !== DOMAIN) return u;
	let slug = pathname.replace(/^\/+|\/+$/g, "");
	try {
		slug = decodeURIComponent(slug);
	} catch {
		/* keep as typed */
	}
	return slug === "" || isPortalPage(slug) ? DOMAIN_ROOT + pathname.slice(1) + search + hash : u;
}

export async function portalData() {
	const [[info = {}], units] = await Promise.all([portalList("portal_info"), portalList("portal_units")]);
	return { info, units, link: portalLink };
}
