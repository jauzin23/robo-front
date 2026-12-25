# syntax=docker/dockerfile:1

# =============================================================
# STAGE 1: Build Admin (Vite + React)
# =============================================================
FROM node:22-alpine AS admin-builder

WORKDIR /build/admin

ARG NEXT_PUBLIC_API_URL
ARG VITE_API_URL=${NEXT_PUBLIC_API_URL}
ENV VITE_API_URL=${VITE_API_URL}

COPY admin/package*.json ./
RUN npm install

COPY admin/ ./
RUN npm run build -- --base /admin/

# =============================================================
# STAGE 2: Runtime image (API + Admin)
# =============================================================
FROM node:22-alpine AS dashboard-builder
WORKDIR /build/dashboard
COPY dashboard/package*.json ./
RUN npm ci
COPY dashboard/ ./
RUN npm run build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
RUN apk add --no-cache nginx
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY --from=dashboard-builder /build/dashboard/dist /app/dashboard
ENV DASHBOARD_ORIGIN=https://vaivarrer.jauzin23.com
ENV DASHBOARD_IMAGES=true

WORKDIR /app

# ---- API ----
COPY vaivarrer-api/package*.json ./api/
RUN cd api && npm install --omit=dev
COPY vaivarrer-api/ ./api/
COPY docker/session_summaries.sql docker/diagnostics.sql docker/dashboard.sql docker/migrate.mjs ./api/

# ---- Admin ----
COPY --from=admin-builder /build/admin/build ./admin

# ---- Entrypoint ----
COPY docker/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

# Models & Uploads volume mount points
RUN mkdir -p /data/models /data/uploads

EXPOSE 3001

CMD ["/entrypoint.sh"]
