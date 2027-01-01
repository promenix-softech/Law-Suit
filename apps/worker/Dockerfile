# Civil Suits document worker. Two images from one file (ADR 0003):
#   worker     talks to Supabase, holds the key, never opens a scan or Word file itself
#   converter  LibreOffice, Ghostscript, OCRmyPDF …; no network, no key
# Build and run both with deploy/worker/compose.yml.

# Node 24 (LTS): supabase-js needs Node 22 or newer.
FROM node:24-trixie-slim AS app
RUN corepack enable
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/domain/package.json packages/domain/
COPY packages/templates/package.json packages/templates/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --frozen-lockfile --prod --filter @civil-suits/worker...
COPY packages/domain packages/domain
COPY packages/templates packages/templates
COPY apps/worker apps/worker

# Worker and converter share a group, not a user: both use the job directory, neither owns the
# other's files.

# Ubuntu 24.04 (supported to 2029): the converter versions the tests run with.
FROM ubuntu:24.04 AS converter
# update.sh passes the week, so security fixes of these packages are not held back by the build cache.
ARG PACKAGES_AS_OF=unset
RUN echo "packages as of $PACKAGES_AS_OF" \
 && apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      libreoffice-writer-nogui ghostscript qpdf poppler-utils ocrmypdf \
      tesseract-ocr tesseract-ocr-eng tesseract-ocr-mar \
      fonts-liberation fonts-noto-core icc-profiles-free \
 && rm -rf /var/lib/apt/lists/* \
 && fc-cache -f \
 && groupadd --gid 10000 jobs \
 && useradd --uid 10002 --gid 10000 --no-create-home --home-dir /tmp --shell /usr/sbin/nologin tools
COPY --from=app /usr/local/bin/node /usr/local/bin/node
COPY --from=app /app /app
ENV NODE_ENV=production JOB_TMP=/jobs CONVERTER_SOCKET=/ipc/converter.sock CONVERTER_TOOL_UID=10002
WORKDIR /app/apps/worker
# The service itself only starts and ends tools; compose.yml leaves it nothing but the rights for
# that. The tools, which open the files, run as 10002 with no rights at all.
USER 0:10000
CMD ["node", "--import", "tsx", "src/converter-main.ts"]
HEALTHCHECK --interval=30s --timeout=10s --start-period=20s CMD ["node", "scripts/healthcheck.mjs", "converter"]

FROM node:24-trixie-slim AS worker
RUN groupadd --gid 10000 jobs \
 && useradd --uid 10001 --gid 10000 --no-create-home --home-dir /tmp --shell /usr/sbin/nologin worker \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
COPY --from=app /app /app
ENV NODE_ENV=production JOB_TMP=/jobs CONVERTER_SOCKET=/ipc/converter.sock OCR_LANGS=eng+mar HEALTH_FILE=/tmp/healthy
WORKDIR /app/apps/worker
USER 10001:10000
# node directly, not through pnpm: pnpm would try to download itself at every start.
CMD ["node", "--import", "tsx", "src/main.ts"]
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s CMD ["node", "scripts/healthcheck.mjs", "worker"]
