import { AsyncLocalStorage } from "node:async_hooks";
import type { APIContext, MiddlewareNext } from "astro";
import { defineMiddleware } from "astro:middleware";
import { MEDIA_PREFIX, serveUpload, serveWpUpload, WP_UPLOADS_PREFIX, wpUploadPath } from "./lib/cms/media";
import { currentUser } from "./lib/admin/auth";
import { checkGate, GATE_COOKIE, GATE_PATH, gateOn, gatePage, hasPass, PASS_MAX_AGE, passCookie, safeNext, type GateConfig } from "./lib/site-gate";
import { isPageEditor, pageEditorMayOpen } from "./lib/admin/page-editors";
import { DOMAIN, isPortalPage } from "./utils/portal";
import { BASE, BASE_HEADER, DOMAIN_ROOT, hasBase, PORTAL_PATH, rebaseHtml, SITE_HOST, stripBase, withBase } from "./utils/base";

/** /admin pages anyone may open (sign-in). */
const PUBLIC_ADMIN = [/^\/admin\/login\/?$/, /^\/admin\/api\/demo-login$/];

const decode = (s: string) => {
	try {
		return decodeURIComponent(s);
	} catch {
		return s;
	}
};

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

/** Tells utils/base.ts whether the current request is for the สบท. site's own domain. */
const siteHost: AsyncLocalStorage<boolean> = ((globalThis as { __hrSiteHost?: AsyncLocalStorage<boolean> }).__hrSiteHost ??= new AsyncLocalStorage<boolean>());

export const onRequest = defineMiddleware(async (context, next) => {
	const { pathname } = context.url;
	if (pathname === "/healthz") return new Response("ok", { headers: { "cache-control": "no-store" } }); // for the host's health check
	// password page in front of the whole site, when it is switched on (lib/site-gate.ts; set in the database)
	const gate = gateOn();
	if (gate) {
		const blocked = await gateRequest(context, gate);
		if (blocked) return blocked;
	}
	// files of the old WordPress keep their addresses; until IT has copied them (or on a test copy)
	// they are fetched from hr-sao.audit.go.th itself
	if (pathname.startsWith(WP_UPLOADS_PREFIX) && ["GET", "HEAD"].includes(context.request.method)) {
		if (wpUploadPath(pathname) || context.url.hostname === DOMAIN) return serveWpUpload(pathname, context.request);
		return new Response(null, { status: 302, headers: { Location: `https://${DOMAIN}${pathname}${context.url.search}` } });
	}
	const onSite = context.request.headers.get(BASE_HEADER) === "site";
	return siteHost.run(onSite, () => (onSite ? siteRequest(context, next) : sharedRequest(context, next)));
});

