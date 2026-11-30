-- เอา "ผลการดำเนินการประจำเดือน" ออก (รุ่น 2569-11-30): ผลการดำเนินการรายเดือนเพิ่มที่คลังข้อมูล หมวด บันทึกข้อความ แทน
-- ซ่อนจากเมนูหลังบ้านเท่านั้น ข้อมูลเดิม (ตาราง ec_performance) ยังอยู่ ไม่ลบ
UPDATE _emdash_collections SET hidden = 1 WHERE slug = 'performance';

-- ช่องหัวข้อของส่วนนี้ในหน้า "ข้อมูลเว็บไซต์ / หน้าแรก" ไม่ใช้แล้ว: เอาออกจากฟอร์ม (คอลัมน์และค่าเดิมยังอยู่)
DELETE FROM _emdash_fields
WHERE slug IN ('heading_performance', 'heading_performance_tab')
	AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'site_info');
