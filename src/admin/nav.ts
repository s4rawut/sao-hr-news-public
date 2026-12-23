/** Sidebar groups of the admin and friendlier names for a few collections. */
import { listCollectionDefs, type CollectionDef } from "../lib/cms/schema";

export const LABEL_OVERRIDES: Record<string, string> = {
	posts: "คลังข้อมูล",
	pages: "หน้าเว็บ",
};

export const collectionLabel = (c: Pick<CollectionDef, "slug" | "label">) => LABEL_OVERRIDES[c.slug] ?? c.label;

/** Icon per collection in the sidebar (names from AdminIcon.astro); others get "file". */
const ITEM_ICONS: Record<string, string> = {
	site_info: "info",
	posts: "news",
	recruitments: "megaphone",
	recruit_statuses: "flag",
	events: "calendar",
	event_types: "palette",
	performance: "chart",
	quick_links: "link",
	entry_banners: "layout",
	pages: "doc",
	forms: "folder",
	infographics: "image",
	about_tabs: "book",
	structure_tabs: "sitemap",
	directors: "users",
	executives: "user",
	org_units: "sitemap",
	staff_groups: "users",
	seat_plans: "phone",
	sao_offices: "building",
	audit_orders: "briefcase",
	audit_offices: "building",
	portal_info: "info",
	portal_units: "building",
	portal_executives: "user",
	portal_banners: "layout",
	portal_pages: "doc",
};
const itemIcon = (slug: string) => ITEM_ICONS[slug] ?? "file";

const GROUP_ICONS: Record<string, string> = {
	"หน้าแรก HR SAO (หน้ารวม)": "home",
	"หน้าแรกและข่าว": "news",
	"หน้าเว็บและเอกสาร": "doc",
	"เกี่ยวกับเรา / โครงสร้าง": "sitemap",
	"หน่วยรับตรวจ": "briefcase",
};

const GROUPS: { label: string; slugs: string[] }[] = [
	{ label: "หน้าแรก HR SAO (หน้ารวม)", slugs: ["portal_info", "portal_units", "portal_executives", "portal_banners", "portal_pages"] },
	{ label: "หน้าแรกและข่าว", slugs: ["site_info", "posts", "recruitments", "recruit_statuses", "events", "event_types", "quick_links", "entry_banners"] },
	{ label: "หน้าเว็บและเอกสาร", slugs: ["pages", "forms", "infographics"] },
	{ label: "เกี่ยวกับเรา / โครงสร้าง", slugs: ["about_tabs", "structure_tabs", "directors", "executives", "org_units", "staff_groups", "seat_plans", "sao_offices"] },
	{ label: "หน่วยรับตรวจ", slugs: ["audit_orders", "audit_offices"] },
];

export function navGroups() {
	const defs = listCollectionDefs().filter((c) => !c.hidden);
	const used = new Set<string>();
	const groups = GROUPS.map((g) => ({
		label: g.label,
		icon: GROUP_ICONS[g.label] ?? "folder",
		items: g.slugs
			.map((s) => defs.find((d) => d.slug === s))
			.filter((d): d is CollectionDef => !!d)
			.map((d) => {
				used.add(d.slug);
				return { slug: d.slug, label: collectionLabel(d), icon: itemIcon(d.slug) };
			}),
	})).filter((g) => g.items.length);
	const rest = defs.filter((d) => !used.has(d.slug));
	if (rest.length)
		groups.push({ label: "อื่น ๆ", icon: "grid", items: rest.map((d) => ({ slug: d.slug, label: collectionLabel(d), icon: itemIcon(d.slug) })) });
	return groups;
}

/** Collections with exactly one entry meant to exist (site settings style). */
export const SINGLETONS = new Set(["site_info", "portal_info"]);
