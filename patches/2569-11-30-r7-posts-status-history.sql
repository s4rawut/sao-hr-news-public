-- คลังข้อมูล: "ประวัติสถานะเอกสาร" (รุ่น 2569-11-30) — เพิ่มได้หลายรายการ แต่ละรายการมี
-- วันที่ / การดำเนินการ (ใช้งาน, ยกเลิก, ยกเลิกบางส่วน, แก้ไขเพิ่มเติม, กลับมาใช้งาน) / ตามเอกสาร / รายละเอียด
-- ใช้แทนช่อง "ยกเลิกโดย": รายการที่เลือกไว้ในช่องนั้นถูกย้ายมาเป็นประวัติ "ยกเลิก" ให้เอง ไม่มีข้อมูลหาย
ALTER TABLE ec_posts ADD COLUMN status_history JSON;

-- ย้าย "ยกเลิกโดย" ที่มีอยู่ → ประวัติสถานะ
UPDATE ec_posts SET status_history = (
	SELECT json_group_array(json_object('action', 'ยกเลิก', 'by', c.id))
	FROM _emdash_content_references r
	JOIN _emdash_relations l ON l.id = r.relation_id AND l.slug = 'posts_cancelled_by'
	JOIN ec_posts c ON coalesce(c.translation_group, c.id) = r.child_group
	WHERE r.parent_group = coalesce(ec_posts.translation_group, ec_posts.id)
)
WHERE status_history IS NULL AND EXISTS (
	SELECT 1 FROM _emdash_content_references r
	JOIN _emdash_relations l ON l.id = r.relation_id AND l.slug = 'posts_cancelled_by'
	WHERE r.parent_group = coalesce(ec_posts.translation_group, ec_posts.id)
);

-- ช่องใหม่อยู่ตำแหน่งเดิมของ "ยกเลิกโดย" แล้วเอาช่อง "ยกเลิกโดย" ออกจากฟอร์ม (ข้อมูลเดิมยังอยู่ในฐานข้อมูล)
INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, validation, sort_order)
SELECT '01MHRPOSTSTATUSHISTORY0001', c.id, 'status_history',
	'ประวัติสถานะเอกสาร (เพิ่มได้หลายรายการ เช่น ยกเลิกโดยฉบับหนึ่ง แล้วกลับมาใช้งานตามอีกฉบับ — เลือก "ตามเอกสาร" แล้วหน้าเอกสารฉบับนั้นจะขึ้นลิงก์กลับมาเอง อย่าลืมเลือก "สถานะเอกสาร" ปัจจุบันด้านบนให้ตรงกับรายการล่าสุด)',
	'repeater', 'JSON', 0,
	'{"subFields":[{"slug":"date","label":"วันที่","type":"date"},{"slug":"action","label":"การดำเนินการ","type":"select","required":true,"options":["ใช้งาน","ยกเลิก","ยกเลิกบางส่วน","แก้ไขเพิ่มเติม","กลับมาใช้งาน"]},{"slug":"by","label":"ตามเอกสาร (พิมพ์ค้นหาชื่อหรือเลขที่ เว้นว่างได้)","type":"post"},{"slug":"note","label":"รายละเอียด (ถ้ามี)","type":"text"}]}',
	coalesce((SELECT sort_order FROM _emdash_fields WHERE slug = 'cancelled_by' AND collection_id = c.id),
		(SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_status' AND collection_id = c.id) + 1, 3)
FROM _emdash_collections c
WHERE c.slug = 'posts'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'status_history' AND collection_id = c.id);

DELETE FROM _emdash_fields
WHERE slug = 'cancelled_by' AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts');
