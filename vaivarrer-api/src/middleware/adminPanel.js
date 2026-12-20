import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router } from "express";
import { rateLimiters } from "./rateLimiters.js";

const digest = value => createHash("sha256").update(value).digest();
const lifetimeMs = 60 * 60 * 1000;

export function adminPanel(key = process.env.ADMIN_PANEL_KEY) {
  const router = Router();
  const sessions = new Map();
  const expected = key && key.trim().length >= 32 ? digest(key) : null;

  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/login", rateLimiters.auth, (req, res) => {
    if (!expected) {
      return res.status(503).json({ error: "Falta configurar ADMIN_PANEL_KEY no servidor." });
    }
    const input = req.body?.key;
    if (typeof input !== "string" || !timingSafeEqual(expected, digest(input))) {
      return res.status(401).json({ error: "Chave de administração inválida." });
    }
    const now = Date.now();
    for (const [id, expires] of sessions) {
      if (expires <= now) sessions.delete(id);
    }
    const token = randomBytes(32).toString("base64url");
    sessions.set(token, now + lifetimeMs);
    return res.json({ token, lifetimeMs });
  });

  router.use((req, res, next) => {
    const token = req.get("Authorization")?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1];
    if (!token || !(sessions.get(token) > Date.now())) {
      return res.status(401).json({ error: "Inicia sessão no painel de administração." });
    }
    if (req.method === "POST" && req.path === "/logout") {
      sessions.delete(token);
      return res.sendStatus(204);
    }
    req.panelSession = true;
    return next();
  });
  return router;
}
