-- รหัสก่อนเข้าชมเว็บไซต์ (src/lib/site-gate.ts): เก็บเฉพาะชื่อผู้ใช้และ hash ของรหัสผ่าน (scrypt) ไม่มีรหัสในโค้ด
-- mode "demo" = เปิดเฉพาะเว็บทดลอง (DEMO_MODE=1 เช่น Render) เว็บจริงของ IT ยังเปิดปกติ
-- เปลี่ยนโหมด ชื่อผู้ใช้ รหัสผ่าน ได้ในหลังบ้าน "ตั้งค่าเว็บไซต์" — ถ้ามีค่าอยู่แล้วจะไม่เขียนทับ
INSERT INTO options (name, value) VALUES ('hr:site_gate', '{"mode": "demo", "username": "admin", "hash": "scrypt$16384$8$1$ak88ZUftcDxBsVHGFw61QQ==$GlPZ5mw8EV4kAjNvUbktHDQlrwN2Wv0/uB28FPUk9jv5xt/tFHw2ZRRxaUzwkN+nBTIKtDAP5fnYeP21esvoTg=="}') ON CONFLICT (name) DO NOTHING;
