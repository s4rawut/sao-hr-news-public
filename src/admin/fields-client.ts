/**
 * Interactive edit-page fields: media picker (choose / upload), rich text editor (Portable Text),
 * repeater rows, reference pickers, Thai date labels. Each keeps its value as JSON in a hidden
 * input, so the form posts normally.
 */
import { initThaiDates } from "./thai-datepicker";
import { withBase } from "../utils/base";

type Media = {
	id: string;
	filename: string;
	mimeType: string;
	width?: number;
	height?: number;
	alt?: string;
	src?: string;
	provider?: string;
	meta?: { storageKey?: string };
	size?: number;
};

const h = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
	const el = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k === "class") el.className = v;
		else if (k === "text") el.textContent = v;
		else el.setAttribute(k, v);
	}
	for (const k of kids) el.append(k);
	return el;
};
const key = () => Math.random().toString(36).slice(2, 10);
const mediaSrc = (m: Media) => (m.meta?.storageKey ? withBase(`/_emdash/api/media/file/${m.meta.storageKey}`) : (m.src ?? ""));
const isImage = (m: Media) => String(m.mimeType ?? "").startsWith("image/");
const thaiMonths = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const fmtSize = (n?: number) => (!n ? "" : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);

/* ===================== media dialog ===================== */

let dialog: HTMLDialogElement | undefined;
let resolver: ((m: Media | null) => void) | undefined;
let state = { kind: "", q: "", page: 1, pages: 1, accept: "" };

function buildDialog() {
	dialog = h("dialog", { class: "adm-dialog" });
	dialog.innerHTML = `
		<div class="dlg-head"><h2>เลือกไฟล์</h2>
			<input type="search" placeholder="ค้นหาชื่อไฟล์…" data-q style="max-width:240px">
			<select data-kind style="width:auto"><option value="">ทุกชนิด</option><option value="image">รูปภาพ</option><option value="video">วิดีโอ</option><option value="document">เอกสาร</option></select>
			<button type="button" class="btn ghost sm" data-close>ปิด</button></div>
		<div class="dlg-body">
			<label class="dropzone" data-drop><span><strong>ลากไฟล์มาวาง</strong> หรือคลิกเพื่ออัปโหลด (สูงสุด 200 MB)<br><span data-up-status></span></span>
				<input type="file" multiple hidden data-file></label>
			<div class="media-grid" data-grid></div>
			<div style="text-align:center;margin-top:14px"><button type="button" class="btn sm" data-more hidden>โหลดเพิ่ม</button></div>
		</div>`;
	document.body.append(dialog);
	const grid = dialog.querySelector<HTMLElement>("[data-grid]")!;
	const q = dialog.querySelector<HTMLInputElement>("[data-q]")!;
	const kind = dialog.querySelector<HTMLSelectElement>("[data-kind]")!;
	const more = dialog.querySelector<HTMLButtonElement>("[data-more]")!;
	const file = dialog.querySelector<HTMLInputElement>("[data-file]")!;
	const drop = dialog.querySelector<HTMLElement>("[data-drop]")!;
	const status = dialog.querySelector<HTMLElement>("[data-up-status]")!;
	dialog.querySelector("[data-close]")!.addEventListener("click", () => close(null));
	dialog.addEventListener("cancel", (e) => {
		e.preventDefault();
		close(null);
	});
	let t: ReturnType<typeof setTimeout>;
	q.addEventListener("input", () => {
		clearTimeout(t);
		t = setTimeout(() => load(true), 300);
	});
	kind.addEventListener("change", () => load(true));
	more.addEventListener("click", () => load(false));
	const upload = async (files: FileList | File[]) => {
		const list = [...files];
		if (!list.length) return;
		status.textContent = `กำลังอัปโหลด ${list.length} ไฟล์…`;
		const fd = new FormData();
		for (const f of list) fd.append("files", f);
		try {
			const res = await fetch(withBase("/admin/api/media"), { method: "POST", body: fd });
			const data = await res.json();
			if (!res.ok) throw new Error(data.error || "อัปโหลดไม่สำเร็จ");
			status.textContent = "อัปโหลดแล้ว";
			if (data.items.length === 1) return close(data.items[0]);
			await load(true);
		} catch (e) {
			status.textContent = (e as Error).message;
		}
	};
	file.addEventListener("change", () => upload(file.files ?? []));
	drop.addEventListener("dragover", (e) => {
		e.preventDefault();
		drop.classList.add("over");
	});
	drop.addEventListener("dragleave", () => drop.classList.remove("over"));
	drop.addEventListener("drop", (e) => {
		e.preventDefault();
		drop.classList.remove("over");
		upload(e.dataTransfer?.files ?? []);
	});

	async function load(reset: boolean) {
		if (reset) {
			state.page = 1;
			grid.innerHTML = "";
		} else state.page++;
		const params = new URLSearchParams({ q: q.value, kind: kind.value, page: String(state.page) });
		const data = await (await fetch(withBase(`/admin/api/media?${params}`))).json();
		state.pages = data.pages;
		for (const m of data.rows as Media[]) {
			const card = h("button", { type: "button", class: "media-card", title: m.filename });
			const thumb = h("span", { class: "media-thumb" });
			if (isImage(m)) thumb.append(h("img", { src: mediaSrc(m), alt: "", loading: "lazy" }));
			else thumb.textContent = (m.filename.split(".").pop() ?? "").toUpperCase();
			card.append(thumb, h("span", { class: "name", text: m.filename }), h("span", { class: "muted small", text: fmtSize(m.size) }));
			card.addEventListener("click", () => close(m));
			grid.append(card);
		}
		if (!grid.children.length) grid.append(h("p", { class: "muted", text: "ไม่พบไฟล์" }));
		more.hidden = state.page >= state.pages;
	}
	(dialog as any)._load = load;
}

