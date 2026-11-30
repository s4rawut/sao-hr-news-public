/**
 * Thai date picker for the admin: shows and takes dates in the Buddhist era (พ.ศ.) with Thai month
 * names, instead of the browser's own date box (which shows ค.ศ.). The original <input type="date">
 * or <input type="datetime-local"> stays in the form as a hidden input with the same name and the
 * same value format (YYYY-MM-DD or YYYY-MM-DDTHH:MM), so what is saved does not change.
 *
 * You can type the date (วว/ดด/ปปปป พ.ศ., e.g. 18/4/2561 or 18/4/2561 10:30) or pick it from the
 * calendar.
 */

const MONTHS = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const BE = 543;

const pad = (n: number) => String(n).padStart(2, "0");
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, text?: string) => {
	const e = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
	if (text !== undefined) e.textContent = text;
	return e;
};

type Parts = { y: number; m: number; d: number; hh: number; mm: number };

function parseValue(v: string): Parts | null {
	const m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
	return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], hh: m[4] ? +m[4] : 0, mm: m[5] ? +m[5] : 0 } : null;
}

const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** "18/4/2561", "18-04-61", "18.4.2561 10:30" → parts (ค.ศ. inside). A year below 2400 is taken as ค.ศ. */
function parseTyped(s: string): Parts | null | "invalid" {
	const t = s.trim();
	if (!t) return null;
	const m = t.match(/^(\d{1,2})\s*[/\-.\s]\s*(\d{1,2})\s*[/\-.\s]\s*(\d{2,4})(?:\s+(\d{1,2})[:.](\d{2})(?:\s*น\.?)?)?$/);
	if (!m) return "invalid";
	let y = +m[3];
	if (m[3].length === 2) y += 2500; // 69 → 2569
	if (y >= 2400) y -= BE;
	const mo = +m[2] - 1;
	const d = +m[1];
	if (mo < 0 || mo > 11 || d < 1 || d > daysIn(y, mo) || y < 1800 || y > 2200) return "invalid";
	const hh = m[4] ? +m[4] : 0;
	const mm = m[5] ? +m[5] : 0;
	if (hh > 23 || mm > 59) return "invalid";
	return { y, m: mo, d, hh, mm };
}

