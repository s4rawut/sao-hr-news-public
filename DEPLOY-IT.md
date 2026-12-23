# คู่มือติดตั้งเว็บไซต์ สบท. สำหรับศูนย์เทคโนโลยีสารสนเทศ

เว็บไซต์สำนักบริหารทรัพยากรบุคคล (สบท.) สำนักงานการตรวจเงินแผ่นดิน
ระบบเต็ม: หน้าเว็บ + หลังบ้านสำหรับลงข้อมูล (CMS)

## ภาพรวมระบบ

| ส่วน | รายละเอียด |
|---|---|
| เทคโนโลยี | [Astro](https://astro.build) (server-rendered) รันบน Node.js + PostgreSQL — หลังบ้านเขียนเองในโปรเจกต์นี้ (`src/pages/admin`, `src/lib`) ไม่ใช้ EmDash แล้วตั้งแต่รุ่น 2569-11-27-3 |
| ฐานข้อมูล | **PostgreSQL** (ตั้งแต่รุ่นที่มี patch `2569-12-23-wordpress-pages.sql`) — ใช้ container `db` ที่มากับ `docker-compose.yml` หรือ PostgreSQL ของ IT เอง (`DATABASE_URL`) ถ้าไม่ตั้งทั้งสองอย่าง ระบบใช้ PostgreSQL แบบฝังในโปรแกรม (PGlite) เก็บใน `/data/pgdata` รุ่นก่อนหน้าใช้ SQLite ไฟล์ `data.db` ซึ่งระบบคัดลอกเข้า PostgreSQL ให้เองตอนเริ่มครั้งแรก (ดู "ย้ายฐานข้อมูลไป PostgreSQL") |
| ไฟล์ที่อัปโหลด | โฟลเดอร์ `uploads/` (PDF รูป วิดีโอ ประมาณ 300 MB) |
| หลังบ้าน | `https://<โดเมน>/admin` (ที่อยู่เดิม `/_emdash/admin` พาไปที่นี่ให้เอง) |
| กุญแจเข้ารหัส | ไฟล์ `.env` (**ไม่อยู่ใน Git** ส่งให้แยกต่างหาก) |

ทั้ง `data.db` และ `uploads/` อยู่ใน repository นี้แล้ว เป็นข้อมูลจริง ณ วันที่ส่งมอบ (`data.db` ใช้เป็นข้อมูลตั้งต้นของเครื่องใหม่เท่านั้น เครื่องที่ใช้งานแล้วใช้ข้อมูลของตัวเองต่อ)

## ย้ายฐานข้อมูลไป PostgreSQL (อัปเดตจากรุ่น 2569-12-01 หรือก่อนหน้า)

ข้อมูลที่ IT และผู้ใช้เพิ่มไว้ใน `data.db` ตั้งแต่ติดตั้งครั้งแรก **ย้ายไปครบทุกแถว** ระบบทำให้เองตอนเริ่ม image รุ่นใหม่ครั้งแรก:

1. สำรอง `data.db` เป็น `data.db.before-postgresql` (ใน volume เดิม)
2. รัน patch เดิมที่ยังไม่ได้รันกับ `data.db`
3. คัดลอกทุกตาราง ทุกแถว เข้า PostgreSQL ในครั้งเดียว (ถ้าผิดพลาดตรงไหน จะไม่เปลี่ยนอะไรเลย และ container จะหยุดพร้อมข้อความใน log) แล้วตรวจจำนวนแถวทุกตาราง
4. เขียนไฟล์ `data.db.moved-to-postgresql.txt` (วันเวลาที่ย้าย) หลังจากนั้นไม่ใช้ `data.db` อีก แต่ยังเก็บไว้

ขั้นตอนที่ IT ทำ:

```bash
# 0) สำรองก่อน (volume เดิมทั้ง volume)
docker run --rm -v hr-sao-data:/data -v "$PWD":/backup busybox tar czf /backup/hr-sao-data-before-postgresql.tar.gz -C /data .
# 1) โหลด image ทั้งสอง (เว็บ + PostgreSQL) จากชุดติดตั้ง — ไม่ต้องต่ออินเทอร์เน็ต
docker load -i hr-sao-<รุ่น>-amd64.tar.gz
docker load -i postgres-17-alpine-amd64.tar.gz
# 2) หยุด container เดิม
docker rm -f hr-sao-web
# 3) ใส่รหัสผ่านฐานข้อมูลใน .env (ตัวอักษรและตัวเลขเท่านั้น) แล้วเริ่มด้วย docker compose
echo "POSTGRES_PASSWORD=<ตั้งรหัสยาว ๆ>" >> .env
docker compose up -d          # ใช้ docker-compose.yml ในชุดติดตั้ง volume ข้อมูลชื่อเดิม hr-sao-data
docker compose logs -f web    # ดูบรรทัด "database: copied … rows" และ "database ready (postgresql)"
```

`docker-compose.yml` ใช้ volume ชื่อ `hr-sao-data` เดิม (ถ้า volume เดิมชื่ออื่น แก้ชื่อในไฟล์ หรือใส่ `name:` ใต้ `volumes: hr-sao-data:`) และสร้าง volume ใหม่ `hr-sao-pg` สำหรับ PostgreSQL

**ใช้ PostgreSQL ของ IT เอง:** สร้างฐานข้อมูลว่าง (UTF8, แนะนำ `--locale=C` เพื่อเรียงลำดับเหมือนเดิม) ให้ผู้ใช้หนึ่งคนเป็นเจ้าของ ใส่ `DATABASE_URL=postgres://<user>:<password>@<host>:5432/<db>` ใน `.env` แล้วรันแบบเดิมด้วย `docker run … --env-file .env …` (ไม่ต้องใช้ service `db` ใน compose) ระบบสร้างตารางและคัดลอกข้อมูลให้เอง PostgreSQL รุ่น 13 ขึ้นไป

**ถ้าไม่ตั้งทั้ง `POSTGRES_PASSWORD`/compose และ `DATABASE_URL`** (`docker run` แบบเดิม) ระบบใช้ PostgreSQL แบบฝังในโปรแกรม เก็บใน `/data/pgdata` ใช้งานได้เหมือนกัน แต่ใช้หน่วยความจำมากกว่า (~330 MB) และเปิดได้ทีละโปรแกรม (คำสั่ง `admin-set-password.mjs` ต้องหยุดเว็บก่อน) จึงแนะนำ compose

**ถ้าฐานข้อมูล PostgreSQL หายหรือว่าง** หลังย้ายแล้ว ระบบจะ**ไม่**คัดลอก `data.db` (ข้อมูลเก่า) กลับเข้าไปเอง container จะหยุดพร้อมข้อความให้กู้จากไฟล์สำรอง PostgreSQL ถ้าต้องการเริ่มจาก `data.db` จริง ๆ ให้ตั้ง `HR_REIMPORT_SQLITE=1` หนึ่งครั้ง

**ย้อนกลับรุ่นเดิม:** หยุด compose แล้วรัน image รุ่นเดิม (2569-12-01) กับ volume `hr-sao-data` ได้ทันที — ข้อมูลจะเป็น ณ ตอนย้าย (สิ่งที่แก้หลังย้ายอยู่ใน PostgreSQL เท่านั้น)

## วิธีที่ง่ายที่สุด: Docker (แนะนำ)

ไม่ต้องติดตั้ง Node.js บน server มี 2 container: `web` (เว็บ ไฟล์อัปโหลดเก็บใน volume `/data`) และ `db` (PostgreSQL เก็บใน volume `hr-sao-pg`) ตอนเริ่มครั้งแรก ระบบจะคัดลอกข้อมูล ณ วันที่ส่งมอบลงใน volume และฐานข้อมูลเอง ครั้งต่อไปจะใช้ข้อมูลเดิมต่อ ไม่เขียนทับ

ต้องมี Docker Engine 20+ (หรือ Podman) และไฟล์ `.env` ตาม `.env.example` (รุ่นที่ไม่ใช้ EmDash ไม่ต้องใช้ `EMDASH_ENCRYPTION_KEY` แล้ว แต่ใส่ไว้ก็ไม่มีผล)

**ทางที่ 1: โหลด image สำเร็จรูป** (ชุดติดตั้งที่ผู้พัฒนาส่งให้ ใช้กับ server แบบ x86-64 ได้โดยไม่ต้องต่ออินเทอร์เน็ต)
```bash
docker load -i hr-sao-<รุ่น>-amd64.tar.gz
docker load -i postgres-17-alpine-amd64.tar.gz
cp .env.example .env    # ใส่ POSTGRES_PASSWORD (และค่าอื่น)
docker compose up -d    # docker-compose.yml จากชุดติดตั้ง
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
| ดู log | `docker compose logs -f web` |
| สำรองฐานข้อมูล (ขณะระบบทำงาน) | `docker compose exec -T db pg_dump -U hrsao -Fc hrsao > hr-sao-$(date +%F).dump` |
| กู้ฐานข้อมูลจากไฟล์สำรอง | `docker compose stop web` → `docker compose exec -T db pg_restore -U hrsao -d hrsao --clean --if-exists < hr-sao-<วันที่>.dump` → `docker compose start web` |
| สำรองไฟล์อัปโหลด | `docker compose cp web:/data/uploads ./uploads-$(date +%F)` (รวม `/data/wp-content` ถ้าย้ายไฟล์ WordPress มาแล้ว) |
| อัปเดตเป็นรุ่นใหม่ (patch) | ทำตามไฟล์ `วิธีอัปเดต-patch-<รุ่น>.txt` ที่ส่งมากับ patch: สำรองข้อมูล → `docker load` → `docker rm -f hr-sao-web` → `docker run` เดิมโดยใช้ tag รุ่นใหม่ ข้อมูลใน volume `hr-sao-data` ยังอยู่ |

**Patch และการเปลี่ยนฐานข้อมูล:** ถ้ารุ่นใหม่ต้องปรับข้อมูลในฐานข้อมูลด้วย (เช่น ลำดับรายการ) จะมีไฟล์ใน `patches/` ซึ่ง container รันให้เองตอนเริ่ม ไฟล์ละครั้งเดียว และเปลี่ยนเฉพาะรายการที่ระบุ ไม่ลบหรือเขียนทับข้อมูลที่ผู้ดูแลเพิ่มไว้ ดูผลได้จาก `docker logs` (บรรทัด `apply-patches`) และดูรุ่นที่ใช้อยู่ได้จากบรรทัด `HR SAO website version` รายการเปลี่ยนแปลงแต่ละรุ่นอยู่ใน `CHANGELOG.md` ถ้าไม่ใช้ Docker ให้หยุดเว็บแล้วรัน `node scripts/apply-patches.mjs` ในโฟลเดอร์เว็บหลัง `git pull` และ build

ถ้าใช้ Docker หัวข้อ "สิ่งที่ server ต้องมี" และ "ขั้นตอนติดตั้ง" ด้านล่างข้ามได้ ส่วน "การเข้าหลังบ้านครั้งแรก" ยังต้องทำ (ใช้คำสั่ง `docker compose exec web node /app/scripts/admin-set-password.mjs <username>`)

## สิ่งที่ server ต้องมี (กรณีไม่ใช้ Docker)

- Node.js **22.16 ขึ้นไป** (ทดสอบกับ Node 24)
- PostgreSQL 13 ขึ้นไป (ใส่ `DATABASE_URL` ใน `.env`) — ถ้าไม่ใส่ ระบบใช้ PostgreSQL แบบฝังใน `./pgdata`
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

container เดียวรับสองโดเมน:

- `dev-hr-sao.audit.go.th` = เว็บ สบท. และหลังบ้าน (`/admin`) **ใช้ที่อยู่เดิมทั้งหมด ไม่ต้องแก้ proxy ของโดเมนนี้** ดูตัวอย่างหน้ารวมใหม่ก่อนเปิดใช้จริงได้ที่ `https://dev-hr-sao.audit.go.th/hr-portal/`
- `hr-sao.audit.go.th` = หน้ารวม (`/`) และหน้าเว็บย่อยที่สร้างในหลังบ้าน (`/sadi/` `/committee-home/` `/ita-home/` ฯลฯ) ส่วน `/hrmsao/…` ใช้ส่งรูป ตัวอักษร และไฟล์ของหน้าเหล่านี้ ถ้าเปิด `/hrmsao/` ในเบราว์เซอร์จะพาไป dev-hr-sao.audit.go.th

ที่อยู่อื่นทั้งหมดของ hr-sao.audit.go.th (`/contact-us/` `/sadi-mission/` `/wp-content/…` `/wp-admin/…`) ยังเป็น WordPress เดิม **ห้ามส่งทั้งโดเมนมาที่แอปนี้** เพราะหน้าที่ยังไม่ได้ย้ายและไฟล์ PDF ใน `/wp-content/uploads/` จะเปิดไม่ได้ proxy ต้องส่งชื่อโดเมนจริงมาด้วย (`Host` หรือ `X-Forwarded-Host` ตามตัวอย่าง)

วิธีทำงาน: ที่อยู่ชั้นเดียว (`/ชื่อหน้า/`) ถามแอปนี้ก่อน ถ้าแอปตอบ 404 (ไม่มีหน้านี้) ให้ส่งต่อไป WordPress ดังนั้น**เพิ่มหน้าใหม่ในหลังบ้านได้เลย ไม่ต้องแก้ proxy อีก** และถ้ายกเลิกการเผยแพร่หน้าใด หน้าเดิมใน WordPress จะกลับมาแสดงเอง

**Nginx** ใส่ใน `server { … }` ของ hr-sao.audit.go.th (เปลี่ยน 127.0.0.1:4321 เป็นเครื่องที่รัน container และใส่การเชื่อม WordPress เดิมใน `@wordpress` กับ `location /`):

```nginx
location = / {
    proxy_pass http://127.0.0.1:4321;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location ~ ^/[^/.]+/?$ {
    proxy_pass http://127.0.0.1:4321;
    proxy_intercept_errors on;
    error_page 404 502 504 = @wordpress;   # ไม่มีหน้านี้ในแอป หรือแอปหยุดอยู่
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location @wordpress {
    proxy_pass http://WORDPRESS;           # ค่าเดียวกับ location / เดิมของ WordPress
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}
location = /hrmsao { return 302 /hrmsao/; }
location ^~ /hrmsao/ {
    proxy_pass http://127.0.0.1:4321;      # ไม่มี / ต่อท้าย ต้องส่ง /hrmsao ไปด้วย
    client_max_body_size 200m;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

**Apache** ส่งต่อเมื่อเจอ 404 แบบ Nginx ไม่ได้ จึงใช้ไฟล์รายชื่อหน้า ใส่ใน `<VirtualHost>` (ต้องเปิด mod_rewrite, mod_proxy, mod_proxy_http, mod_headers):

```apache
ProxyPreserveHost On
RequestHeader set X-Forwarded-Proto "https"
RewriteEngine On
RewriteMap hrpages "txt:/etc/httpd/hr-pages.txt"
RewriteRule ^/hrmsao$ /hrmsao/ [R=302,L]
RewriteRule ^/(hrmsao/.*)?$ http://127.0.0.1:4321%{REQUEST_URI} [P,L,NE]
RewriteCond ${hrpages:$1|no} =yes
RewriteRule ^/([^/.]+)/?$ http://127.0.0.1:4321%{REQUEST_URI} [P,L,NE]
```

`/etc/httpd/hr-pages.txt` บรรทัดละหนึ่งหน้า (เพิ่มหน้าใหม่ = เพิ่มหนึ่งบรรทัด ไม่ต้อง restart):

```
sadi yes
committee-home yes
committee-ethics yes
committee-documents yes
committee-activity yes
committee-info yes
committee-contact yes
ita-home yes
ita-document yes
```

- หน้า `/hrmsao/` และหน้าเว็บย่อยที่มีในแอป เดิมใน WordPress จะถูกแทนที่ด้วยเว็บใหม่ หน้าอื่นของ สบท. เดิม (`/hrmsao-info/` `/hrmsao-form/` ฯลฯ) ยังเปิดได้
- ลิงก์แบบ `/?p=123` ของ WordPress (shortlink / ดูตัวอย่าง) จะมาที่หน้ารวมแทน
- ถ้า WordPress หรือ cache/CDN หน้าโดเมนเก็บหน้าแรกเดิมไว้ ให้ล้าง cache
- หลังบ้านอยู่ที่เดิม `https://dev-hr-sao.audit.go.th/admin` ใช้แก้ทั้งเว็บ สบท. และหน้ารวม

### ย้ายเว็บ WordPress ทั้งหมดมาที่แอปนี้ แล้วปิด WordPress (ตั้งแต่รุ่นที่มี patch `2569-12-23-wordpress-pages.sql`)

ทุกหน้าของ WordPress เดิม (65 หน้า เช่น `/welfare/` `/sadi-km/` `/hrmsao-kpi/` `/คู่มือและเอกสารที่เกี่/`) อยู่ในแอปแล้วเป็น "หน้าเว็บย่อย" ที่อยู่เดิมใช้ได้ทุกหน้า หน้าเดิมของ สบท. (`/hrmsao-form/` `/hrmsao-info/` `/dashboard/` ฯลฯ) พาไปหน้าเดียวกันที่ dev-hr-sao.audit.go.th เนื้อหาไม่ได้ฝังในโค้ด แก้ได้ทั้งหมดในหลังบ้าน ไฟล์ PDF/รูป/วิดีโอใช้ที่อยู่เดิม `/wp-content/uploads/…` ซึ่งแอปส่งให้เองเมื่อคัดลอกโฟลเดอร์มาแล้ว

1. **สำรองข้อมูลก่อน** (volume ของ container ทั้ง data.db และ uploads ตามหัวข้อ "สำรองข้อมูล") และสำรอง WordPress
2. ติดตั้ง image รุ่นใหม่ตามปกติ — patch ทำงานเองตอนเริ่ม **เพิ่มเฉพาะหน้าที่ยังไม่มี ไม่แก้ ไม่ลบข้อมูลที่ IT/ผู้ใช้เพิ่มไว้** (หน้าที่ slug ซ้ำกับที่มีอยู่จะข้าม)
3. คัดลอกโฟลเดอร์ `wp-content/uploads` ทั้งโฟลเดอร์จากเครื่อง WordPress ไปไว้ใน volume ที่ `/data/wp-content/uploads` (ตรวจขนาดก่อนด้วย `du -sh wp-content/uploads`):
   ```sh
   # บนเครื่อง WordPress
   tar -C /var/www/html/wp-content -czf wp-uploads.tar.gz uploads
   # บนเครื่องที่รัน container
   docker cp wp-uploads.tar.gz hr-sao:/data/
   docker exec -u node hr-sao sh -c 'mkdir -p /data/wp-content && tar -C /data/wp-content -xzf /data/wp-uploads.tar.gz && rm /data/wp-uploads.tar.gz'
   ```
   ตรวจ: `https://hr-sao.audit.go.th/wp-content/uploads/<ปี>/<เดือน>/<ไฟล์>.pdf` ต้องเปิดได้ (ถ้ายังไม่คัดลอก แอปจะตอบ 404 บนโดเมนนี้ เพื่อให้ proxy ส่งต่อ WordPress ได้)
4. แก้ proxy ของ hr-sao.audit.go.th ให้**ส่งทั้งโดเมน**มาที่แอป (Nginx):
   ```nginx
   location / {
       proxy_pass http://127.0.0.1:4321;
       client_max_body_size 200m;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   }
   ```
   ถ้ายังไม่พร้อมปิด WordPress ทันที ใส่ `proxy_intercept_errors on; error_page 404 = @wordpress;` ไว้ใน `location /` (และคง `location @wordpress` เดิม) ที่อยู่ที่แอปไม่มีจะไปที่ WordPress ให้ระหว่างเปลี่ยนผ่าน
   Apache: `ProxyPreserveHost On`, `RequestHeader set X-Forwarded-Proto "https"`, `ProxyPass / http://127.0.0.1:4321/` และ `ProxyPassReverse / http://127.0.0.1:4321/` (ไม่ต้องใช้ไฟล์ hr-pages.txt อีก)
5. ตรวจหน้าหลัก ๆ แล้วปิด WordPress ได้ — `/wp-admin/` `/wp-login.php` จะไม่มีอีก (แอปตอบ 404)

**หน้าใหม่และผู้ดูแลหน้า**: ผู้ดูแลระบบกด "สร้างหน้าใหม่" ในหลังบ้าน "หน้าเว็บย่อย" ตั้งที่อยู่ได้หลายชั้น (เช่น `activity/ชื่องาน` = `hr-sao.audit.go.th/activity/ชื่องาน/`) แล้วมอบหมายให้ผู้อื่นแก้ได้ที่ "ผู้ใช้และผู้ดูแล": ตั้งสิทธิ์ **ผู้ดูแลหน้าเว็บย่อย** แล้วติ๊กหน้าที่ให้ดูแล ผู้ใช้นั้นเห็นและแก้/เผยแพร่ได้เฉพาะหน้านั้นและหน้าย่อยที่ใช้เมนูร่วมกัน ไม่เห็นส่วนอื่นของหลังบ้าน

## สำรองข้อมูล

สำรองเป็นประจำ 2 อย่าง:

1. **ฐานข้อมูล PostgreSQL** ด้วย `pg_dump` (ปลอดภัยแม้ระบบกำลังทำงาน) เช่น `docker compose exec -T db pg_dump -U hrsao -Fc hrsao > hr-sao-$(date +%F).dump` หรือ `pg_dump "$DATABASE_URL" -Fc > …` ถ้าใช้ PostgreSQL แบบฝัง (`pgdata/`) ให้หยุดเว็บแล้วสำรองทั้งโฟลเดอร์ข้อมูล
2. **โฟลเดอร์ `uploads/`** ทั้งโฟลเดอร์ (และ `wp-content/` ถ้ามี)

`data.db` ไม่ใช้แล้วหลังย้ายไป PostgreSQL (เก็บไว้เป็นข้อมูล ณ วันที่ย้าย)

## การเข้าหลังบ้านครั้งแรก

หลังบ้านเข้าด้วย **ชื่อผู้ใช้ (username) + รหัสผ่าน** (ตั้งแต่รุ่น 2569-11-27-5) รหัสผ่านเก็บในฐานข้อมูลแบบ hash เท่านั้น ไม่มีรหัสฝังในโปรแกรมหรือไฟล์ตั้งค่า ครั้งแรกบน server ยังไม่มีใครมีรหัสผ่าน IT ตั้งให้ผู้ดูแลคนแรกหนึ่งครั้ง:

1. ดูรายชื่อบัญชี:
   ```bash
   docker compose exec web node /app/scripts/admin-set-password.mjs
   ```
2. ตั้งรหัสผ่านให้บัญชีผู้ดูแล (ระบบถามรหัส 2 ครั้ง พิมพ์แล้วไม่แสดงบนจอ):
   ```bash
   docker compose exec web node /app/scripts/admin-set-password.mjs admin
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

## รหัสก่อนเข้าชมเว็บไซต์

หลังบ้าน → "ตั้งค่าเว็บไซต์" → "รหัสก่อนเข้าชมเว็บไซต์" เลือก ปิด / เฉพาะเว็บทดลอง / ทุกเครื่อง ตั้งชื่อผู้ใช้และรหัสผ่านได้ (เก็บเป็น hash ในฐานข้อมูล) ค่าตั้งต้นคือ "เฉพาะเว็บทดลอง" จึงไม่มีผลกับเครื่องของ IT ถ้าเปิด "ทุกเครื่อง" ผู้เข้าชมทุกคนต้องใส่รหัส ตรวจสถานะเครื่องได้ที่ `/healthz` (ไม่ต้องใส่รหัส)

## ปัญหาที่พบบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| หน้าเว็บขึ้น แต่ล็อกอินหลังบ้านไม่ได้ / กดบันทึกแล้วขึ้น 403 | โดเมนไม่ได้อยู่ใต้ audit.go.th (ใส่ `EMDASH_SITE_URL=https://<โดเมน>`) หรือ `EMDASH_SITE_URL` ใน `.env` ไม่ตรงกับโดเมนที่เปิด หรือยังไม่ได้ตั้งรหัสผ่าน (ดู "การเข้าหลังบ้านครั้งแรก") |
| อัปโหลดไฟล์ใหญ่ไม่ได้ | ตั้ง `client_max_body_size` (หรือค่าที่เทียบเท่า) ให้ ≥ 200 MB |
| ค่าตั้งบางอย่างอ่านไม่ได้ / error เรื่องการเข้ารหัส | `EMDASH_ENCRYPTION_KEY` ไม่ใช่ค่าเดิม |
| `npm ci` ล้มเหลว | ตรวจเวอร์ชัน Node.js (ต้อง ≥ 22.16) |
| container `web` หยุดตอนเริ่ม มี `apply-patches: FAILED` ใน log | อ่านข้อความต่อท้าย: เชื่อม PostgreSQL ไม่ได้ (ตรวจ `POSTGRES_PASSWORD`/`DATABASE_URL`), ฐานข้อมูลมีตารางอื่นอยู่แล้ว (ใช้ฐานข้อมูลว่าง), หรือฐานข้อมูลว่างหลังย้ายแล้ว (กู้จากไฟล์สำรอง ดูหัวข้อ "ย้ายฐานข้อมูลไป PostgreSQL") ข้อมูลเดิมไม่ถูกแก้ |
| `the database (…/pgdata) is open in another process` | ใช้ PostgreSQL แบบฝังอยู่ และเว็บกำลังทำงาน — หยุดเว็บก่อนรันคำสั่ง หรือเปลี่ยนไปใช้ compose |

ผู้ติดต่อฝั่งเนื้อหาและระบบ: สำนักบริหารทรัพยากรบุคคล (สบท.)