function close(m: Media | null) {
	dialog?.close();
	resolver?.(m);
	resolver = undefined;
}

export function pickMedia(kind: "image" | "file"): Promise<Media | null> {
	if (!dialog) buildDialog();
	const sel = dialog!.querySelector<HTMLSelectElement>("[data-kind]")!;
	sel.value = kind === "image" ? "image" : "";
	dialog!.querySelector<HTMLElement>("[data-up-status]")!.textContent = "";
	dialog!.querySelector<HTMLInputElement>("[data-file]")!.accept = kind === "image" ? "image/*" : "";
	(dialog as any)._load(true);
	dialog!.showModal();
	return new Promise((r) => (resolver = r));
}

/* ===================== single image / file field ===================== */

function initMediaField(root: HTMLElement, onChange?: () => void) {
	const input = root.querySelector<HTMLInputElement>("[data-value]")!;
	const thumb = root.querySelector<HTMLElement>("[data-thumb]")!;
	const info = root.querySelector<HTMLElement>("[data-info]")!;
	const clear = root.querySelector<HTMLButtonElement>("[data-clear]")!;
	const alt = root.querySelector<HTMLInputElement>("[data-alt]");
	const kind = (root.dataset.kind as "image" | "file") ?? "file";
	const set = (m: Media | null) => {
		if (m && alt && !m.alt && alt.value) m.alt = alt.value;
		input.value = m ? JSON.stringify(m) : "";
		thumb.innerHTML = "";
		if (m && isImage(m)) thumb.append(h("img", { src: mediaSrc(m), alt: "" }));
		else thumb.textContent = m ? (m.filename.split(".").pop() ?? "").toUpperCase() : kind === "image" ? "รูป" : "ไฟล์";
		info.innerHTML = "";
		if (m) {
			info.append(h("strong", { text: m.filename }));
			const a = h("a", { href: mediaSrc(m), target: "_blank", rel: "noopener", text: "เปิดดู" });
			info.append(h("div", {}, a));
		} else info.append(h("span", { class: "muted", text: kind === "image" ? "ยังไม่ได้เลือกรูป" : "ยังไม่ได้เลือกไฟล์" }));
		if (alt) alt.value = m?.alt ?? "";
		clear.hidden = !m;
		input.dispatchEvent(new Event("change", { bubbles: true }));
		onChange?.();
	};
	root.querySelector("[data-pick]")!.addEventListener("click", async () => {
		const m = await pickMedia(kind);
		if (m) set(m);
	});
	clear.addEventListener("click", () => set(null));
	alt?.addEventListener("input", () => {
		if (!input.value) return;
		const m = JSON.parse(input.value) as Media;
		m.alt = alt.value;
		input.value = JSON.stringify(m);
		onChange?.();
	});
}

/* ===================== reference picker ===================== */

function initReference(root: HTMLElement) {
	const input = root.querySelector<HTMLInputElement>("[data-value]")!;
	const picked = root.querySelector<HTMLElement>("[data-picked]")!;
	const add = root.querySelector<HTMLSelectElement>("[data-add-ref]")!;
	const options = JSON.parse(root.dataset.options || "[]") as { id: string; title: string; status?: string }[];
	const max = Number(root.dataset.max) || 0;
	// long lists (e.g. "ยกเลิกโดย" over all คลังข้อมูล documents): a search box instead of the drop-down
	const search = options.length > 12 ? referenceSearch(root, add, options, () => ids, (id) => {
		if (!ids.includes(id)) ids.push(id);
		render();
		input.dispatchEvent(new Event("change", { bubbles: true }));
	}) : undefined;
	let ids = input.value ? input.value.split(",").filter(Boolean) : [];
	const render = () => {
		input.value = ids.join(",");
		picked.innerHTML = "";
		ids.forEach((id, i) => {
			const o = options.find((x) => x.id === id);
			const chip = h("div", { class: "ref-chip" }, h("span", { text: o?.title ?? id }));
			const btn = (label: string, fn: () => void, disabled = false) => {
				const b = h("button", { type: "button", class: "btn sm ghost", text: label });
				b.disabled = disabled;
				b.addEventListener("click", () => {
					fn();
					render();
					input.dispatchEvent(new Event("change", { bubbles: true }));
				});
				return b;
			};
			chip.append(
				btn("↑", () => ([ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]), i === 0),
				btn("↓", () => ([ids[i + 1], ids[i]] = [ids[i], ids[i + 1]]), i === ids.length - 1),
				btn("เอาออก", () => ids.splice(i, 1)),
			);
			picked.append(chip);
		});
		add.hidden = !!search || (max > 0 && ids.length >= max);
		if (search) search.hidden = max > 0 && ids.length >= max;
		for (const opt of add.options) if (opt.value) opt.disabled = ids.includes(opt.value);
	};
	add.addEventListener("change", () => {
		if (add.value && !ids.includes(add.value)) ids.push(add.value);
		add.value = "";
		render();
		input.dispatchEvent(new Event("change", { bubbles: true }));
	});
	render();
}

/**
 * Search box for a reference field: type part of the title (or a number such as 529/2569), pick a
 * result with the mouse or ↑ ↓ Enter. Already-picked entries and the entry being edited are left out.
 */
