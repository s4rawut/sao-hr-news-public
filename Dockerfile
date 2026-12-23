# HR SAO website (Astro, Node.js, PostgreSQL) — the site container; uploaded files in the /data volume,
# the database in PostgreSQL (DATABASE_URL, see docker-compose.yml) or built in (/data/pgdata).
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
# an empty built-in database (PGlite) for servers without DATABASE_URL: creating one at start-up needs
# ~650 MB for a moment (too much for the 512 MB Render demo), copying this one does not
RUN node --input-type=module -e "const { PGlite } = await import('@electric-sql/pglite'); const db = await PGlite.create('/app/pglite-empty'); await db.close()" \
	&& chmod -R a+rX /app/pglite-empty

FROM node:22-bookworm-slim
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
LABEL org.opencontainers.image.version=$APP_VERSION
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4321
# the site uses the domain each request was opened with (scripts/public-origin.mjs + astro.config.mjs
# security.allowedDomains); FALLBACK_SITE_URL is used only when the proxy does not pass the domain on.
# EMDASH_SITE_URL in .env, when set, overrides both.
ARG DEFAULT_SITE_URL=
ENV FALLBACK_SITE_URL=$DEFAULT_SITE_URL
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/patches ./patches
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/pglite-empty ./pglite-empty
# content at handover time; copied into /data on the first start only
COPY --from=build /app/data.db ./initial-data/data.db
COPY --from=build /app/uploads ./initial-data/uploads
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data && chown node:node /data \
	# admin sign-in sessions: Astro writes them to node_modules/.astro/sessions (read-only for the node
	# user), so point that at the volume; sessions also survive updating to a new image
	&& mkdir -p /app/node_modules/.astro && rm -rf /app/node_modules/.astro/sessions \
	&& ln -s /data/sessions /app/node_modules/.astro/sessions
USER node
# the app reads ./uploads, ./data, ./pgdata (and the old ./data.db once) relative to the working directory
WORKDIR /data
VOLUME /data
EXPOSE 4321
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "--import", "/app/scripts/public-origin.mjs", "/app/dist/server/entry.mjs"]
