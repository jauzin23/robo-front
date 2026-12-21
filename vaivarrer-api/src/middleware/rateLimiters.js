import { rateLimit } from "express-rate-limit";

const createLimiter = (options) =>
  rateLimit({
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiadas tentativas. Tenta novamente mais tarde." },
    ...options,
  });

export const rateLimiters = {
  auth: createLimiter({ windowMs: 60_000, limit: 15 }),
  verify: createLimiter({ windowMs: 60_000, limit: 10 }),
  refresh: createLimiter({ windowMs: 60_000, limit: 20 }),
  updatesCheck: createLimiter({ windowMs: 60_000, limit: 10 }),
  updatesDownload: createLimiter({ windowMs: 15 * 60_000, limit: 5 }),
  updatesInstaller: createLimiter({ windowMs: 15 * 60_000, limit: 3 }),
  modelsList: createLimiter({ windowMs: 60_000, limit: 30 }),
  modelPayload: createLimiter({ windowMs: 60_000, limit: 5 }),
  heartbeat: createLimiter({ windowMs: 60_000, limit: 60 }),
  sessoes: createLimiter({ windowMs: 60_000, limit: 20 }),
  sessaoEvents: createLimiter({ windowMs: 60_000, limit: 300 }),
  cliente: createLimiter({ windowMs: 60_000, limit: 30 }),
  admin: createLimiter({ windowMs: 60_000, limit: 60 }),
  public: createLimiter({ windowMs: 60_000, limit: 30 }),
};
