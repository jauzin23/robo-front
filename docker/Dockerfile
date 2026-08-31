# syntax=docker/dockerfile:1

# =============================================================
# STAGE 1: Build Admin Next.js
# =============================================================
FROM node:22-alpine AS admin-builder

WORKDIR /build/admin

ARG NEXT_PUBLIC_API_URL=https://vaivarrer.jauzin23.com
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

COPY admin/package*.json ./
RUN npm install

COPY admin/ ./
RUN npm run build

# =============================================================
# STAGE 2: Runtime image (API + Admin)
# =============================================================
FROM node:22-alpine AS runtime

WORKDIR /app

# ---- API ----
COPY vaivarrer-api/package*.json ./api/
RUN cd api && npm install --omit=dev
COPY vaivarrer-api/ ./api/

# ---- Admin ----
COPY admin/package*.json ./admin/
RUN cd admin && npm install --omit=dev
COPY --from=admin-builder /build/admin/.next ./admin/.next
COPY --from=admin-builder /build/admin/public ./admin/public

# ---- Entrypoint ----
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Models volume mount point
RUN mkdir -p /data/models

EXPOSE 3001 3002

CMD ["/entrypoint.sh"]