function referenceSearch(
	root: HTMLElement,
	select: HTMLSelectElement,
	options: { id: string; title: string; status?: string }[],
	picked: () => string[],
	pick: (id: string) => void,
): HTMLElement {
	const self = location.pathname.split("/").pop() ?? "";
	const norm = (t: string) => t.toLowerCase().normalize("NFC").replace(/\s+/g, " ").trim();
	const index = options.filter((o) => o.id !== self).map((o) => ({ ...o, key: norm(o.title) }));
	const wrap = h("div", { class: "ref-search" });
	const box = h("input", { type: "search", class: "input", placeholder: "พิมพ์ค้นหา เช่น ชื่อเรื่อง หรือเลขที่ 529/2569…", autocomplete: "off" }) as HTMLInputElement;
	if (select.id) {
		box.id = select.id;
		select.removeAttribute("id");
	}
	box.setAttribute("role", "combobox");
	box.setAttribute("aria-expanded", "false");
	box.setAttribute("aria-autocomplete", "list");
	const list = h("ul", { class: "ref-results", role: "listbox" });
	list.hidden = true;
	wrap.append(box, list);
	select.after(wrap);
	let results: typeof index = [];
	let active = 0;
	const show = () => {
		const words = norm(box.value).split(" ").filter(Boolean);
		const taken = picked();
		results = index.filter((o) => !taken.includes(o.id) && words.every((w) => o.key.includes(w))).slice(0, 30);
		list.innerHTML = "";
		active = 0;
		if (!words.length && document.activeElement !== box) {
			list.hidden = true;
			box.setAttribute("aria-expanded", "false");
			return;
		}
		if (!results.length) list.append(h("li", { class: "ref-none", text: "ไม่พบรายการที่ตรงกับคำค้น" }));
		results.forEach((o, i) => {
			const li = h("li", { role: "option", text: o.title + (o.status && o.status !== "published" ? " (ร่าง)" : "") });
			li.addEventListener("mousedown", (e) => {
				e.preventDefault();
				choose(i);
			});
			list.append(li);
		});
		const more = index.length - picked().length > results.length && results.length === 30;
		if (more) list.append(h("li", { class: "ref-none", text: "แสดง 30 รายการแรก — พิมพ์เพิ่มเพื่อให้แคบลง" }));
		mark();
		list.hidden = false;
		box.setAttribute("aria-expanded", "true");
	};
	const mark = () =>
		[...list.querySelectorAll<HTMLLIElement>('li[role="option"]')].forEach((li, i) => {
			li.classList.toggle("active", i === active);
			if (i === active) li.scrollIntoView({ block: "nearest" });
		});
	const choose = (i: number) => {
		const o = results[i];
		if (!o) return;
		pick(o.id);
		box.value = "";
		list.hidden = true;
		box.setAttribute("aria-expanded", "false");
	};
	box.addEventListener("input", show);
	box.addEventListener("focus", show);
	box.addEventListener("blur", () => setTimeout(() => {
		list.hidden = true;
		box.setAttribute("aria-expanded", "false");
	}, 100));
	box.addEventListener("keydown", (e) => {
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (list.hidden) show();
			active = Math.max(0, Math.min(results.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
			mark();
		} else if (e.key === "Enter") {
			e.preventDefault(); // never submit the whole form from here
			if (!list.hidden) choose(active);
		} else if (e.key === "Escape") {
			list.hidden = true;
			box.setAttribute("aria-expanded", "false");
		}
	});
	void root;
	return wrap;
}

/* ===================== repeater ===================== */

type Sub = { slug: string; label: string; type: string; required?: boolean; options?: string[] };

function initRepeater(root: HTMLElement) {
	const input = root.querySelector<HTMLInputElement>("[data-value]")!;
	const list = root.querySelector<HTMLElement>("[data-list]")!;
	const subs = JSON.parse(root.dataset.subfields || "[]") as Sub[];
	const postOptions = JSON.parse(root.dataset.postOptions || "[]") as { id: string; title: string; status?: string }[];
	let items: Record<string, unknown>[] = [];
	try {
		items = JSON.parse(input.value || "[]");
	} catch {
		items = [];
	}
	const save = () => {
		input.value = JSON.stringify(items);
		input.dispatchEvent(new Event("change", { bubbles: true }));
	};
	// in a list of more than 3 rows each row is one line until opened
	const opened = new WeakSet<object>(items.length > 3 ? [] : items);
	const summary = (item: Record<string, unknown>) =>
		subs.filter((s) => ["string", "text", "select"].includes(s.type)).map((s) => String(item[s.slug] ?? "").trim()).find(Boolean) ??
		subs.map((s) => (item[s.slug] as Media | null)?.filename).find(Boolean) ?? "";
	const render = () => {
		list.innerHTML = "";
		const dates: HTMLElement[] = [];
		items.forEach((item, i) => {
			const box = h("div", { class: "rep-item" });
			const head = h("div", { class: "rep-head" });
			const toggle = h("button", { type: "button", class: "rep-toggle" }) as HTMLButtonElement;
			const drawHead = () => {
				const isOpen = opened.has(item);
				const text = isOpen ? "" : summary(item);
				toggle.textContent = `${isOpen ? "▾" : "▸"} รายการที่ ${i + 1}${text ? ` — ${text}` : ""}`;
				toggle.setAttribute("aria-expanded", String(isOpen));
				box.classList.toggle("closed", !isOpen);
			};
			toggle.addEventListener("click", () => {
				if (!opened.delete(item)) opened.add(item);
				drawHead();
			});
			head.append(toggle);
			drawHead();
			const btn = (label: string, fn: () => void, disabled = false, danger = false) => {
				const b = h("button", { type: "button", class: `btn sm ${danger ? "danger" : "ghost"}`, text: label });
				b.disabled = disabled;
				b.addEventListener("click", () => {
					fn();
					save();
					render();
				});
				return b;
			};
			head.append(
				btn("↑", () => ([items[i - 1], items[i]] = [items[i], items[i - 1]]), i === 0),
				btn("↓", () => ([items[i + 1], items[i]] = [items[i], items[i + 1]]), i === items.length - 1),
				btn("ลบ", () => items.splice(i, 1), false, true),
			);
			const grid = h("div", { class: "rep-fields" });
			for (const s of subs) {
				const wrap = h("div", { class: "field" });
				const label = h("label", { class: "field-label", text: s.label + (s.required ? " *" : "") });
				const v = item[s.slug];
				if (s.type === "boolean") {
					const cb = h("input", { type: "checkbox" }) as HTMLInputElement;
					cb.checked = v === true || v === 1;
					cb.addEventListener("change", () => {
						item[s.slug] = cb.checked;
						save();
					});
					wrap.append(h("label", { class: "check" }, cb, s.label));
				} else if (s.type === "image" || s.type === "file") {
					wrap.classList.add("wide");
					const m = (v && typeof v === "object" ? v : null) as Media | null;
					const mf = h("div", { class: "media-field", "data-kind": s.type });
					mf.innerHTML = `<input type="hidden" data-value><div class="media-thumb" data-thumb></div><div class="media-info" data-info></div>
						<div class="media-actions"><button type="button" class="btn sm" data-pick>เลือก / อัปโหลด</button><button type="button" class="btn sm ghost" data-clear>เอาออก</button></div>`;
					const hidden = mf.querySelector<HTMLInputElement>("[data-value]")!;
					hidden.value = m ? JSON.stringify(m) : "";
					initMediaField(mf, () => {
						item[s.slug] = hidden.value ? JSON.parse(hidden.value) : null;
						save();
					});
					// draw the current value
					const thumb = mf.querySelector<HTMLElement>("[data-thumb]")!;
					const info = mf.querySelector<HTMLElement>("[data-info]")!;
					mf.querySelector<HTMLButtonElement>("[data-clear]")!.hidden = !m;
					if (m && isImage(m)) thumb.append(h("img", { src: mediaSrc(m), alt: "" }));
					else thumb.textContent = m ? (m.filename.split(".").pop() ?? "").toUpperCase() : s.type === "image" ? "รูป" : "ไฟล์";
					info.append(m ? h("strong", { text: m.filename }) : h("span", { class: "muted", text: "ยังไม่ได้เลือก" }));
					wrap.append(label, mf);
				} else if (s.type === "text") {
					wrap.classList.add("wide");
					const ta = h("textarea", { rows: "3" }) as HTMLTextAreaElement;
					ta.value = v == null ? "" : String(v);
					ta.addEventListener("input", () => {
						item[s.slug] = ta.value;
						save();
					});
					wrap.append(label, ta);
				} else if (s.type === "date") {
					// date in พ.ศ. (same picker as the other date fields); stored as YYYY-MM-DD
					const inp = h("input", { type: "date" }) as HTMLInputElement;
					inp.value = typeof v === "string" ? v.slice(0, 10) : "";
					inp.addEventListener("change", () => {
						item[s.slug] = inp.value || null;
						save();
					});
					wrap.append(label, inp);
					dates.push(wrap);
				} else if (s.type === "post") {
					// one คลังข้อมูล document, picked with the search box
					wrap.classList.add("wide");
					const holder = h("div");
					const draw = () => {
						holder.innerHTML = "";
						const cur = typeof item[s.slug] === "string" ? (item[s.slug] as string) : "";
						if (cur) {
							const o = postOptions.find((x) => x.id === cur);
							const chip = h("div", { class: "ref-chip" }, h("span", { text: o?.title ?? "(ไม่พบเอกสาร — อาจถูกลบไปแล้ว)" }));
							const rm = h("button", { type: "button", class: "btn sm ghost", text: "เปลี่ยน / เอาออก" });
							rm.addEventListener("click", () => {
								item[s.slug] = null;
								save();
								draw();
								holder.querySelector<HTMLInputElement>("input")?.focus();
							});
							chip.append(rm);
							holder.append(chip);
						} else {
							const dummy = h("select", { hidden: "" }) as HTMLSelectElement;
							holder.append(dummy);
							referenceSearch(holder, dummy, postOptions, () => [], (id) => {
								item[s.slug] = id;
								save();
								draw();
							});
						}
					};
					draw();
					wrap.append(label, holder);
				} else if (s.type === "select" && s.options?.length) {
					const sel = h("select") as HTMLSelectElement;
					sel.append(h("option", { value: "", text: "— ไม่ระบุ —" }));
					for (const o of s.options) sel.append(h("option", { text: o }));
					sel.value = v == null ? "" : String(v);
					sel.addEventListener("change", () => {
						item[s.slug] = sel.value || null;
						save();
					});
					wrap.append(label, sel);
				} else {
					const numeric = s.type === "integer" || s.type === "number";
					const inp = h("input", { type: numeric ? "number" : s.type === "url" ? "url" : "text" }) as HTMLInputElement;
					if (s.type === "integer") inp.step = "1";
					inp.value = v == null ? "" : String(v);
					inp.addEventListener("input", () => {
						item[s.slug] = numeric ? (inp.value === "" ? null : Number(inp.value)) : inp.value;
						save();
					});
					wrap.append(label, inp);
				}
				grid.append(wrap);
			}
			box.append(head, grid);
			list.append(box);
		});
		if (!items.length) list.append(h("p", { class: "muted small", text: "ยังไม่มีรายการ" }));
		dates.forEach((d) => initThaiDates(d));
	};
	root.querySelector("[data-add]")!.addEventListener("click", () => {
		const item = {};
		items.push(item);
		opened.add(item);
		save();
		render();
	});
	// a list whose first column is a file or image: choose many files at once, one row per file
	const first = subs[0];
	if (first && (first.type === "file" || first.type === "image")) {
		const bulk = h("button", { type: "button", class: "btn sm", style: "margin: 10px 0 0 8px", text: "อัปโหลดหลายไฟล์" }) as HTMLButtonElement;
		const picker = h("input", { type: "file", multiple: "", hidden: "" }) as HTMLInputElement;
		if (first.type === "image") picker.accept = "image/*";
		const note = h("span", { class: "muted small", style: "margin-left: 8px" });
		root.querySelector("[data-add]")!.after(bulk, picker, note);
		bulk.addEventListener("click", () => picker.click());
		picker.addEventListener("change", async () => {
			const files = [...(picker.files ?? [])];
			picker.value = "";
			if (!files.length) return;
			bulk.disabled = true;
			note.textContent = `กำลังอัปโหลด ${files.length} ไฟล์…`;
			try {
				const fd = new FormData();
				for (const f of files) fd.append("files", f);
				const res = await fetch(withBase("/admin/api/media"), { method: "POST", body: fd });
				const data = await res.json();
				if (!res.ok) throw new Error(data.error || "อัปโหลดไม่สำเร็จ");
				for (const m of data.items as Media[]) items.push({ [first.slug]: m });
				save();
				render();
				note.textContent = `เพิ่ม ${data.items.length} ไฟล์แล้ว`;
			} catch (e) {
				note.textContent = (e as Error).message;
			} finally {
				bulk.disabled = false;
			}
		});
	}
	render();
}

/* ===================== rich text (Portable Text) ===================== */

type Span = { _type: "span"; _key: string; text: string; marks: string[] };
type Block = { _type: string; _key: string; style?: string; listItem?: string; level?: number; children?: Span[]; markDefs?: { _key: string; _type: string; href?: string }[]; [k: string]: unknown };

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const MARK_TAG: Record<string, string> = { strong: "b", em: "i", underline: "u", "strike-through": "s", code: "code" };

function spansToHtml(b: Block) {
	const defs = new Map((b.markDefs ?? []).map((d) => [d._key, d]));
	return (b.children ?? [])
		.map((s) => {
			let html = escHtml(s.text ?? "").replace(/\n/g, "<br>");
			for (const m of s.marks ?? []) {
				if (MARK_TAG[m]) html = `<${MARK_TAG[m]}>${html}</${MARK_TAG[m]}>`;
				else if (defs.get(m)?._type === "link") html = `<a href="${escHtml(defs.get(m)!.href ?? "")}">${html}</a>`;
			}
			return html;
		})
		.join("");
}

function ptToHtml(blocks: Block[]): string {
	let out = "";
	const stack: { tag: string; level: number }[] = [];
	const closeTo = (lvl: number) => {
		while (stack.length && stack[stack.length - 1].level > lvl) out += `</li></${stack.pop()!.tag}>`;
	};
	for (const b of blocks) {
		if (b._type === "block" && b.listItem) {
			const lvl = Math.max(1, b.level ?? 1);
			const tag = b.listItem === "number" ? "ol" : "ul";
			closeTo(lvl);
			const top = stack[stack.length - 1];
			if (!top || top.level < lvl) {
				out += `<${tag}>`;
				stack.push({ tag, level: lvl });
			} else if (top.tag !== tag) {
				out += `</li></${stack.pop()!.tag}><${tag}>`;
				stack.push({ tag, level: lvl });
			} else out += "</li>";
			out += `<li>${spansToHtml(b) || "<br>"}`;
			continue;
		}
		closeTo(0);
		if (b._type === "block") {
			const st = b.style ?? "normal";
			const tag = /^h[1-6]$/.test(st) ? st : st === "blockquote" ? "blockquote" : "p";
			out += `<${tag}>${spansToHtml(b) || "<br>"}</${tag}>`;
		} else out += specialHtml(b);
	}
	closeTo(0);
	return out;
}

function specialHtml(b: Block) {
	const data = escHtml(JSON.stringify(b));
	if (b._type === "image") {
		const a = (b.asset ?? {}) as Record<string, any>;
		const src = a.meta?.storageKey ? withBase(`/_emdash/api/media/file/${a.meta.storageKey}`) : (a.url ?? a.src ?? "");
		return `<figure contenteditable="false" data-pt="${data}"><img src="${escHtml(src)}" alt=""><figcaption>${escHtml(String(b.alt ?? ""))}${b.link ? ` 🔗 ${escHtml(String(b.link))}` : ""}</figcaption></figure>`;
	}
	if (b._type === "file") return `<div class="rte-file" contenteditable="false" data-pt="${data}">📎 ${escHtml(String(b.filename ?? b.url ?? "ไฟล์"))}</div>`;
	if (b._type === "table") {
		const rows = (Array.isArray(b.rows) ? b.rows : []) as unknown[][];
		const cells = (r: unknown[], tag: string) => `<tr>${r.map((c) => `<${tag}>${escHtml(String(c ?? ""))}</${tag}>`).join("")}</tr>`;
		return `<div class="rte-file rte-table" contenteditable="false" data-pt="${data}"><span>▦ ตาราง ${rows.length} แถว — คลิกเพื่อแก้</span><table>${rows.slice(0, 6).map((r, i) => cells(Array.isArray(r) ? r : [], i === 0 && b.head ? "th" : "td")).join("")}</table>${rows.length > 6 ? "<span>…</span>" : ""}</div>`;
	}
	if (b._type === "embed") return `<div class="rte-file" contenteditable="false" data-pt="${data}">🖥 สื่อฝังจากเว็บอื่น: ${escHtml(String(b.title || b.url || ""))}</div>`;
	if (b._type === "video") return `<div class="rte-file" contenteditable="false" data-pt="${data}">🎞 วิดีโอ: ${escHtml(String(b.url ?? "").split("/").pop() ?? "")}</div>`;
	return `<div class="rte-file" contenteditable="false" data-pt="${data}">[${escHtml(b._type)}]</div>`;
}

function inlineToSpans(node: Node, marks: string[], defs: Block["markDefs"], out: Span[]) {
	if (node.nodeType === Node.TEXT_NODE) {
		const text = (node.textContent ?? "").replace(/ /g, " ");
		if (text) out.push({ _type: "span", _key: key(), text, marks: [...marks] });
		return;
	}
	if (!(node instanceof HTMLElement)) return;
	if (node.tagName === "BR") {
		out.push({ _type: "span", _key: key(), text: "\n", marks: [...marks] });
		return;
	}
	let m = marks;
	const tag = node.tagName;
	const style = node.getAttribute("style") ?? "";
	if (tag === "B" || tag === "STRONG" || /font-weight:\s*(bold|[6-9]00)/.test(style)) m = [...m, "strong"];
	if (tag === "I" || tag === "EM" || /font-style:\s*italic/.test(style)) m = [...m, "em"];
	if (tag === "U" || /text-decoration[^;]*underline/.test(style)) m = [...m, "underline"];
	if (tag === "S" || tag === "STRIKE" || tag === "DEL" || /line-through/.test(style)) m = [...m, "strike-through"];
	if (tag === "CODE") m = [...m, "code"];
	if (tag === "A") {
		const href = node.getAttribute("href");
		if (href) {
			const k = key();
			defs!.push({ _key: k, _type: "link", href });
			m = [...m, k];
		}
	}
	for (const c of node.childNodes) inlineToSpans(c, [...new Set(m)], defs, out);
}

function mergeSpans(spans: Span[]): Span[] {
	const out: Span[] = [];
	for (const s of spans) {
		const prev = out[out.length - 1];
		if (prev && prev.marks.join() === s.marks.join()) prev.text += s.text;
		else out.push(s);
	}
	// trim trailing line break that browsers leave in empty blocks
	if (out.length && out[out.length - 1].text === "\n") out.pop();
	return out;
}

function textBlock(el: Node, style: string, extra: Partial<Block> = {}): Block {
	const defs: NonNullable<Block["markDefs"]> = [];
	const spans: Span[] = [];
	for (const c of el.childNodes) {
		if (c instanceof HTMLElement && (c.tagName === "UL" || c.tagName === "OL")) continue;
		inlineToSpans(c, [], defs, spans);
	}
	const children = mergeSpans(spans);
	return { _type: "block", _key: key(), style, markDefs: defs, children: children.length ? children : [{ _type: "span", _key: key(), text: "", marks: [] }], ...extra };
}

function listToBlocks(list: HTMLElement, level: number, out: Block[]) {
	const kind = list.tagName === "OL" ? "number" : "bullet";
	for (const li of list.children) {
		if (li.tagName !== "LI") continue;
		out.push(textBlock(li, "normal", { listItem: kind, level }));
		for (const sub of li.children) if (sub.tagName === "UL" || sub.tagName === "OL") listToBlocks(sub as HTMLElement, level + 1, out);
	}
}

function htmlToPt(body: HTMLElement): Block[] {
	const out: Block[] = [];
	let loose: Node[] = [];
	const flushLoose = () => {
		if (!loose.length) return;
		const wrap = document.createElement("p");
		for (const n of loose) wrap.append(n.cloneNode(true));
		if ((wrap.textContent ?? "").trim()) out.push(textBlock(wrap, "normal"));
		loose = [];
	};
	for (const n of body.childNodes) {
		if (n instanceof HTMLElement && n.dataset.pt) {
			flushLoose();
			try {
				const b = JSON.parse(n.dataset.pt) as Block;
				if (b._type === "image") {
					const cap = n.querySelector("figcaption")?.textContent?.trim();
					if (cap !== undefined) b.alt = cap;
				}
				out.push(b);
			} catch {
				/* skip */
			}
			continue;
		}
		if (!(n instanceof HTMLElement)) {
			loose.push(n);
			continue;
		}
		const tag = n.tagName;
		if (["B", "STRONG", "I", "EM", "U", "S", "A", "SPAN", "CODE", "BR", "FONT"].includes(tag)) {
			loose.push(n);
			continue;
		}
		flushLoose();
		if (/^H[1-6]$/.test(tag)) out.push(textBlock(n, tag.toLowerCase()));
		else if (tag === "BLOCKQUOTE") out.push(textBlock(n, "blockquote"));
		else if (tag === "UL" || tag === "OL") listToBlocks(n, 1, out);
		else out.push(textBlock(n, "normal"));
	}
	flushLoose();
	// drop empty paragraphs at the end
	while (out.length && out[out.length - 1]._type === "block" && !out[out.length - 1].listItem && !(out[out.length - 1].children ?? []).some((c) => c.text.trim())) out.pop();
	return out;
}

function initRte(root: HTMLElement) {
	const input = root.querySelector<HTMLInputElement>("[data-value]")!;
	const body = root.querySelector<HTMLElement>("[data-body]")!;
	let blocks: Block[] = [];
	try {
		blocks = JSON.parse(input.value || "[]");
	} catch {
		blocks = [];
	}
	body.innerHTML = ptToHtml(Array.isArray(blocks) ? blocks : []);
	document.execCommand("defaultParagraphSeparator", false, "p");
	// the stored value is only rewritten once the text is actually edited
	let edited = false;
	const sync = () => {
		edited = true;
		input.value = JSON.stringify(htmlToPt(body));
	};
	body.addEventListener("input", sync);
	body.addEventListener("blur", () => edited && sync());
	input.form?.addEventListener("submit", () => edited && sync());
	// paste as plain text (keeps line breaks) so Word / web formatting doesn't come along
	body.addEventListener("paste", (e) => {
		const text = e.clipboardData?.getData("text/plain");
		if (text === undefined) return;
		e.preventDefault();
		const html = text
			.split(/\n{2,}/)
			.map((p) => `<p>${escHtml(p).replace(/\n/g, "<br>")}</p>`)
			.join("");
		document.execCommand("insertHTML", false, html);
	});
	root.querySelectorAll<HTMLButtonElement>("[data-cmd]").forEach((b) =>
		b.addEventListener("mousedown", (e) => {
			e.preventDefault();
			document.execCommand(b.dataset.cmd!, false);
			sync();
		}),
	);
	const blockSel = root.querySelector<HTMLSelectElement>("[data-block]")!;
	blockSel.addEventListener("change", () => {
		body.focus();
		document.execCommand("formatBlock", false, blockSel.value);
		blockSel.value = "p";
		sync();
	});
	root.querySelector("[data-link]")!.addEventListener("mousedown", (e) => {
		e.preventDefault();
		const url = prompt("ลิงก์ (เช่น https://… หรือ /posts/…)");
		if (url) document.execCommand("createLink", false, url.trim());
		sync();
	});
	root.querySelectorAll<HTMLButtonElement>("[data-insert]").forEach((b) =>
		b.addEventListener("click", async () => {
			const sel = window.getSelection();
			const range = sel && sel.rangeCount && body.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
			const m = await pickMedia(b.dataset.insert === "image" ? "image" : "file");
			if (!m) return;
			const src = mediaSrc(m);
			const block: Block =
				b.dataset.insert === "image"
					? { _type: "image", _key: key(), alt: m.alt ?? "", asset: { url: src, meta: { storageKey: m.meta?.storageKey } } }
					: { _type: "file", _key: key(), url: src, filename: m.filename };
			const holder = document.createElement("div");
			holder.innerHTML = specialHtml(block);
			const node = holder.firstElementChild!;
			// put it after the paragraph the cursor is in (or at the end)
			let anchor: Node | null = range?.startContainer ?? null;
			while (anchor && anchor.parentNode !== body) anchor = anchor.parentNode;
			if (anchor) anchor.parentNode!.insertBefore(node, anchor.nextSibling);
			else body.append(node);
			if (!node.nextSibling) body.append(Object.assign(document.createElement("p"), { innerHTML: "<br>" }));
			sync();
		}),
	);
	// a table or something from another site: added empty, then filled in the dialog
	root.querySelectorAll<HTMLButtonElement>("[data-new]").forEach((b) =>
		b.addEventListener("click", async () => {
			const sel = window.getSelection();
			const range = sel && sel.rangeCount && body.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
			const fresh: Block = b.dataset.new === "table" ? { _type: "table", _key: key(), head: true, rows: [["หัวข้อ 1", "หัวข้อ 2"], ["", ""]] } : { _type: "embed", _key: key(), url: "", title: "" };
			const block = await editBlock(fresh, true);
			if (!block) return;
			const holder = document.createElement("div");
			holder.innerHTML = specialHtml(block);
			const node = holder.firstElementChild!;
			let anchor: Node | null = range?.startContainer ?? null;
			while (anchor && anchor.parentNode !== body) anchor = anchor.parentNode;
			if (anchor) anchor.parentNode!.insertBefore(node, anchor.nextSibling);
			else body.append(node);
			if (!node.nextSibling) body.append(Object.assign(document.createElement("p"), { innerHTML: "<br>" }));
			sync();
		}),
	);
	// click a picture, file, table … in the editor to change or remove it
	body.addEventListener("click", async (e) => {
		const el = (e.target as HTMLElement).closest<HTMLElement>("[data-pt]");
		if (!el) return;
		let block: Block;
		try {
			block = JSON.parse(el.dataset.pt!);
		} catch {
			return;
		}
		const next = await editBlock(block, false);
		if (next === undefined) return;
		if (next === null) el.remove();
		else {
			const holder = document.createElement("div");
			holder.innerHTML = specialHtml(next);
			el.replaceWith(holder.firstElementChild!);
		}
		sync();
	});
}

/* ===================== editing one picture / table / embedded item ===================== */

/**
 * Dialog for a non-text item of the rich text. Resolves to the changed item, null to remove it,
 * or undefined when cancelled.
 */
function editBlock(b: Block, isNew: boolean): Promise<Block | null | undefined> {
	const d = h("dialog", { class: "adm-dialog rte-dialog" }) as HTMLDialogElement;
	const field = (label: string, input: HTMLElement, help = "") => h("div", { class: "field" }, h("label", { text: label }), input, ...(help ? [h("p", { class: "help", text: help })] : []));
	const text = (v: unknown, type = "text") => Object.assign(h("input", { type }) as HTMLInputElement, { value: v == null ? "" : String(v) });
	const area = (v: string, rows = 8) => Object.assign(h("textarea", { rows: String(rows) }) as HTMLTextAreaElement, { value: v });
	const form = h("form", { method: "dialog" });
	let read: () => Block;
	const t = b._type;
	if (t === "image") {
		const alt = text(b.alt), link = text(b.link);
		form.append(field("คำอธิบายรูป (สำหรับผู้พิการทางสายตา)", alt), field("ลิงก์เมื่อคลิกรูป (เว้นว่างได้)", link, "เช่น https://… หรือไฟล์ PDF"));
		read = () => ({ ...b, alt: alt.value.trim(), link: link.value.trim() || undefined });
	} else if (t === "file") {
		const name = text(b.filename);
		form.append(field("ชื่อไฟล์ที่แสดง", name));
		read = () => ({ ...b, filename: name.value.trim() || b.filename });
	} else if (t === "table") {
		const rows = (Array.isArray(b.rows) ? b.rows : []) as unknown[][];
		const box = area(rows.map((r) => (Array.isArray(r) ? r : []).map((c) => String(c ?? "").replace(/\n/g, " ")).join(" | ")).join("\n"), 12);
		const head = h("input", { type: "checkbox" }) as HTMLInputElement;
		head.checked = !!b.head;
		form.append(field("ตาราง: บรรทัดละหนึ่งแถว คั่นช่องด้วย |", box, "เช่น  ลำดับ | ชื่อ | เบอร์โทร"), h("label", { class: "check" }, head, "แถวแรกเป็นหัวตาราง"));
		read = () => ({ ...b, head: head.checked, rows: box.value.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split("|").map((c) => c.trim())) });
	} else if (t === "embed" || t === "video") {
		const url = area(String(b.url ?? ""), 3), title = text(b.title), height = text(b.height, "number");
		form.append(
			field(t === "video" ? "ลิงก์ไฟล์วิดีโอ (.mp4)" : "ลิงก์แบบฝัง หรือวางโค้ด <iframe> ทั้งหมด", url, "Google Calendar, Canva, YouTube, Google Forms, Looker Studio ฯลฯ ใช้ได้เฉพาะ https"),
			...(t === "embed" ? [field("ชื่อ", title), field("ความสูง (พิกเซล เว้นว่าง = สัดส่วน 16:9)", height)] : []),
		);
		read = () => {
			const v = url.value.trim();
			const isVideo = /\.(mp4|webm|m4v)(\?|$)/i.test(v) && !/<iframe/i.test(v);
			return isVideo ? { _type: "video", _key: b._key, url: v } : { _type: "embed", _key: b._key, url: v, title: title.value.trim(), height: height.value ? Number(height.value) : undefined };
		};
	} else {
		read = () => b;
	}
	const actions = h("div", { class: "rte-dialog-actions" });
	const ok = h("button", { type: "submit", class: "btn primary", value: "ok", text: isNew ? "เพิ่ม" : "บันทึก" });
	const cancel = h("button", { type: "submit", class: "btn", value: "cancel", text: "ยกเลิก" });
	actions.append(ok, cancel);
	if (!isNew) actions.append(h("button", { type: "submit", class: "btn danger", value: "remove", text: "เอาออกจากเนื้อหา", style: "margin-left:auto" }));
	form.append(actions);
	d.append(h("h3", { text: isNew ? "เพิ่ม" : "แก้ไข" }), form);
	document.body.append(d);
	return new Promise((resolve) => {
		d.addEventListener("close", () => {
			const v = d.returnValue;
			d.remove();
			resolve(v === "ok" ? read() : v === "remove" ? null : undefined);
		});
		d.showModal();
	});
}

