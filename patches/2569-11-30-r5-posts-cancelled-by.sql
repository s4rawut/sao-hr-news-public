-- คลังข้อมูล: "ยกเลิกโดย" และ "รายละเอียดสถานะ" ของแต่ละเอกสาร (รุ่น 2569-11-30)
-- เลือกในเอกสารฉบับเดิมว่าถูกยกเลิก/ใช้แทนโดยเอกสารฉบับใด → หน้าเอกสารฉบับเดิมขึ้น "ยกเลิกโดย …"
-- และหน้าเอกสารฉบับใหม่ขึ้น "ฉบับนี้ยกเลิก / ใช้แทน …" เอง เพิ่มช่องเท่านั้น ไม่แตะข้อมูลเดิม
INSERT INTO _emdash_relations (id, slug, parent_collection, child_collection, parent_label, child_label, parent_label_singular, child_label_singular, created_at, updated_at)
SELECT '01MHRPOSTSCANCELLEDBY00001', 'posts_cancelled_by', 'posts', 'posts', 'เอกสารที่ถูกยกเลิก', 'ยกเลิกโดย', 'เอกสาร', 'เอกสาร',
	strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE NOT EXISTS (SELECT 1 FROM _emdash_relations WHERE slug = 'posts_cancelled_by');

ALTER TABLE ec_posts ADD COLUMN status_note TEXT;

-- สองช่องใหม่อยู่ใต้ "สถานะเอกสาร" ทันที
UPDATE _emdash_fields SET sort_order = sort_order + 2
WHERE collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts')
	AND sort_order > (SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_status'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'))
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'cancelled_by'
		AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'posts'));

INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, validation, sort_order)
SELECT '01MHRPOSTCANCELLEDBY000001', c.id, 'cancelled_by',
	'ยกเลิกโดย (เลือกเอกสารฉบับใหม่ที่ยกเลิกหรือใช้แทนฉบับนี้ — หน้าเอกสารฉบับนี้จะขึ้น "ยกเลิกโดย …" และหน้าฉบับใหม่จะขึ้น "ฉบับนี้ยกเลิก / ใช้แทน …" เอง)',
	'reference', 'TEXT', 0,
	'{"targetCollection":"posts","relation":"posts_cancelled_by","relationSide":"parent"}',
	coalesce((SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_status' AND collection_id = c.id), 2) + 1
FROM _emdash_collections c
WHERE c.slug = 'posts'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'cancelled_by' AND collection_id = c.id);

INSERT INTO _emdash_fields (id, collection_id, slug, label, type, column_type, required, sort_order)
SELECT '01MHRPOSTSTATUSNOTE0000001', c.id, 'status_note',
	'รายละเอียดสถานะ (ถ้ามี แสดงในหน้าเอกสาร เช่น "ยกเลิกเฉพาะข้อ 3" หรือ "ยกเลิกโดยประกาศ … ลงวันที่ …" กรณีฉบับใหม่ไม่มีในเว็บ)',
	'text', 'TEXT', 0,
	coalesce((SELECT sort_order FROM _emdash_fields WHERE slug = 'doc_status' AND collection_id = c.id), 2) + 2
FROM _emdash_collections c
WHERE c.slug = 'posts'
	AND NOT EXISTS (SELECT 1 FROM _emdash_fields WHERE slug = 'status_note' AND collection_id = c.id);
