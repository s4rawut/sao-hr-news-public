#!/bin/sh
set -e
cd /data
echo "HR SAO website version ${APP_VERSION:-dev}"
if [ -n "$EMDASH_SITE_URL" ]; then echo "Site URL: $EMDASH_SITE_URL (fixed by EMDASH_SITE_URL)"
else echo "Site URL: taken from each request (fallback ${FALLBACK_SITE_URL:-none})"; fi
# first start: put the handover content into the volume (later starts keep the live data; after the
# move to PostgreSQL data.db stays as it was and the marker file says when it was copied)
if [ ! -f data.db ] && [ ! -f data.db.moved-to-postgresql.txt ]; then
	echo "First start: copying initial content into /data"
	cp /app/initial-data/data.db data.db
	mkdir -p uploads && cp -R /app/initial-data/uploads/. uploads/
	# a new server gets its own sign-in secret and no passwords from the handover copy
	node --no-warnings -e "const d=new (require('node:sqlite').DatabaseSync)('data.db');d.exec(\"DELETE FROM options WHERE name='hr:session_secret'\");try{d.exec('UPDATE users SET password_hash = NULL')}catch{}"
fi
mkdir -p uploads data sessions
# nothing else runs yet, so a lock left by a stopped container is stale (built-in database only)
rm -f pgdata.lock
if [ -n "$DATABASE_URL" ]; then echo "Database: PostgreSQL server (DATABASE_URL)"
else echo "Database: PostgreSQL built in (/data/pgdata) — set DATABASE_URL to use a PostgreSQL server"; fi
# make the database ready: the first time, copy data.db into PostgreSQL; then this version's patches
# (each runs once; see patches/README.md)
node --no-warnings /app/scripts/apply-patches.mjs /app/patches
if [ -z "$EMDASH_ENCRYPTION_KEY" ]; then
	echo "WARNING: EMDASH_ENCRYPTION_KEY is not set — stored settings cannot be read" >&2
fi
exec "$@"
