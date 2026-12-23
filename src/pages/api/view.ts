import type { APIRoute } from "astro";
import { randomBytes } from "node:crypto";
import { recordView } from "../../lib/stats";
import { cookiePath } from "../../utils/base";

/**
 * One page view, sent by every public page after it loads (Base.astro). Body: {"p": path, "t": title}.
 * The visitor id is a random cookie (one year) so a person is counted once per page per day.
 * Bots and headless browsers are not counted.
 */
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|curl|wget|python|node-fetch|axios/i;

export const POST: APIRoute = async ({ request, cookies }) => {
	const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
	if (BOT.test(request.headers.get("user-agent") ?? "")) return done();
	let body: { p?: unknown; t?: unknown };
	try {
		body = JSON.parse((await request.text()).slice(0, 2000));
	} catch {
		return done();
	}
	if (typeof body.p !== "string") return done();
	let vid = cookies.get("hr_vid")?.value ?? "";
	if (!/^[A-Za-z0-9_-]{16,64}$/.test(vid)) {
		vid = randomBytes(16).toString("base64url");
	}
	cookies.set("hr_vid", vid, { path: cookiePath(), maxAge: 365 * 24 * 3600, sameSite: "lax", httpOnly: true });
	recordView(body.p, typeof body.t === "string" ? body.t : undefined, vid);
	return done();
};
