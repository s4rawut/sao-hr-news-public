import type { APIRoute } from "astro";
import { clearSession, SESSION_COOKIE } from "../../lib/admin/auth";

export const POST: APIRoute = ({ cookies, redirect }) => {
	clearSession(cookies);
	const res = redirect("/admin/login", 303);
	// sign-ins from before the site moved under /hrmsao kept their cookie at "/"
	res.headers.append("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
	return res;
};
