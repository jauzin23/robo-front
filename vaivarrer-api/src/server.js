import express from "express";
import { join } from "node:path";
import { mkdirSync, existsSync } from "node:fs";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { getEnv } from "./env.js";
import { createPool } from "./db.js";
import { rateLimiters } from "./middleware/rateLimiters.js";
import { authRoutes } from "./routes/auth.js";
import { clienteRoutes } from "./routes/cliente.js";
import { clienteSessoesRoutes } from "./routes/cliente-sessoes.js";
import { modelsRoutes } from "./routes/models.js";
import { updatesRoutes } from "./routes/updates.js";
import { adminRoutes } from "./routes/admin.js";
import { publicRoutes } from "./routes/public.js";
import { logger } from "./lib/logger.js";

/**
 * Converte padrões de origem configurados (ex: "https://*.exemplo.com", "http://localhost:*")
 * em expressões regulares genéricas para validação de CORS.
 */
function createOriginMatcher(pattern) {
  if (pattern === "*") return () => true;
  const regexString = "^" + pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&") // escape regex special chars
    .replace(/\*/g, ".*") + "$";         // convert wildcard * to .*
  const regex = new RegExp(regexString, "i");
  return (origin) => regex.test(origin);
}

/**
 * Verifica se o hostname pertence a redes locais, privadas ou VPNs (Tailscale).
 */
function isPrivateOrLocalHostname(hostname) {
  const clean = hostname.replace(/^\[|\]$/g, "");
  if (
    clean === "localhost" ||
    clean === "127.0.0.1" ||
    clean === "::1" ||
    clean.endsWith(".localhost") ||
    clean.endsWith(".ts.net")
  ) {
    return true;
  }

  const parts = clean.split(".").map(Number);
  if (parts.length === 4 && parts.every(p => !isNaN(p) && p >= 0 && p <= 255)) {
    const [a, b] = parts;
    if (a === 127) return true;                       // Loopback
    if (a === 10) return true;                        // RFC 1918 (10.0.0.0/8)
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918 (172.16.0.0/12)
    if (a === 192 && b === 168) return true;          // RFC 1918 (192.168.0.0/16)
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale (100.64.0.0/10)
    if (a === 169 && b === 254) return true;          // Link-local
  }

  return false;
}

export function buildServer() {
  const env    = getEnv();
  const db     = createPool(env.DATABASE_URL);
  const isProd = env.NODE_ENV === "production";
  const app    = express();

  if (isProd) {
    app.set("trust proxy", 1);
  }

  // ── CORS (configuração dinâmica via env + suporte desktop/Wails) ────────────
  const rawOrigins = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map(o => o.trim())
    .filter(Boolean);

  const matchers = rawOrigins.map(createOriginMatcher);
  const allowAllOrigins = rawOrigins.includes("*");

  app.use(
    cors({
      origin: (origin, cb) => {
        // 1. Permite requisições sem origin (apps desktop nativas, curl, SSR fetch, Go nativo)
        if (!origin) return cb(null, true);

        // 2. Se CORS_ORIGINS contém "*", permite qualquer origem (refletindo a origem)
        if (allowAllOrigins) return cb(null, true);

        try {
          const url = new URL(origin);
          const hostname = url.hostname;

          // 3. Permite SEMPRE origens desktop, locais, redes privadas e VPN (Tailscale, LAN, localhost, Wails)
          if (
            isPrivateOrLocalHostname(hostname) ||
            url.protocol === "wails:" ||
            url.protocol === "tauri:" ||
            url.protocol === "app:"
          ) {
            return cb(null, true);
          }
        } catch (_) {
          if (origin.startsWith("wails://")) return cb(null, true);
        }

        // 4. Verifica se a origem bate com alguma das regras configuradas em CORS_ORIGINS
        const isAllowed = matchers.some(match => match(origin));
        if (isAllowed) return cb(null, true);

        // Rejeita a origem sem crashar
        return cb(null, false);
      },
      credentials: true,
    })
  );

  const UPLOADS_DIR =
    process.env.UPLOADS_DIR ??
    (process.env.DATA_DIR
      ? join(process.env.DATA_DIR, "uploads")
      : existsSync("/data/uploads")
      ? "/data/uploads"
      : join(process.cwd(), "uploads"));
  try {
    mkdirSync(join(UPLOADS_DIR, "logos"), { recursive: true });
  } catch (_) {}

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(express.json({ limit: "15mb" }));
  app.use(express.raw({ type: "application/octet-stream", limit: "500mb" }));
  app.use(cookieParser());
  app.use("/uploads", express.static(UPLOADS_DIR));

  // ── Health ──────────────────────────────────────────────────────────────────
  app.get("/health", (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

  // ── Routes ──────────────────────────────────────────────────────────────────
  app.use("/auth",            authRoutes({ db, isProd }));
  app.use("/cliente/sessoes", clienteSessoesRoutes({ db }));
  app.use("/cliente",         rateLimiters.cliente, clienteRoutes({ db }));
  app.use("/models",          modelsRoutes({ db }));
  app.use("/updates",         updatesRoutes({ db }));
  app.use("/admin",           rateLimiters.admin, adminRoutes({ db }));
  app.use("/public",          rateLimiters.public, publicRoutes({ db }));

  // ── Global error handler ────────────────────────────────────────────────────
  app.use((err, _req, res, _next) => {
    if (err.message?.includes("Origin não permitida")) {
      logger.warn({ err: err.message }, "CORS request rejected");
      return res.status(403).json({ error: err.message });
    }
    logger.error({ err }, "Unhandled server error");
    return res.status(500).json({ error: "Erro interno do servidor" });
  });

  return { app, db };
}
