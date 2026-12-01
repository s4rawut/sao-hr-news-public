-- เอา "Tags" (แท็ก) ออก (รุ่น 2569-11-30): เป็นหมวดตัวอย่างจากชุดเริ่มต้น มีแค่ Starter / Example ไม่ได้ใช้งาน
-- ลบเฉพาะแท็ก (ตัวแท็ก การผูกกับเอกสาร และนิยาม) เอกสารในคลังข้อมูลและหมวดหมู่อื่นไม่แตะ
DELETE FROM content_taxonomies WHERE taxonomy_id IN (SELECT id FROM taxonomies WHERE name = 'tag');
DELETE FROM taxonomies WHERE name = 'tag';
DELETE FROM _emdash_taxonomy_def_groups WHERE name = 'tag';
DELETE FROM _emdash_taxonomy_defs WHERE name = 'tag';
