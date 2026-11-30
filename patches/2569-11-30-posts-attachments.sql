-- คลังข้อมูล: ช่อง "ไฟล์แนบเพิ่มเติม" แนบได้หลายไฟล์ไม่จำกัด (รุ่น 2569-11-30)
-- เพิ่มคอลัมน์ใหม่และคำอธิบายช่องเท่านั้น ไม่แตะข้อมูลเอกสารที่มีอยู่ ช่อง "ไฟล์แนบ" เดิมใช้ได้เหมือนเดิม
ALTER TABLE ec_posts ADD COLUMN attachments JSON;

-- เลื่อนช่องที่อยู่หลัง "ไฟล์แนบ" ลงหนึ่งตำแหน่ง เพื่อให้ช่องใหม่อยู่ใต้ "ไฟล์แนบ" ทันที
UPDATE _emdash_fields SET sort_order = sort_order + 1
WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts')
	AND sort_order > (SELECT sort_order FROM _emdash_fields WHERE slug = 'attachment'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'))
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'attachments'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'));

INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, validation, sort_order)
SELECT '01MHRPOSTATTACHMENTS000001', c.id, 'attachments',
	'ไฟล์แนบเพิ่มเติม (เพิ่มได้ไม่จำกัด เรียงลำดับได้ — กด "อัปโหลดหลายไฟล์" เพื่อเลือกหลายไฟล์พร้อมกัน)',
	'repeater', 'JSON', 0,
	'{"subFields":[{"slug":"file","label":"ไฟล์","type":"file","required":true},{"slug":"name","label":"ชื่อที่แสดงบนเว็บ (เว้นว่าง = ใช้ชื่อไฟล์)","type":"string"}]}',
	coalesce((SELECT sort_order FROM _emdash_fields WHERE slug = 'attachment' AND collection_id = c.id), 2) + 1
FROM _emdash_collections c
WHERE c.slug = 'posts'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'attachments' AND collection_id = c.id);
