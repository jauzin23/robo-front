import { randomUUID } from "node:crypto";
import { mountDashboard } from "./routes/web.js";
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
import { adminPanel } from "./middleware/adminPanel.js";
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

export function buildServer() {
  const env    = getEnv();
  const db     = createPool(env.DATABASE_URL);
  const isProd = env.NODE_ENV === "production";
  const app    = express();

  if (isProd) {
    app.set("trust proxy", 1);
  }

  // ── CORS (configuração dinâmica via env + suporte desktop/Wails) ────────────
  const statuses = new Map();
  const report = setInterval(async () => {
    const totals = Object.fromEntries(statuses);
    statuses.clear();
    const started = performance.now();
    try {
      await db.query("SELECT 1");
      logger.info({ totals, dbMs: Math.round(performance.now()-started),
        waiting: db.waitingCount, uptime: Math.round(process.uptime()) }, "API 60s");
    } catch (error) {
      logger.error({ totals, code: error.code }, "Database health check failed");
    }
  }, 60000);
  report.unref();
  app.use((req, res, next) => {
    const start = performance.now();
    const requestId = randomUUID();
    res.setHeader("X-Request-ID", requestId);
    res.once("close", () => {
      const status = res.writableFinished ? res.statusCode : 499;
      statuses.set(status,(statuses.get(status) ?? 0)+1);
      const durationMs = Math.round(performance.now() - start);
      // Successful per-frame requests are sampled to keep logs bounded.
      if (status < 400 && durationMs < 1000 && Math.random() > 0.01) return;
      const route = req.route?.path || "unmatched";
      const id = req.params?.id;
      logger[status >= 400 ? "warn" : "info"]({
        requestId, method: req.method, route, status, durationMs,
        sessionId: typeof route === "string" && /events|presenca|preview|commands|concluir|screenshot/.test(route)
          && /^[a-f0-9-]{36}$/i.test(id ?? "") ? id : undefined,
        waiting: db.waitingCount,
      }, "HTTP");
    });
    next();
  });
  mountDashboard(app, db);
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

          // 3. Permite SEMPRE origens desktop e locais (Wails, Electron, localhost) em dev e produção
          if (
            hostname === "localhost" ||
            hostname === "127.0.0.1" ||
            hostname.endsWith(".localhost") || // apanha wails.localhost e subdomínios locais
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
  app.use("/admin",           rateLimiters.admin, adminPanel(), adminRoutes({ db }));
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
