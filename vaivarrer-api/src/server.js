import express from "express";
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

export function buildServer() {
  const env    = getEnv();
  const db     = createPool(env.DATABASE_URL);
  const isProd = env.NODE_ENV === "production";
  const app    = express();

  if (isProd) {
    app.set("trust proxy", 1);
  }

  // ── CORS ───────────────────────────────────────────────────────────────────
  const allowedOrigins = (process.env.CORS_ORIGINS ?? "")
    .split(",")
    .map(o => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, cb) => {
        // Permite requests sem origin (desktop apps, curl, Wails, server-side fetch)
        if (!origin) return cb(null, true);

        // Se allowedOrigins tiver '*', permite tudo
        if (allowedOrigins.includes("*")) return cb(null, true);

        // Permite qualquer subdomínio de jauzin23.com ou localhost
        try {
          const host = new URL(origin).hostname;
          if (
            host === "jauzin23.com" ||
            host.endsWith(".jauzin23.com") ||
            host === "localhost" ||
            host === "127.0.0.1"
          ) {
            return cb(null, true);
          }
        } catch (_) {}

        if (allowedOrigins.includes(origin)) return cb(null, true);
        return cb(new Error(`Origin não permitida: ${origin}`));
      },
      credentials: true,
    })
  );

  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.raw({ type: "application/octet-stream", limit: "500mb" }));
  app.use(cookieParser());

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
    logger.error({ err }, "Unhandled server error");
    if (err.message?.startsWith("Origin não permitida")) {
      return res.status(403).json({ error: "CORS: origem não permitida" });
    }
    return res.status(500).json({ error: "Erro interno do servidor" });
  });

  return { app, db };
}
