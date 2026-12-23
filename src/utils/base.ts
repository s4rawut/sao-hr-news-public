/**
 * Address of the สบท. site. It has its own domain, dev-hr-sao.audit.go.th (SITE_HOST), where every page is
 * at its plain path ("/posts/x"). On every other domain "/" is the HR SAO landing page (src/pages/hr-portal/)
 * and this app's own files and pages are under /hrmsao/…, because hr-sao.audit.go.th is shared with WordPress.
 *
 * Pages, menus and saved content always write plain site paths ("/posts/x", "/admin/…"):
 *  - scripts/public-origin.mjs takes /hrmsao off each incoming address (and marks the request)
 *  - src/middleware.ts puts it back on links in the HTML and on redirects
 * Only browser scripts, cookies and full (https://…) addresses have to call withBase() / cookiePath().
 * BASE and SITE_HOST are repeated in scripts/public-origin.mjs.
 */
export const BASE = "/hrmsao";
/** Domain of the สบท. site, without the prefix. The landing page can be previewed there at /hr-portal/. */
export const SITE_HOST = "dev-hr-sao.audit.go.th";
/** Set by scripts/public-origin.mjs: "1", "bare" for the address without a trailing slash, "site" on SITE_HOST. */
export const BASE_HEADER = "x-hr-base";
/** The landing page: shown at "/", and its path in the statistics. */
export const PORTAL_PATH = "/hr-portal";
/** Write this instead of "/" in an href or a redirect to reach the landing page and its pages. */
export const DOMAIN_ROOT = "root:/";

/** Server: middleware runs each request inside this store, holding true on SITE_HOST. */
type Store = { getStore(): boolean | undefined };
const onSiteHost = (): boolean =>
	typeof window !== "undefined" ? window.location.hostname === SITE_HOST : ((globalThis as { __hrSiteHost?: Store }).__hrSiteHost?.getStore() ?? false);

/** Path for this app's cookies. */
export const cookiePath = (under = ""): string => (onSiteHost() ? under || "/" : BASE + under);

export const hasBase = (p: string) => p === BASE || /^[/?#]/.test(p.startsWith(BASE) ? p.slice(BASE.length) : "x");

/** "/posts/x" → "/hrmsao/posts/x" (unchanged on SITE_HOST); other addresses and paths that already have it are unchanged. */
export function withBase(p: string): string {
	if (p.startsWith(DOMAIN_ROOT)) return (onSiteHost() ? PORTAL_PATH : "") + p.slice(DOMAIN_ROOT.length - 1);
	return p.startsWith("/") && !p.startsWith("//") && !hasBase(p) && !onSiteHost() ? BASE + p : p;
}

/** "/hrmsao/posts/x" → "/posts/x" */
export const stripBase = (p: string): string => (hasBase(p) ? p.slice(BASE.length).replace(/^(?!\/)/, "/") : p);

/** Site paths in link attributes and in CSS url(…) of a finished page. */
export function rebaseHtml(html: string): string {
	return html
		.replace(/(\s(?:href|src|action|formaction|poster|data-[\w-]+)=)(["'])((?:root:)?\/(?!\/)[^"']*)/g, (_m, attr, q, url) => attr + q + withBase(url))
		.replace(/(url\((?:&quot;|&#34;|&#39;|["'])?)(\/(?!\/)[^"')&]*)/g, (_m, open, url) => open + withBase(url));
}
