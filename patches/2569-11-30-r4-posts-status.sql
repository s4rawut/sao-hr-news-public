-- คลังข้อมูล: ช่อง "สถานะเอกสาร" เลือกได้ ไม่แสดง / ใช้งาน / ยกเลิก (รุ่น 2569-11-30)
-- เอกสารที่มีอยู่ทั้งหมดได้ค่า "ไม่แสดง" → หน้าเว็บเหมือนเดิมจนกว่าจะเลือกสถานะในหลังบ้าน
ALTER TABLE ec_posts ADD COLUMN doc_status TEXT DEFAULT 'ไม่แสดง';

-- ช่องใหม่อยู่ใต้ "วันที่" ทันที: เลื่อนช่องที่อยู่หลัง "วันที่" ลงหนึ่งตำแหน่ง
UPDATE _emdash_fields SET sort_order = sort_order + 1
WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts')
	AND sort_order > (SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_date'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'))
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'doc_status'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'));

INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, default_value, validation, sort_order)
SELECT '01MHRPOSTDOCSTATUS00000001', c.id, 'doc_status',
	'สถานะเอกสาร (ไม่แสดง = ไม่มีป้ายสถานะ / ใช้งาน = ป้ายสีเขียว / ยกเลิก = ป้ายสีแดง แสดงท้ายรายการและมุมขวาบนของหน้าเอกสาร)',
	'select', 'TEXT', 1, '"ไม่แสดง"',
	'{"options":["ไม่แสดง","ใช้งาน","ยกเลิก"]}',
	coalesce((SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_date' AND collection_id = c.id), 1) + 1
FROM _emdash_collections c
WHERE c.slug = 'posts'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'doc_status' AND collection_id = c.id);