/** Returns the password page / a redirect to it, or nothing when the visitor may go on. */
async function gateRequest(context: APIContext, gate: GateConfig): Promise<Response | undefined> {
	const { pathname, search } = context.url;
	const secure = context.url.protocol === "https:";
	if (pathname === GATE_PATH || pathname.endsWith(GATE_PATH)) {
		if (context.request.method !== "POST") return gatePage(safeNext(context.url.searchParams.get("next")));
		const form = await context.request.formData().catch(() => new FormData());
		const username = String(form.get("username") ?? "");
		const nextUrl = safeNext(form.get("next"));
		const who = context.request.headers.get("x-forwarded-for")?.split(",")[0].trim() || (() => {
			try {
				return context.clientAddress;
			} catch {
				return "unknown";
			}
		})();
		const error = checkGate(gate, username, String(form.get("password") ?? ""), who);
		if (error) return gatePage(nextUrl, error, username);
		const cookie = `${GATE_COOKIE}=${passCookie(gate)}; Path=/; Max-Age=${PASS_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
		return new Response(null, { status: 303, headers: { Location: nextUrl, "Set-Cookie": cookie, "cache-control": "no-store" } });
	}
	if (hasPass(context.cookies.get(GATE_COOKIE)?.value, gate)) return undefined;
	// requests the public-origin hook stripped of /hrmsao go back there after signing in
	const inBase = context.request.headers.get(BASE_HEADER);
	const back = (inBase && inBase !== "site" ? BASE : "") + pathname + search;
	const isGet = context.request.method === "GET" || context.request.method === "HEAD";
	if (!isGet || /^\/(_|api\/|files\/)/.test(pathname)) return new Response("กรุณาเข้าสู่เว็บไซต์ก่อน", { status: 401, headers: { "cache-control": "no-store" } });
	return new Response(null, { status: 302, headers: { Location: `${GATE_PATH}?next=${encodeURIComponent(back)}`, "cache-control": "no-store" } });
}

/** dev-hr-sao.audit.go.th: the สบท. site at plain paths, as it has always been; /hr-portal/ previews the landing page. */
const siteRequest = async (context: APIContext, next: MiddlewareNext): Promise<Response> => {
	const { pathname, search } = context.url;
	if (hasBase(pathname)) return new Response(null, { status: 302, headers: { Location: stripBase(pathname) + search } });
	return rebase(await site(context, next));
};

const sharedRequest = async (context: APIContext, next: MiddlewareNext): Promise<Response> => {
	const { pathname, search } = context.url;
	const inBase = context.request.headers.get(BASE_HEADER);
	const isGet = context.request.method === "GET" || context.request.method === "HEAD";
	// the domain's own "/" is the HR SAO landing page, and /committee-home/, /activity/x/ … are its portal_pages
	const slug = /^\/([^_].*?)\/?$/.exec(pathname)?.[1];
	const isPage = !inBase && !!slug && isPortalPage(decode(slug));
	if (isPage && isGet && !pathname.endsWith("/")) return new Response(null, { status: 302, headers: { Location: `${pathname}/${search}` } });
	if (!inBase && (pathname === "/" || isPage) && isGet) {
		const res = await rebase(await next(isPage ? `${PORTAL_PATH}/${slug}` : PORTAL_PATH));
		if (process.env.DEMO_MODE === "1") res.headers.set("X-Robots-Tag", "noindex, nofollow");
		return res;
	}
	// on the domain shared with WordPress, anything else belongs to WordPress: a plain 404 lets the
	// reverse proxy hand the request over (DEPLOY-IT.md), so new pages here need no proxy change
	if (!inBase && context.url.hostname === DOMAIN && !pathname.startsWith(MEDIA_PREFIX) && pathname !== "/") {
		return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });
	}
	// addresses from before the site moved under /hrmsao (uploaded files are served at both)
	if (!inBase && !pathname.startsWith(BASE + "/") && !pathname.startsWith(MEDIA_PREFIX)) {
		return new Response(null, { status: isGet ? 302 : 307, headers: { Location: BASE + pathname + search } });
	}
	if (inBase === "bare" && isGet && context.url.hostname !== DOMAIN) return new Response(null, { status: 302, headers: { Location: `${BASE}/${search}` } });
	if (pathname === PORTAL_PATH || pathname.startsWith(`${PORTAL_PATH}/`)) {
		const rest = pathname.slice(PORTAL_PATH.length).replace(/^\/+|\/+$/g, "");
		return rebase(context.redirect(DOMAIN_ROOT + (rest ? `${rest}/` : ""), 302));
	}
	// on the domain shared with WordPress /hrmsao/ only carries files for the landing pages;
	// the สบท. site itself (and the admin) has its own domain
	if (inBase && isGet && context.url.hostname === DOMAIN && !/^\/(_|api\/)/.test(pathname)) {
		return new Response(null, { status: 302, headers: { Location: `https://${SITE_HOST}${pathname}${search}` } });
	}
	return rebase(await site(context, next));
};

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
		// people looking after a few pages only see those pages
		if (user && isPageEditor(user) && !pageEditorMayOpen(pathname, context.request.method, user.id)) {
			if (pathname.startsWith("/admin/api/")) return new Response(JSON.stringify({ error: "ไม่มีสิทธิ์" }), { status: 403, headers: { "Content-Type": "application/json" } });
			return context.redirect("/admin/c/portal_pages", 302);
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
