# HR SAO website — notes for developers / AI agents

Astro (server-rendered, Node adapter) + PostgreSQL (SQLite until 2569-12; data.db is now only the seed
copied in on a first start). The admin is part of this project — **EmDash is no
longer used** (removed in 2569-11-27-3). The database still has EmDash's table layout
(`ec_<collection>`, `_emdash_collections`, `_emdash_fields`, `taxonomies`, `content_taxonomies`,
`_emdash_menu_items`, `media`, `users`, `credentials` …) so live data needed no migration.

## Commands

```bash
npm run dev       # http://localhost:4321  (admin: /admin)
npm run build     # production build → dist/
node scripts/admin-set-password.mjs <username>            # set an admin password (hash in users.password_hash)
node scripts/apply-patches.mjs                            # database patches in patches/
```

## Where things are

| Path | What |
| --- | --- |
| `src/lib/cms/` | reading content: `getEmDashCollection`, `getEmDashEntry`, taxonomies, menus, settings, media serving, Portable Text → HTML. Names kept from EmDash so pages did not change. |
| `src/lib/admin/` | admin logic: username + password sign-in (scrypt hashes, lockout, signed session cookie — all state in the DB), saving entries, media uploads, menus |
| `src/pages/admin/` | admin pages (list / edit any collection, media, menus, categories, users, settings) |
| `src/admin/` | admin layout, CSS, field widgets (`FieldInput.astro`, `fields-client.ts`) |
| `src/lib/cms/home-layout.ts` | homepage arrangement (order / shown / width) in options `hr:home_layout`, edited at /admin/home |
| `src/utils/base.ts` | on dev-hr-sao.audit.go.th (`SITE_HOST`) the สบท. site is at plain paths; on every other host `/` is the landing page `src/pages/hr-portal/` and the site is under `/hrmsao` |
| `src/lib/cms/db.ts` | database = PostgreSQL. Same sync API (get/all/run/tx with `?`): statements go to a worker thread (`scripts/db-worker.mjs`) that holds one connection; the caller waits (Atomics), so order and transactions behave as with SQLite. `src/lib/cms/sql-pg.ts` translates `?`→`$n`, LIKE→ILIKE, ORDER BY null placement, INSERT OR IGNORE, datetime('now'), `IS ?`. Write anything else for PostgreSQL directly. Columns: bigint / double precision / text COLLATE "C"; booleans and counts come back as numbers |
| `scripts/db-backend.mjs` | `DATABASE_URL` → `pg`; unset → PGlite in ./pgdata (one process only, lock file). `prepare()`: first time copies ./data.db (after its pending SQLite patches) into PostgreSQL in one transaction, then runs `patches/pg/*.sql`. Set `HR_SQL_DEBUG=1` to log failing SQL |
| `src/pages/hr-portal/[...page].astro` | pages at the domain root (portal_pages; multi-level slug; `redirect_url` sends old addresses elsewhere). All old WordPress pages were imported by patch `2569-12-23-wordpress-pages.sql` (converter kept outside the repo; re-running it is not needed) |
| `src/lib/site-gate.ts` | password page in front of the whole site (first thing in `src/middleware.ts`); config only in options `hr:site_gate` {mode off/demo/all, username, scrypt hash}, edited in admin settings; `/healthz` stays open |
| `src/lib/admin/page-editors.ts` | role 25 "ผู้ดูแลหน้าเว็บย่อย": table `_hr_page_editors`; may open only assigned pages + pages whose `menu_from` is an assigned slug (guard in `src/middleware.ts`) |
| `src/lib/cms/media.ts` `serveWpUpload` | old `/wp-content/uploads/…` addresses, served from `<data>/wp-content/uploads`; missing file: 404 on hr-sao.audit.go.th (proxy may fall back to WordPress), redirect to it elsewhere |
| `src/middleware.ts` | serves uploads at `/_emdash/api/media/file/<key>`, guards `/admin` |
| `patches/` | SQL patches applied once on container start (see patches/README.md) |

## Rules

- Write site paths without the prefix (`/posts/x`, `/admin`) in pages, redirects and content:
  `scripts/public-origin.mjs` removes `/hrmsao` from requests and the middleware adds it to the HTML
  and to redirects. Browser scripts (`fetch`, built HTML), cookies (`path: cookiePath()`) and full addresses must
  use `withBase()`; JSON is not rewritten. CSS files use relative `url(…)`. The server must
  run with `--import ./scripts/public-origin.mjs` (npm scripts and the Dockerfile do).

- Collections and fields are defined in `_emdash_collections` / `_emdash_fields`; the admin builds its
  forms from them. Add a field = a patch that adds the column to `ec_<collection>` and a row in
  `_emdash_fields`.
- Saving an entry without changes must not change stored values (tested); keep that when editing
  `src/lib/admin/content.ts`.
- Dates from the date widget are stored as the calendar day at 00:00 UTC (`2026-11-15T00:00:00.000Z`).
- IT runs live data: ship code as a patch image, database changes as `patches/pg/*.sql` (PostgreSQL;
  the top-level `patches/*.sql` are frozen SQLite patches), never a new database. IT kits also carry
  the `postgres:17-alpine` image (`docker save`).