/* ===================== small things ===================== */

function initDates() {
	document.querySelectorAll<HTMLInputElement>("input[data-thai-date]").forEach((inp) => {
		const label = inp.parentElement?.querySelector<HTMLElement>("[data-thai-label]");
		const show = () => {
			if (!label) return;
			const m = inp.value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
			label.textContent = m ? `${Number(m[3])} ${thaiMonths[Number(m[2]) - 1]} ${Number(m[1]) + 543}${m[4] ? ` เวลา ${m[4]} น.` : ""}` : "";
		};
		inp.addEventListener("input", show);
		show();
	});
	// after the labels above found their inputs: replace the browser's ค.ศ. date boxes with the พ.ศ. picker
	initThaiDates();
	document.querySelectorAll<HTMLInputElement>("input[data-color-for]").forEach((c) => {
		const id = c.dataset.colorFor!;
		const text = document.getElementById(id) as HTMLInputElement | null;
		const preview = document.querySelector<HTMLElement>(`[data-color-preview="${id}"]`);
		const swatches = [...document.querySelectorAll<HTMLButtonElement>(`[data-swatch-for="${id}"]`)];
		const show = () => {
			const v = text?.value.trim() ?? "";
			const ok = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
			if (preview) preview.style.background = ok ? v : "";
			for (const b of swatches) b.setAttribute("aria-pressed", String(b.dataset.swatch === v.toLowerCase()));
		};
		const set = (v: string) => {
			if (!text) return;
			text.value = v;
			text.dispatchEvent(new Event("input", { bubbles: true }));
			text.dispatchEvent(new Event("change", { bubbles: true }));
		};
		c.addEventListener("input", () => set(c.value));
		text?.addEventListener("input", () => {
			if (/^#[0-9a-f]{6}$/i.test(text.value)) c.value = text.value;
			show();
		});
		for (const b of swatches) b.addEventListener("click", () => set(b.dataset.swatch!));
		show();
	});
}

export function initFields() {
	document.querySelectorAll<HTMLElement>("[data-media-field]").forEach((el) => initMediaField(el));
	document.querySelectorAll<HTMLElement>("[data-reference]").forEach(initReference);
	document.querySelectorAll<HTMLElement>("[data-repeater]").forEach(initRepeater);
	document.querySelectorAll<HTMLElement>("[data-rte]").forEach(initRte);
	initDates();
}
