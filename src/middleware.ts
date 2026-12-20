import type { APIContext, MiddlewareNext } from "astro";
import { defineMiddleware } from "astro:middleware";
import { MEDIA_PREFIX, serveUpload } from "./lib/cms/media";
import { currentUser } from "./lib/admin/auth";
import { BASE, BASE_HEADER, DOMAIN_ROOT, PORTAL_PATH, rebaseHtml, withBase } from "./utils/base";

/** /admin pages anyone may open (sign-in). */
const PUBLIC_ADMIN = [/^\/admin\/login\/?$/, /^\/admin\/api\/demo-login$/];

/** Puts /hrmsao back on the links of a page and on redirects (see utils/base.ts). */
async function rebase(res: Response): Promise<Response> {
	const headers = new Headers(res.headers);
	const location = headers.get("location");
	if (location) headers.set("location", withBase(location));
	const isHtml = headers.get("content-type")?.includes("text/html");
	if (!location && !isHtml) return res;
	if (isHtml) headers.delete("content-length");
	const body = isHtml && res.body ? rebaseHtml(await res.text()) : res.body;
	return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

export const onRequest = defineMiddleware(async (context, next) => {
	const { pathname, search } = context.url;
	const inBase = context.request.headers.get(BASE_HEADER);
	const isGet = context.request.method === "GET" || context.request.method === "HEAD";
	// the domain's own "/" is the HR SAO landing page
	if (!inBase && pathname === "/" && isGet) {
		const res = await rebase(await next(PORTAL_PATH));
		if (process.env.DEMO_MODE === "1") res.headers.set("X-Robots-Tag", "noindex, nofollow");
		return res;
	}
	// addresses from before the site moved under /hrmsao (uploaded files are served at both)
	if (!inBase && !pathname.startsWith(BASE + "/") && !pathname.startsWith(MEDIA_PREFIX)) {
		return new Response(null, { status: isGet ? 302 : 307, headers: { Location: BASE + pathname + search } });
	}
	if (inBase === "bare" && isGet) return new Response(null, { status: 302, headers: { Location: `${BASE}/${search}` } });
	if (pathname === PORTAL_PATH) return rebase(context.redirect(DOMAIN_ROOT, 302));
	return rebase(await site(context, next));
});

const site = async (context: APIContext, next: MiddlewareNext): Promise<Response> => {
	const { pathname } = context.url;

	// Uploaded files keep their old address (/_emdash/api/media/file/<key>), which is saved inside
	// content. Astro does not route folders starting with "_", so they are served here.
	if (pathname.startsWith(MEDIA_PREFIX) && (context.request.method === "GET" || context.request.method === "HEAD")) {
		return serveUpload(decodeURIComponent(pathname.slice(MEDIA_PREFIX.length)), context.request);
	}

	// old EmDash admin addresses → the new admin
	if (pathname === "/_emdash/admin" || pathname.startsWith("/_emdash/admin/")) {
		return context.redirect("/admin", 302);
	}
	if (pathname.startsWith("/_emdash/api/auth/")) return context.redirect("/admin/login", 302);

	if (pathname === "/admin" || pathname.startsWith("/admin/")) {
		const user = currentUser(context.cookies);
		if (user) context.locals.user = user;
		if (!user && !PUBLIC_ADMIN.some((re) => re.test(pathname))) {
			if (pathname.startsWith("/admin/api/")) {
				return new Response(JSON.stringify({ error: "กรุณาเข้าสู่ระบบ" }), { status: 401, headers: { "Content-Type": "application/json" } });
			}
			return context.redirect(`/admin/login?next=${encodeURIComponent(pathname + context.url.search)}`, 302);
		}
		const res = await next();
		res.headers.set("Cache-Control", "no-store");
		res.headers.set("X-Robots-Tag", "noindex, nofollow");
		res.headers.set("X-Frame-Options", "SAMEORIGIN");
		return res;
	}
	const res = await next();
	if (process.env.DEMO_MODE === "1") res.headers.set("X-Robots-Tag", "noindex, nofollow");
	return res;
};
