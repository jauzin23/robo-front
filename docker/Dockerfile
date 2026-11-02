# syntax=docker/dockerfile:1

# =============================================================
# STAGE 1: Build Admin v2 (Vite + React)
# =============================================================
FROM node:22-alpine AS admin-builder

WORKDIR /build/admin-v2

ARG NEXT_PUBLIC_API_URL
ARG VITE_API_URL=${NEXT_PUBLIC_API_URL}
ENV VITE_API_URL=${VITE_API_URL}

COPY admin-v2/package*.json ./
RUN npm install

COPY admin-v2/ ./
RUN npm run build

# =============================================================
# STAGE 2: Runtime image (API + Admin v2)
# =============================================================
FROM node:22-alpine AS runtime

WORKDIR /app

# ---- API ----
COPY vaivarrer-api/package*.json ./api/
RUN cd api && npm install --omit=dev
COPY vaivarrer-api/ ./api/

# ---- Admin v2 ----
COPY admin-v2/package*.json ./admin-v2/
COPY admin-v2/server.js ./admin-v2/server.js
COPY --from=admin-builder /build/admin-v2/build ./admin-v2/build

# ---- Entrypoint ----
COPY docker/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

# Models & Uploads volume mount points
RUN mkdir -p /data/models /data/uploads

EXPOSE 3001 3002

CMD ["/entrypoint.sh"]
