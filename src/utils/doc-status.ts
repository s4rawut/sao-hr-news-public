/**
 * "สถานะเอกสาร" of a คลังข้อมูล post (field doc_status, chosen in admin): "ใช้งาน" or "ยกเลิก" shows a
 * badge (green / red) at the end of list rows and at the top right of the document page; "ไม่แสดง" or
 * empty shows nothing. Any other value typed into the database is shown as a grey badge.
 */
export type DocStatus = { label: string; tone: "active" | "cancelled" | "other" };

export function docStatus(value: unknown): DocStatus | null {
	const label = typeof value === "string" ? value.trim() : "";
	if (!label || label === "ไม่แสดง") return null;
	return { label, tone: label === "ใช้งาน" ? "active" : label === "ยกเลิก" ? "cancelled" : "other" };
}
