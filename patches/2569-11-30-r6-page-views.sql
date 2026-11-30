-- สถิติผู้เข้าชมแต่ละหน้า (รุ่น 2569-11-30): หลังบ้าน → สถิติผู้เข้าชม และจำนวนผู้เข้าชมในหน้าเอกสารคลังข้อมูล
-- สร้างตารางใหม่เท่านั้น ไม่แตะข้อมูลเดิม
-- ยอดรวมต่อวันต่อหน้า: views = จำนวนครั้งที่เปิด, visitors = จำนวนคน (คนเดิมเปิดหน้าเดิมซ้ำในวันเดียวกันนับ 1)
-- path '*' = ทั้งเว็บไซต์ (คนเดียวเปิดหลายหน้าในวันเดียวกันนับ 1)
CREATE TABLE IF NOT EXISTS _hr_page_views (
	day TEXT NOT NULL,
	path TEXT NOT NULL,
	views INTEGER NOT NULL DEFAULT 0,
	visitors INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (day, path)
);
CREATE INDEX IF NOT EXISTS idx_hr_page_views_path ON _hr_page_views (path, day);

-- ใช้กันนับซ้ำภายในวันเดียวกันเท่านั้น (รหัสสุ่มจากคุกกี้ ไม่ใช่ข้อมูลส่วนบุคคล) ข้อมูลเก่ากว่า 2 วันถูกลบเอง
CREATE TABLE IF NOT EXISTS _hr_page_seen (
	day TEXT NOT NULL,
	path TEXT NOT NULL,
	vid TEXT NOT NULL,
	PRIMARY KEY (day, path, vid)
);
CREATE INDEX IF NOT EXISTS idx_hr_page_seen_vid ON _hr_page_seen (day, vid);

-- ชื่อหน้าล่าสุดของแต่ละ path ใช้แสดงในรายงาน
CREATE TABLE IF NOT EXISTS _hr_page_titles (
	path TEXT PRIMARY KEY,
	title TEXT,
	updated_at TEXT
);