export function enhanceThaiDate(inp: HTMLInputElement) {
	if (inp.dataset.tdp) return;
	inp.dataset.tdp = "1";
	const withTime = inp.type === "datetime-local";
	const required = inp.required;
	const id = inp.id;
	const maxWidth = inp.style.maxWidth;

	const wrap = el("div", { class: "tdp" });
	if (maxWidth) wrap.style.maxWidth = maxWidth;
	inp.before(wrap);
	inp.type = "hidden";
	inp.required = false;
	inp.removeAttribute("id");

	const box = el("div", { class: "tdp-box" });
	const text = el("input", {
		type: "text",
		class: "tdp-text",
		autocomplete: "off",
		inputmode: "numeric",
		placeholder: withTime ? "วว/ดด/ปปปป ชช:นน" : "วว/ดด/ปปปป (พ.ศ.)",
		"aria-label": withTime ? "วันที่และเวลา (พ.ศ.)" : "วันที่ (พ.ศ.)",
	}) as HTMLInputElement;
	if (id) text.id = id;
	if (required) text.required = true;
	const open = el("button", { type: "button", class: "tdp-btn", title: "เลือกจากปฏิทิน", "aria-label": "เลือกจากปฏิทิน" });
	open.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`;
	box.append(text, open);
	const pop = el("div", { class: "tdp-pop", role: "dialog", "aria-label": "ปฏิทิน (พ.ศ.)" });
	pop.hidden = true;
	wrap.append(box, pop, inp);

	const current = () => parseValue(inp.value);
	const format = (p: Parts | null) => (p ? `${pad(p.d)}/${pad(p.m + 1)}/${p.y + BE}${withTime ? ` ${pad(p.hh)}:${pad(p.mm)}` : ""}` : "");
	const toValue = (p: Parts) => `${p.y}-${pad(p.m + 1)}-${pad(p.d)}${withTime ? `T${pad(p.hh)}:${pad(p.mm)}` : ""}`;

	const commit = (p: Parts | null) => {
		const v = p ? toValue(p) : "";
		text.value = format(p);
		text.classList.remove("bad");
		text.setCustomValidity("");
		if (v === inp.value) return;
		inp.value = v;
		inp.dispatchEvent(new Event("input", { bubbles: true }));
		inp.dispatchEvent(new Event("change", { bubbles: true }));
	};
	text.value = format(current());

	// typing
	const readTyped = () => {
		const r = parseTyped(text.value);
		if (r === "invalid") {
			text.classList.add("bad");
			text.setCustomValidity("วันที่ไม่ถูกต้อง พิมพ์แบบ วว/ดด/ปปปป (พ.ศ.) เช่น 18/04/2561");
			return;
		}
		if (r && withTime && !/\d[:.]\d/.test(text.value)) {
			// no time typed → keep the time that was there
			const c = current();
			if (c) Object.assign(r, { hh: c.hh, mm: c.mm });
		}
		commit(r);
	};
	text.addEventListener("change", readTyped);
	text.addEventListener("keydown", (e) => {
		if (e.key === "Enter") {
			e.preventDefault();
			readTyped();
		} else if (e.key === "ArrowDown" && e.altKey) {
			e.preventDefault();
			show();
		}
	});

	// calendar
	let view = { y: 0, m: 0 };
	let hh = 0;
	let mm = 0;
	const head = el("div", { class: "tdp-head" });
	const prev = el("button", { type: "button", class: "tdp-nav", "aria-label": "เดือนก่อน" }, "‹");
	const next = el("button", { type: "button", class: "tdp-nav", "aria-label": "เดือนถัดไป" }, "›");
	const monthSel = el("select", { class: "tdp-month", "aria-label": "เดือน" }) as HTMLSelectElement;
	MONTHS.forEach((name, i) => monthSel.append(el("option", { value: String(i) }, name)));
	const yearInp = el("input", { type: "number", class: "tdp-year", "aria-label": "ปี พ.ศ.", min: "2300", max: "2800", step: "1" }) as HTMLInputElement;
	head.append(prev, monthSel, yearInp, next);
	const grid = el("div", { class: "tdp-grid" });
	const timeRow = el("div", { class: "tdp-time" });
	const hourSel = el("select", { "aria-label": "ชั่วโมง" }) as HTMLSelectElement;
	const minSel = el("select", { "aria-label": "นาที" }) as HTMLSelectElement;
	for (let i = 0; i < 24; i++) hourSel.append(el("option", { value: String(i) }, pad(i)));
	for (let i = 0; i < 60; i++) minSel.append(el("option", { value: String(i) }, pad(i)));
	timeRow.append(el("span", {}, "เวลา"), hourSel, el("span", {}, ":"), minSel, el("span", {}, "น."));
	const foot = el("div", { class: "tdp-foot" });
	const todayBtn = el("button", { type: "button", class: "btn sm ghost" }, "วันนี้");
	const clearBtn = el("button", { type: "button", class: "btn sm ghost" }, "ล้างค่า");
	const doneBtn = el("button", { type: "button", class: "btn sm primary" }, "ตกลง");
	foot.append(todayBtn, clearBtn, doneBtn);
	pop.append(head, grid);
	if (withTime) pop.append(timeRow);
	pop.append(foot);

	const draw = () => {
		monthSel.value = String(view.m);
		yearInp.value = String(view.y + BE);
		grid.innerHTML = "";
		for (const d of DAYS) grid.append(el("span", { class: "tdp-dow" }, d));
		const first = new Date(view.y, view.m, 1).getDay();
		for (let i = 0; i < first; i++) grid.append(el("span"));
		const sel = current();
		const now = new Date();
		for (let d = 1; d <= daysIn(view.y, view.m); d++) {
			const b = el("button", { type: "button", class: "tdp-day" }, String(d));
			if (sel && sel.y === view.y && sel.m === view.m && sel.d === d) b.classList.add("sel");
			if (now.getFullYear() === view.y && now.getMonth() === view.m && now.getDate() === d) b.classList.add("today");
			b.setAttribute("aria-label", `${d} ${MONTHS[view.m]} ${view.y + BE}`);
			b.addEventListener("click", () => {
				commit({ y: view.y, m: view.m, d, hh, mm });
				if (withTime) draw();
				else hide();
			});
			grid.append(b);
		}
	};
	const move = (delta: number) => {
		const t = new Date(view.y, view.m + delta, 1);
		view = { y: t.getFullYear(), m: t.getMonth() };
		draw();
	};
	prev.addEventListener("click", () => move(-1));
	next.addEventListener("click", () => move(1));
	monthSel.addEventListener("change", () => {
		view.m = +monthSel.value;
		draw();
	});
	yearInp.addEventListener("change", () => {
		let y = Math.round(+yearInp.value);
		if (!y) return;
		if (y < 2300) y += BE; // typed ค.ศ.
		view.y = Math.min(Math.max(y - BE, 1800), 2200);
		draw();
	});
	const setTime = () => {
		hh = +hourSel.value;
		mm = +minSel.value;
		const c = current();
		if (c) commit({ ...c, hh, mm });
	};
	hourSel.addEventListener("change", setTime);
	minSel.addEventListener("change", setTime);
	todayBtn.addEventListener("click", () => {
		const n = new Date();
		const c = current();
		commit({ y: n.getFullYear(), m: n.getMonth(), d: n.getDate(), hh: c ? c.hh : n.getHours(), mm: c ? c.mm : n.getMinutes() });
		if (withTime) {
			view = { y: n.getFullYear(), m: n.getMonth() };
			syncTime();
			draw();
		} else hide();
	});
	clearBtn.addEventListener("click", () => {
		commit(null);
		hide();
	});
	doneBtn.addEventListener("click", () => hide());

	const syncTime = () => {
		const c = current();
		hh = c ? c.hh : 0;
		mm = c ? c.mm : 0;
		hourSel.value = String(hh);
		minSel.value = String(mm);
	};
	function show() {
		const c = current();
		const base = c ?? { y: new Date().getFullYear(), m: new Date().getMonth() };
		view = { y: base.y, m: base.m };
		syncTime();
		draw();
		pop.hidden = false;
		pop.classList.remove("right");
		const r = pop.getBoundingClientRect();
		if (r.right > window.innerWidth - 8) pop.classList.add("right");
		open.setAttribute("aria-expanded", "true");
	}
	function hide() {
		pop.hidden = true;
		open.setAttribute("aria-expanded", "false");
	}
	open.addEventListener("click", () => (pop.hidden ? show() : hide()));
	document.addEventListener("mousedown", (e) => {
		if (!pop.hidden && !wrap.contains(e.target as Node)) hide();
	});
	wrap.addEventListener("keydown", (e) => {
		if (e.key === "Escape" && !pop.hidden) {
			e.preventDefault();
			hide();
			open.focus();
		}
	});
	// another script changed the value (e.g. a reset) → show it
	inp.addEventListener("tdp:refresh", () => (text.value = format(current())));
}

export function initThaiDates(root: ParentNode = document) {
	root.querySelectorAll<HTMLInputElement>('input[type="date"], input[type="datetime-local"]').forEach(enhanceThaiDate);
}
