/**
 * Address of the สบท. site inside the domain. hr-sao.audit.go.th/ is the HR SAO landing page
 * (src/pages/hr-portal.astro) and everything else of this app lives under /hrmsao/….
 *
 * Pages, menus and saved content keep writing plain site paths ("/posts/x", "/admin/…"):
 *  - scripts/public-origin.mjs takes /hrmsao off each incoming address (and marks the request)
 *  - src/middleware.ts puts it back on links in the HTML and on redirects
 * Only browser scripts, cookies and full (https://…) addresses have to call withBase() themselves.
 * The value is repeated in scripts/public-origin.mjs.
 */
export const BASE = "/hrmsao";
/** Set by scripts/public-origin.mjs: "1", or "bare" for the address without a trailing slash. */
export const BASE_HEADER = "x-hr-base";
/** The landing page: shown at "/", and its path in the statistics. */
export const PORTAL_PATH = "/hr-portal";
/** Write this instead of "/" in an href or a redirect to reach the domain's own root. */
export const DOMAIN_ROOT = "root:/";

export const hasBase = (p: string) => p === BASE || /^[/?#]/.test(p.startsWith(BASE) ? p.slice(BASE.length) : "x");

/** "/posts/x" → "/hrmsao/posts/x"; other addresses and paths that already have it are unchanged. */
export function withBase(p: string): string {
	if (p.startsWith(DOMAIN_ROOT)) return p.slice(DOMAIN_ROOT.length - 1);
	return p.startsWith("/") && !p.startsWith("//") && !hasBase(p) ? BASE + p : p;
}

/** "/hrmsao/posts/x" → "/posts/x" */
export const stripBase = (p: string): string => (hasBase(p) ? p.slice(BASE.length).replace(/^(?!\/)/, "/") : p);

/** Site paths in link attributes and in CSS url(…) of a finished page. */
export function rebaseHtml(html: string): string {
	return html
		.replace(/(\s(?:href|src|action|formaction|poster|data-[\w-]+)=)(["'])((?:root:)?\/(?!\/)[^"']*)/g, (_m, attr, q, url) => attr + q + withBase(url))
		.replace(/(url\((?:&quot;|&#34;|&#39;|["'])?)(\/(?!\/)[^"')&]*)/g, (_m, open, url) => open + withBase(url));
}
