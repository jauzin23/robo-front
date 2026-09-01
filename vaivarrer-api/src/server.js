import express from "express";
import { join } from "node:path";
import { mkdirSync } from "node:fs";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { getEnv } from "./env.js";
import { createPool } from "./db.js";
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

export function buildServer() {
  const env    = getEnv();
  const db     = createPool(env.DATABASE_URL);
  const isProd = env.NODE_ENV === "production";
  const app    = express();

  if (isProd) {
    app.set("trust proxy", 1);
  }

  // ── CORS (configuração dinâmica via env) ──────────────────────────────────
  const rawOrigins = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map(o => o.trim())
    .filter(Boolean);

  const matchers = rawOrigins.map(createOriginMatcher);

  app.use(
    cors({
      origin: (origin, cb) => {
        // Permite requisições sem origin (apps desktop, curl, Wails, SSR fetch)
        if (!origin) return cb(null, true);

        // Em dev local, permite localhost/127.0.0.1 por conveniência
        if (!isProd) {
          try {
            const hostname = new URL(origin).hostname;
            if (hostname === "localhost" || hostname === "127.0.0.1") {
              return cb(null, true);
            }
          } catch (_) {}
        }

        // Verifica se a origem bate com alguma das regras configuradas em CORS_ORIGINS
        const isAllowed = matchers.some(match => match(origin));
        if (isAllowed) return cb(null, true);

        return cb(new Error(`Origin não permitida por CORS: ${origin}`));
      },
      credentials: true,
    })
  );

  const UPLOADS_DIR = process.env.UPLOADS_DIR ?? (process.env.DATA_DIR ? join(process.env.DATA_DIR, "uploads") : join(process.cwd(), "uploads"));
  try {
    mkdirSync(join(UPLOADS_DIR, "logos"), { recursive: true });
  } catch (_) {}

  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(express.json({ limit: "15mb" }));
  app.use(express.raw({ type: "application/octet-stream", limit: "500mb" }));
  app.use(cookieParser());
  app.use("/uploads", express.static(UPLOADS_DIR));

  // ── Rate limiting ───────────────────────────────────────────────────────────
  const limiterAuth   = rateLimit({ windowMs: 60_000, limit: 15,  standardHeaders: "draft-8", legacyHeaders: false });
  const limiterPublic = rateLimit({ windowMs: 60_000, limit: 30,  standardHeaders: "draft-8", legacyHeaders: false });
  const limiterVerify = rateLimit({ windowMs: 60_000, limit: 10,  standardHeaders: "draft-8", legacyHeaders: false });

  // ── Health ──────────────────────────────────────────────────────────────────
  app.get("/health", (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

  // ── Routes ──────────────────────────────────────────────────────────────────
  app.use("/auth",            authRoutes({ db, isProd, limiterAuth, limiterVerify }));
  app.use("/cliente/sessoes", clienteSessoesRoutes({ db }));
  app.use("/cliente",         clienteRoutes({ db }));
  app.use("/models",          modelsRoutes({ db }));
  app.use("/updates",         updatesRoutes({ db }));
  app.use("/admin",           adminRoutes({ db }));
  app.use("/public",          limiterPublic, publicRoutes({ db }));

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
