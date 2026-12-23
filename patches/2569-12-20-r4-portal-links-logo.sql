-- หน้าแรก HR SAO: โลโก้ใหม่ / สบท. ลิงก์ไปเว็บเดิมที่ dev-hr-sao.audit.go.th / ลิงก์หน่วยงานเปิดแท็บใหม่
INSERT OR IGNORE INTO media (id, filename, mime_type, size, width, height, alt, storage_key, created_at, status) VALUES ('01MHRPORTALMEDIALOGO000002', 'hr-sao-logo-2.webp', 'image/webp', 44800, 542, 560, 'โลโก้ HR SAO', 'hrportal-logo2.webp', '2026-12-20T00:00:00.000Z', 'ready');
UPDATE ec_portal_info SET logo = '{"id":"01MHRPORTALMEDIALOGO000002","provider":"local","filename":"hr-sao-logo-2.webp","mimeType":"image/webp","width":542,"height":560,"alt":"โลโก้ HR SAO","meta":{"storageKey":"hrportal-logo2.webp"}}' WHERE logo LIKE '%"hrportal-logo.webp"%';
UPDATE ec_portal_units SET url = 'https://dev-hr-sao.audit.go.th/' WHERE url = '/hrmsao/';
UPDATE ec_portal_units SET new_tab = 1;
UPDATE _emdash_fields SET label = 'ลิงก์เมื่อกด (เช่น https://...)' WHERE slug = 'url' AND collection_id = (SELECT id FROM _emdash_collections WHERE slug = 'portal_units');
