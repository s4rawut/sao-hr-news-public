-- สถานะประกาศรับสมัคร: เลือกสีป้ายด้วยช่องสีแบบเดียวกับ "สีในปฏิทิน" (มีสีให้เลือก) แทนรายการสีแบบเลือกชื่อ (รุ่น 2569-11-30)
-- 1) สถานะที่ยังไม่มี "สีกำหนดเอง" ใส่รหัสสีที่ตรงกับชื่อสีเดิม → ป้ายบนเว็บสีเหมือนเดิมทุกอย่าง
--    สถานะที่ตั้งสีกำหนดเองไว้แล้วไม่แตะ
UPDATE ec_recruit_statuses SET custom_color = CASE color
		WHEN 'เขียว' THEN '#13804a' WHEN 'เทา' THEN '#5f7480' WHEN 'ฟ้า' THEN '#1d63c4'
		WHEN 'ม่วง' THEN '#6a3fbf' WHEN 'น้ำตาลทอง' THEN '#a35f00' WHEN 'ส้ม' THEN '#c25a00'
		WHEN 'แดง' THEN '#c62828' WHEN 'ชมพู' THEN '#c2185b' WHEN 'เขียวอมฟ้า' THEN '#0f6f87'
	END
WHERE coalesce(trim(custom_color), '') = ''
	AND color IN ('เขียว', 'เทา', 'ฟ้า', 'ม่วง', 'น้ำตาลทอง', 'ส้ม', 'แดง', 'ชมพู', 'เขียวอมฟ้า');

-- 2) ช่องสีกลายเป็นช่องหลัก "สีป้ายสถานะ" พร้อมปุ่มเลือกสี
UPDATE _emdash_fields SET
	label = 'สีป้ายสถานะ (กดเลือกสีด้านล่าง หรือพิมพ์รหัสสี เช่น #c62828)',
	widget = 'thai-date:color',
	sort_order = 1
WHERE slug = 'custom_color'
	AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'recruit_statuses');

-- 3) เอาช่อง "สีป้ายสถานะ" แบบเลือกชื่อสีออกจากฟอร์ม (คอลัมน์ color ในตารางยังอยู่ ข้อมูลไม่หาย)
DELETE FROM _emdash_fields
WHERE slug = 'color' AND type = 'select'
	AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'recruit_statuses');
