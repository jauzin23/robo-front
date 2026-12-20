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
COPY admin/server.js ./admin/server.js
COPY --from=admin-builder /build/admin/build ./admin/build

# ---- Entrypoint ----
COPY docker/entrypoint.sh /entrypoint.sh
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh

# Models & Uploads volume mount points
RUN mkdir -p /data/models /data/uploads

EXPOSE 3001 3002

CMD ["/entrypoint.sh"]
