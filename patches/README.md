# Database patches

Small SQL changes to the live database that a new version of the site needs (for example a new
order of terms). The container applies them on start, before the site runs.

**Since the move to PostgreSQL, new patches go in `patches/pg/` and are written for PostgreSQL**
(plain SQL without placeholders; use `ON CONFLICT DO NOTHING` instead of
`INSERT OR IGNORE`, `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')` for "now",
`TEXT COLLATE "C"` for new text columns so they sort like the rest). The `*.sql` files directly in this
folder are the old SQLite patches: frozen, they run only on an old data.db just before it is copied
into PostgreSQL (`scripts/db-backend.mjs`). Never add to them.

- files run in name order (name them `YYYY-MM-DD-what.sql`, Thai year is fine: `2569-11-25-…`).
  Check that a new file sorts **after** every earlier one: `2569-11-27-2-x` sorts before
  `2569-11-27-menu-…` ("2" < "m"), so a second patch on the same day was named `2569-11-27-r2-…`
- each file runs **once**; applied names are stored in the table `_hr_patches`
- a file runs inside a transaction: if it fails, nothing from it is kept and the container stops
  with the error, so the old data is safe

Pictures a patch needs go in `patches/uploads/<patch name without .sql>/`; they are copied to `uploads/`
just before that patch runs, never over an existing file.

Rules for writing a patch: change only the rows the new version needs (match by slug / id), never
delete or overwrite content people add in admin, and keep it safe to run on a database that
already has the change. Never edit a file that has been shipped; add a new one instead.

Without Docker: `node scripts/apply-patches.mjs` in the site folder (with the built-in database, stop
the site first — only one program may open ./pgdata). The site also runs pending patches itself when
it starts.
