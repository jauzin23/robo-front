import { verifyAccessToken } from "../auth/jwt.js";

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Sem token" });
  }
  try {
    req.auth = verifyAccessToken(header.slice("Bearer ".length));
    return next();
  } catch {
    return res.status(401).json({ error: "Token inválido" });
  }
}

export function requireRole(role) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (!req.auth || req.auth.role !== role) {
        return res.status(403).json({ error: "Sem permissão" });
      }
      return next();
    });
  };
}

