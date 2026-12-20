# คู่มือติดตั้งเว็บไซต์ สบท. สำหรับศูนย์เทคโนโลยีสารสนเทศ

เว็บไซต์สำนักบริหารทรัพยากรบุคคล (สบท.) สำนักงานการตรวจเงินแผ่นดิน
ระบบเต็ม: หน้าเว็บ + หลังบ้านสำหรับลงข้อมูล (CMS)

## ภาพรวมระบบ

| ส่วน | รายละเอียด |
|---|---|
| เทคโนโลยี | [Astro](https://astro.build) (server-rendered) รันบน Node.js + SQLite — หลังบ้านเขียนเองในโปรเจกต์นี้ (`src/pages/admin`, `src/lib`) ไม่ใช้ EmDash แล้วตั้งแต่รุ่น 2569-11-27-3 |
| ฐานข้อมูล | SQLite ไฟล์เดียว: `data.db` (ข้อมูลทั้งหมด: ข้อความ การตั้งค่า เมนู ผู้ใช้) |
| ไฟล์ที่อัปโหลด | โฟลเดอร์ `uploads/` (PDF รูป วิดีโอ ประมาณ 300 MB) |
| หลังบ้าน | `https://<โดเมน>/admin` (ที่อยู่เดิม `/_emdash/admin` พาไปที่นี่ให้เอง) |
| กุญแจเข้ารหัส | ไฟล์ `.env` (**ไม่อยู่ใน Git** ส่งให้แยกต่างหาก) |

ทั้ง `data.db` และ `uploads/` อยู่ใน repository นี้แล้ว เป็นข้อมูลจริง ณ วันที่ส่งมอบ

## วิธีที่ง่ายที่สุด: Docker (แนะนำ)

ระบบทั้งหมดอยู่ใน container เดียว ไม่ต้องติดตั้ง Node.js บน server ข้อมูล (ฐานข้อมูล ไฟล์อัปโหลด ตัวนับผู้เข้าชม) เก็บใน volume `/data` ตอนเริ่มครั้งแรก ระบบจะคัดลอกข้อมูล ณ วันที่ส่งมอบลงใน volume เอง ครั้งต่อไปจะใช้ข้อมูลใน volume ต่อ ไม่เขียนทับ

ต้องมี Docker Engine 20+ (หรือ Podman) และไฟล์ `.env` ตาม `.env.example` (รุ่นที่ไม่ใช้ EmDash ไม่ต้องใช้ `EMDASH_ENCRYPTION_KEY` แล้ว แต่ใส่ไว้ก็ไม่มีผล)

**ทางที่ 1: โหลด image สำเร็จรูป** (ไฟล์ `hr-sao-web-amd64.tar.gz` ที่ผู้พัฒนาส่งให้ ใช้กับ server แบบ x86-64 ได้โดยไม่ต้องต่ออินเทอร์เน็ต)
```bash
docker load -i hr-sao-web-amd64.tar.gz
docker run -d --name hr-sao-web --restart unless-stopped \
  --env-file .env -e HOST=0.0.0.0 -e PORT=4321 \
  -p 4321:4321 -v hr-sao-data:/data hr-sao-web:latest
```

**ทางที่ 2: build จาก repository นี้** (ต้องออกอินเทอร์เน็ตได้ตอน build)
```bash
git clone <repository-url> hr-sao-site && cd hr-sao-site
cp .env.example .env    # แล้วแก้ค่าใน .env
docker compose up -d --build
```

จากนั้นตั้ง reverse proxy (HTTPS) ชี้ไปที่พอร์ต 4321 ตามหัวข้อ "Reverse proxy" ด้านล่าง และตั้ง `EMDASH_SITE_URL` ใน `.env` ให้ตรงกับโดเมนจริง

**ที่อยู่เว็บ:** ตั้งแต่รุ่น 2569-11-26-2 ระบบใช้โดเมนที่ผู้ใช้เปิดเข้ามาเอง (เฉพาะโดเมนใต้ `audit.go.th`) ไม่ต้องตั้ง `EMDASH_SITE_URL` และเปลี่ยนโดเมนได้โดยไม่ต้องแก้ `.env` ถ้า proxy ไม่ส่งชื่อโดเมนมา (ส่ง `Host` เป็น localhost และไม่มี `X-Forwarded-Host`) ระบบใช้ค่าสำรอง `https://dev-hr-sao.audit.go.th` ที่ใส่ไว้ใน image ถ้าใส่ `EMDASH_SITE_URL` ใน `.env` ระบบจะใช้ค่านั้นค่าเดียวเสมอ ดูค่าที่ใช้อยู่ได้จากบรรทัด `Site URL:` ใน `docker logs`

| งาน | คำสั่ง |
|---|---|
| ดู log | `docker logs -f hr-sao-web` |
| สำรองฐานข้อมูล (ขณะระบบทำงาน) | `docker exec hr-sao-web node -e "new (require('node:sqlite').DatabaseSync)('data.db').exec(\"VACUUM INTO 'backup.db'\")" && docker cp hr-sao-web:/data/backup.db ./backup-$(date +%F).db` |
| สำรองไฟล์อัปโหลด | `docker cp hr-sao-web:/data/uploads ./uploads-$(date +%F)` |
| อัปเดตเป็นรุ่นใหม่ (patch) | ทำตามไฟล์ `วิธีอัปเดต-patch-<รุ่น>.txt` ที่ส่งมากับ patch: สำรองข้อมูล → `docker load` → `docker rm -f hr-sao-web` → `docker run` เดิมโดยใช้ tag รุ่นใหม่ ข้อมูลใน volume `hr-sao-data` ยังอยู่ |

**Patch และการเปลี่ยนฐานข้อมูล:** ถ้ารุ่นใหม่ต้องปรับข้อมูลในฐานข้อมูลด้วย (เช่น ลำดับรายการ) จะมีไฟล์ใน `patches/` ซึ่ง container รันให้เองตอนเริ่ม ไฟล์ละครั้งเดียว และเปลี่ยนเฉพาะรายการที่ระบุ ไม่ลบหรือเขียนทับข้อมูลที่ผู้ดูแลเพิ่มไว้ ดูผลได้จาก `docker logs` (บรรทัด `apply-patches`) และดูรุ่นที่ใช้อยู่ได้จากบรรทัด `HR SAO website version` รายการเปลี่ยนแปลงแต่ละรุ่นอยู่ใน `CHANGELOG.md` ถ้าไม่ใช้ Docker ให้หยุดเว็บแล้วรัน `node scripts/apply-patches.mjs` ในโฟลเดอร์เว็บหลัง `git pull` และ build

ถ้าใช้ Docker หัวข้อ "สิ่งที่ server ต้องมี" และ "ขั้นตอนติดตั้ง" ด้านล่างข้ามได้ ส่วน "การเข้าหลังบ้านครั้งแรก" ยังต้องทำ (ใช้คำสั่ง `docker exec -it hr-sao-web node /app/scripts/admin-set-password.mjs <username>`)

## สิ่งที่ server ต้องมี (กรณีไม่ใช้ Docker)

- Node.js **22.16 ขึ้นไป** (ทดสอบกับ Node 24)
- npm (มากับ Node.js)
- พื้นที่ดิสก์อย่างน้อย 2 GB (รวม node_modules และไฟล์อัปโหลดในอนาคต)
- Reverse proxy ที่ทำ HTTPS (Nginx / Apache / IIS)
- ระบบไฟล์รองรับชื่อไฟล์ UTF-8 (มีชื่อไทยบางส่วน)

## ขั้นตอนติดตั้ง

```bash
git clone <repository-url> hr-sao-site
cd hr-sao-site

# 1) ตั้งค่า
cp .env.example .env
#    แก้ .env:
#    - EMDASH_ENCRYPTION_KEY = ค่าที่ได้รับแยกจากผู้พัฒนา (ต้องเป็นค่าเดิม)
#    - EMDASH_SITE_URL      = https://<โดเมนจริง>
#    - PORT / HOST          = พอร์ตที่ Node ฟัง (เช่น 4321 / 127.0.0.1)

# 2) ติดตั้งและ build
npm ci
npm run build

# 3) รัน
npm start            # = node ./dist/server/entry.mjs
```

เปิด `http://127.0.0.1:4321` บน server เพื่อตรวจว่าหน้าแรกขึ้น

### ให้รันอัตโนมัติ (ตัวอย่าง systemd)

```ini
# /etc/systemd/system/hr-sao.service
[Unit]
Description=HR SAO website
After=network.target

[Service]
WorkingDirectory=/opt/hr-sao-site
EnvironmentFile=/opt/hr-sao-site/.env
ExecStart=/usr/bin/node ./dist/server/entry.mjs
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

ผู้ใช้ที่รันต้อง **เขียนได้** ใน `data.db` (รวมไฟล์ `data.db-wal`, `data.db-shm` ที่ SQLite สร้างข้างกัน) และใน `uploads/`

### Reverse proxy (ตัวอย่าง Nginx)

```nginx
server {
    server_name hr.example.go.th;
    client_max_body_size 200m;          # ระบบรับไฟล์อัปโหลดได้ถึง 200 MB

    location / {
        proxy_pass http://127.0.0.1:4321;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

### ใช้โดเมนร่วมกับ WordPress (hr-sao.audit.go.th)

`hr-sao.audit.go.th/` (หน้ารวม) และ `/hrmsao/…` (เว็บ สบท.) มาที่แอปนี้ ที่อยู่อื่นทั้งหมด (`/sadi/` `/committee-home/` `/ita-home/` `/contact-us/` `/wp-content/…` `/wp-admin/…`) ยังเป็น WordPress เดิม **ห้ามส่งทั้งโดเมนมาที่แอปนี้** เพราะหน้าของหน่วยงานอื่นและไฟล์ PDF ใน `/wp-content/uploads/` จะเปิดไม่ได้

ใส่ 3 ส่วนนี้ใน `server { … }` ของ hr-sao.audit.go.th ก่อน location ของ WordPress (เปลี่ยน 127.0.0.1:4321 เป็นเครื่องที่รัน container):

```nginx
location = / {
    proxy_pass http://127.0.0.1:4321;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location = /hrmsao { return 302 /hrmsao/; }
location ^~ /hrmsao/ {
    proxy_pass http://127.0.0.1:4321;   # ไม่มี / ต่อท้าย ต้องส่ง /hrmsao ไปด้วย
    client_max_body_size 200m;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

- หน้า `/hrmsao/` เดิมใน WordPress จะถูกแทนที่ด้วยเว็บใหม่ หน้าอื่นของ สบท. เดิม (`/hrmsao-info/` `/hrmsao-form/` ฯลฯ) ยังเปิดได้
- ลิงก์แบบ `/?p=123` ของ WordPress (shortlink / ดูตัวอย่าง) จะมาที่หน้ารวมแทน
- ถ้า WordPress หรือ cache/CDN หน้าโดเมนเก็บหน้าแรกเดิมไว้ ให้ล้าง cache
- `dev-hr-sao.audit.go.th` ใช้ต่อได้ หรือพาไปที่ใหม่: `return 302 https://hr-sao.audit.go.th/hrmsao$request_uri;` (ลิงก์ที่มี /hrmsao อยู่แล้วให้ใช้ `$request_uri` เฉย ๆ)
- หลังย้าย ผู้ดูแลเข้าหลังบ้านที่ `https://hr-sao.audit.go.th/hrmsao/admin` (ต้องเข้าสู่ระบบใหม่)

## สำรองข้อมูล

สำรองเป็นประจำ 2 อย่าง:

1. **ฐานข้อมูล** ใช้คำสั่งนี้ (ปลอดภัยแม้ระบบกำลังทำงาน):
   ```bash
   sqlite3 data.db ".backup backup-$(date +%F).db"
   ```
2. **โฟลเดอร์ `uploads/`** ทั้งโฟลเดอร์

อย่าคัดลอก `data.db` ตรง ๆ ขณะระบบทำงาน เพราะข้อมูลล่าสุดอาจยังอยู่ใน `data.db-wal`

## การเข้าหลังบ้านครั้งแรก

หลังบ้านเข้าด้วย **ชื่อผู้ใช้ (username) + รหัสผ่าน** (ตั้งแต่รุ่น 2569-11-27-5) รหัสผ่านเก็บในฐานข้อมูลแบบ hash เท่านั้น ไม่มีรหัสฝังในโปรแกรมหรือไฟล์ตั้งค่า ครั้งแรกบน server ยังไม่มีใครมีรหัสผ่าน IT ตั้งให้ผู้ดูแลคนแรกหนึ่งครั้ง:

1. ดูรายชื่อบัญชี:
   ```bash
   docker exec hr-sao-web node /app/scripts/admin-set-password.mjs
   ```
2. ตั้งรหัสผ่านให้บัญชีผู้ดูแล (ระบบถามรหัส 2 ครั้ง พิมพ์แล้วไม่แสดงบนจอ):
   ```bash
   docker exec -it hr-sao-web node /app/scripts/admin-set-password.mjs admin
   ```
   หรือสร้างบัญชีผู้ดูแลใหม่: `... admin-set-password.mjs <username> --new-admin`
3. แจ้งชื่อผู้ใช้และรหัสผ่านให้ผู้ดูแลทางช่องทางส่วนตัว ผู้ดูแลเข้า `https://<โดเมน>/admin` แล้วเปลี่ยนรหัสเองได้ที่ "บัญชีของฉัน"
4. จากนั้นผู้ดูแลเพิ่มคนอื่นเองที่เมนู **ผู้ใช้และผู้ดูแล** (ใส่ชื่อผู้ใช้ ชื่อที่แสดง สิทธิ์ รหัสผ่าน) และตั้งรหัสใหม่ให้คนที่ลืมรหัสได้เอง ใช้คำสั่งในข้อ 2 อีกครั้งเฉพาะเมื่อผู้ดูแลทุกคนลืมรหัส

ใส่รหัสผิด 5 ครั้ง บัญชีนั้นจะถูกล็อก 15 นาที (คำสั่งในข้อ 2 ปลดล็อกให้ด้วย) ควรเปิดหลังบ้านผ่าน `https://` เสมอ

## อัปเดตโค้ดในอนาคต

```bash
git pull
npm ci
npm run build
sudo systemctl restart hr-sao
```

**ระวัง:** repository นี้มี `data.db` และ `uploads/` ของวันส่งมอบอยู่ด้วย หลังเปิดใช้งานจริง ข้อมูลบน server จะเปลี่ยนไปเรื่อย ๆ อย่าให้ `git pull` เขียนทับไฟล์ข้อมูลบน server
**แนะนำ:** หลังติดตั้งครั้งแรก รัน `git update-index --skip-worktree data.db` หรือเก็บข้อมูลจริงไว้นอกโฟลเดอร์โค้ด

## ใช้งานบนเครือข่ายภายใน (Intranet)

ตัวเว็บทำงานได้โดยไม่ต้องต่ออินเทอร์เน็ต ฟอนต์ (K2D, Noto Serif Thai, Prompt) อยู่ใน `public/fonts/` และไลบรารีของหน้า dashboard อยู่ใน `public/vendor/` ทั้งหมดเก็บไว้ในเครื่องแล้ว ไฟล์ที่อัปโหลดไว้ทั้งหมดอยู่ใน `uploads/` และเนื้อหาอยู่ใน `data.db`

**ตอนติดตั้ง:** `npm ci` ต้องดาวน์โหลดแพ็กเกจจาก npm registry ถ้า server ออกอินเทอร์เน็ตไม่ได้ ให้เลือกทางใดทางหนึ่ง
- ใช้ npm mirror ภายในองค์กร
- หรือรัน `npm ci && npm run build` บนเครื่องที่ต่ออินเทอร์เน็ตได้และใช้ OS / สถาปัตยกรรมเดียวกับ server แล้วคัดลอกทั้งโฟลเดอร์ (รวม `node_modules/` และ `dist/`) ไปที่ server

**ส่วนที่ต้องให้เครื่องผู้ใช้ออกอินเทอร์เน็ตได้:** ส่วนเหล่านี้เป็นลิงก์หรือข้อมูลบนบริการภายนอกโดยธรรมชาติ ตัวเว็บยังเปิดได้ แต่ส่วนนั้นจะใช้ไม่ได้
| ส่วน | บริการภายนอก |
|---|---|
| หน้า `/dashboards/dpis6-attendance.html` (สถิติการลงเวลา DPIS6) | ดึงข้อมูลจาก Google Sheets |
| ลิงก์แบบฟอร์ม / แบบสำรวจ | Google Forms (forms.gle), Google Drive |
| รายงาน dashboard บางรายการ | Looker Studio |
| วิดีโอในหน้าผลงาน | YouTube |
| ลิงก์ไปเว็บ สตง. | audit.go.th, dpis6.audit.go.th |

## ปัญหาที่พบบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| หน้าเว็บขึ้น แต่ล็อกอินหลังบ้านไม่ได้ / กดบันทึกแล้วขึ้น 403 | โดเมนไม่ได้อยู่ใต้ audit.go.th (ใส่ `EMDASH_SITE_URL=https://<โดเมน>`) หรือ `EMDASH_SITE_URL` ใน `.env` ไม่ตรงกับโดเมนที่เปิด หรือยังไม่ได้ตั้งรหัสผ่าน (ดู "การเข้าหลังบ้านครั้งแรก") |
| อัปโหลดไฟล์ใหญ่ไม่ได้ | ตั้ง `client_max_body_size` (หรือค่าที่เทียบเท่า) ให้ ≥ 200 MB |
| ค่าตั้งบางอย่างอ่านไม่ได้ / error เรื่องการเข้ารหัส | `EMDASH_ENCRYPTION_KEY` ไม่ใช่ค่าเดิม |
| `npm ci` ล้มเหลว | ตรวจเวอร์ชัน Node.js (ต้อง ≥ 22.16) |

ผู้ติดต่อฝั่งเนื้อหาและระบบ: สำนักบริหารทรัพยากรบุคคล (สบท.)
