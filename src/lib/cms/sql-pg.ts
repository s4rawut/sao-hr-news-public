/**
 * Small, mechanical differences between the SQL the site was written in (SQLite) and PostgreSQL,
 * applied to every statement before it is sent (and cached):
 *
 *  - `?` placeholders → `$1, $2 …`
 *  - `LIKE` → `ILIKE` (SQLite's LIKE ignores upper/lower case of a–z)
 *  - `ORDER BY …` puts empty values (NULL) where SQLite did: first when ascending, last when descending
 *  - `INSERT OR IGNORE INTO …` → `INSERT INTO … ON CONFLICT DO NOTHING`
 *  - `datetime('now')` → the same "YYYY-MM-DD HH:MM:SS" text (UTC)
 *  - `x IS ?` / `x IS NOT ?` → `IS NOT DISTINCT FROM` / `IS DISTINCT FROM` (equal / different, NULL included)
 *
 * Text in quotes ('…', "…") and comments is never changed. Anything else that differs is written
 * for PostgreSQL where it is used.
 */
type Tok = { t: "word" | "str" | "ident" | "punct" | "space" | "q"; v: string };

function tokenize(sql: string): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	while (i < sql.length) {
		const c = sql[i];
		if (c === "'" || c === '"') {
			let j = i + 1;
			while (j < sql.length) {
				if (sql[j] === c) {
					if (sql[j + 1] === c) j += 2;
					else break;
				} else j++;
			}
			out.push({ t: c === "'" ? "str" : "ident", v: sql.slice(i, j + 1) });
			i = j + 1;
		} else if (c === "-" && sql[i + 1] === "-") {
			const j = sql.indexOf("\n", i);
			const end = j < 0 ? sql.length : j;
			out.push({ t: "space", v: sql.slice(i, end) });
			i = end;
		} else if (c === "/" && sql[i + 1] === "*") {
			const j = sql.indexOf("*/", i + 2);
			const end = j < 0 ? sql.length : j + 2;
			out.push({ t: "space", v: sql.slice(i, end) });
			i = end;
		} else if (/\s/.test(c)) {
			let j = i;
			while (j < sql.length && /\s/.test(sql[j])) j++;
			out.push({ t: "space", v: sql.slice(i, j) });
			i = j;
		} else if (/[A-Za-z0-9_$.]/.test(c)) {
			let j = i;
			while (j < sql.length && /[A-Za-z0-9_$.]/.test(sql[j])) j++;
			out.push({ t: "word", v: sql.slice(i, j) });
			i = j;
		} else if (c === "?") {
			out.push({ t: "q", v: c });
			i++;
		} else {
			out.push({ t: "punct", v: c });
			i++;
		}
	}
	return out;
}

const STOP = new Set(["LIMIT", "OFFSET", "FETCH", "FOR", "UNION", "EXCEPT", "INTERSECT", "RETURNING", "WINDOW"]);

/** Add NULLS FIRST / NULLS LAST to every ORDER BY term that has neither. */
function nullsOrder(toks: Tok[]): Tok[] {
	const out: Tok[] = [];
	let i = 0;
	const upper = (k: number) => (toks[k]?.t === "word" ? toks[k].v.toUpperCase() : "");
	const nextWord = (k: number) => {
		let j = k + 1;
		while (toks[j]?.t === "space") j++;
		return j;
	};
	while (i < toks.length) {
		if (upper(i) === "ORDER" && upper(nextWord(i)) === "BY") {
			const by = nextWord(i);
			for (let k = i; k <= by; k++) out.push(toks[k]);
			i = by + 1;
			let depth = 0;
			let term: Tok[] = [];
			const endTerm = () => {
				const words = term.filter((x) => x.t === "word").map((x) => x.v.toUpperCase());
				if (words.length && !words.includes("NULLS")) {
					let last = term.length - 1;
					while (last >= 0 && term[last].t === "space") last--;
					const tail = term.slice(last + 1);
					const head = term.slice(0, last + 1);
					const desc = head[head.length - 1]?.t === "word" && head[head.length - 1].v.toUpperCase() === "DESC";
					out.push(...head, { t: "space", v: " " }, { t: "word", v: desc ? "NULLS LAST" : "NULLS FIRST" }, ...tail);
				} else out.push(...term);
				term = [];
			};
			while (i < toks.length) {
				const tk = toks[i];
				if (tk.t === "punct" && tk.v === "(") depth++;
				if (tk.t === "punct" && tk.v === ")") {
					if (depth === 0) break;
					depth--;
				}
				if (depth === 0 && ((tk.t === "punct" && tk.v === ";") || STOP.has(upper(i)))) break;
				if (depth === 0 && tk.t === "punct" && tk.v === ",") {
					endTerm();
					out.push(tk);
					i++;
					continue;
				}
				term.push(tk);
				i++;
			}
			endTerm();
			continue;
		}
		out.push(toks[i]);
		i++;
	}
	return out;
}

export function toPg(sql: string): string {
	let toks = tokenize(sql);
	let n = 0;
	let orIgnore = false;
	for (let i = 0; i < toks.length; i++) {
		const tk = toks[i];
		// `x IS ?` / `x IS NOT ?` (SQLite: equal / not equal, NULL included)
		if (tk.t === "word" && tk.v.toUpperCase() === "IS") {
			let j = i + 1;
			while (toks[j]?.t === "space") j++;
			const not = toks[j]?.t === "word" && toks[j].v.toUpperCase() === "NOT";
			let k = not ? j + 1 : j;
			while (toks[k]?.t === "space") k++;
			if (toks[k]?.t === "q") {
				toks.splice(i, k - i, { t: "word", v: not ? "IS DISTINCT FROM" : "IS NOT DISTINCT FROM" }, { t: "space", v: " " });
				continue;
			}
		}
		if (tk.t === "q") toks[i] = { t: "word", v: `$${++n}` };
		else if (tk.t === "word") {
			const u = tk.v.toUpperCase();
			if (u === "LIKE") toks[i] = { t: "word", v: "ILIKE" };
			else if (u === "INSERT") {
				// INSERT OR IGNORE INTO
				let j = i + 1;
				while (toks[j]?.t === "space") j++;
				if (toks[j]?.t === "word" && toks[j].v.toUpperCase() === "OR") {
					let k = j + 1;
					while (toks[k]?.t === "space") k++;
					if (toks[k]?.t === "word" && toks[k].v.toUpperCase() === "IGNORE") {
						toks.splice(i + 1, k - i); // keeps the space after IGNORE
						orIgnore = true;
					}
				}
			} else if (u === "DATETIME" && toks[i + 1]?.v === "(" && toks[i + 2]?.t === "str" && toks[i + 2].v.toLowerCase() === "'now'" && toks[i + 3]?.v === ")") {
				toks.splice(i, 4, { t: "word", v: `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS')` });
			}
		}
	}
	toks = nullsOrder(toks);
	let out = toks.map((x) => x.v).join("");
	if (orIgnore) {
		const m = out.match(/\s+RETURNING\s[\s\S]*$/i);
		out = m ? `${out.slice(0, m.index)} ON CONFLICT DO NOTHING${m[0]}` : `${out.replace(/[\s;]+$/, "")} ON CONFLICT DO NOTHING`;
	}
	return out;
}
