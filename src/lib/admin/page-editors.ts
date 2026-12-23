/**
 * "ผู้ดูแลหน้าเว็บย่อย" (ROLES.PAGE_EDITOR): people of another unit who fill in the pages an admin opened
 * for them on hr-sao.audit.go.th/… They see only those pages in admin (and the pages that share their menu),
 * can upload pictures and files, and publish. Assignments are in _hr_page_editors.
 */
import { all, get, run, tx } from "../cms/db";
import { ROLES, type AdminUser } from "./auth";

export const isPageEditor = (u: Pick<AdminUser, "role"> | undefined) => u?.role === ROLES.PAGE_EDITOR;

/** Pages this person may edit: the assigned ones and the pages using their menu (menu_from). */
export function editablePageIds(userId: string): string[] {
	try {
		return all<{ id: string }>(
			`SELECT p.id FROM ec_portal_pages p
			 WHERE p.deleted_at IS NULL AND (
			   p.id IN (SELECT page_id FROM _hr_page_editors WHERE user_id = ?)
			   OR p.menu_from IN (SELECT a.slug FROM ec_portal_pages a JOIN _hr_page_editors e ON e.page_id = a.id WHERE e.user_id = ?))`,
			userId,
			userId,
		).map((r) => r.id);
	} catch {
		return []; // patch not applied yet
	}
}

export const canEditPage = (userId: string, pageId: string) => editablePageIds(userId).includes(pageId);

/** Assigned pages of each user, for the users page. */
export function assignments(): Map<string, string[]> {
	const m = new Map<string, string[]>();
	try {
		for (const r of all<{ user_id: string; page_id: string }>(`SELECT user_id, page_id FROM _hr_page_editors`)) m.set(r.user_id, [...(m.get(r.user_id) ?? []), r.page_id]);
	} catch {
		/* patch not applied yet */
	}
	return m;
}

export function setAssignments(userId: string, pageIds: string[]) {
	tx(() => {
		run(`DELETE FROM _hr_page_editors WHERE user_id = ?`, userId);
		for (const id of new Set(pageIds)) if (get(`SELECT 1 FROM ec_portal_pages WHERE id = ?`, id)) run(`INSERT INTO _hr_page_editors (user_id, page_id) VALUES (?, ?)`, userId, id);
	});
}

/** Names of the people looking after a page (shown to admins on the page's edit screen). */
export function editorsOf(pageId: string, menuFrom: string | null): string[] {
	try {
		return all<{ name: string }>(
			`SELECT DISTINCT coalesce(nullif(u.name, ''), u.username) AS name FROM _hr_page_editors e JOIN users u ON u.id = e.user_id
			 WHERE u.disabled = 0 AND (e.page_id = ? OR e.page_id IN (SELECT id FROM ec_portal_pages WHERE slug = ?)) ORDER BY name`,
			pageId,
			menuFrom ?? "",
		).map((r) => r.name);
	} catch {
		return [];
	}
}

/** Admin addresses a page editor may open. */
export function pageEditorMayOpen(pathname: string, method: string, userId: string): boolean {
	if (/^\/admin\/(account|logout|login)\/?$/.test(pathname) || pathname === "/admin/c/portal_pages" || pathname === "/admin/c/portal_pages/") return true;
	if (pathname.startsWith("/admin/api/media")) return true; // picture / file picker and uploads
	const m = /^\/admin\/c\/portal_pages\/([^/]+)\/?$/.exec(pathname);
	return !!m && m[1] !== "new" && canEditPage(userId, m[1]) && (method === "GET" || method === "POST");
}
