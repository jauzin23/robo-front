import jwt from "jsonwebtoken";
import { getEnv } from "../env.js";

export function signAccessToken({ sub, role }) {
  const env = getEnv();
  return jwt.sign({ role }, env.JWT_SECRET, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    subject: sub,
    expiresIn: "100y",
  });
}

export function signRefreshToken({ sub, role, jti }, expiresIn = "100y") {
  const env = getEnv();
  return jwt.sign({ role, jti }, env.REFRESH_SECRET, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
    subject: sub,
    expiresIn,
  });
}

export function verifyAccessToken(token) {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_SECRET, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });
  if (decoded.role !== "admin" && decoded.role !== "cliente") throw new Error("invalid role");
  if (!decoded.sub) throw new Error("missing sub");
  return { sub: decoded.sub, role: decoded.role };
}

export function verifyRefreshToken(token) {
  const env = getEnv();
  const decoded = jwt.verify(token, env.REFRESH_SECRET, {
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });
  if (decoded.role !== "admin" && decoded.role !== "cliente") throw new Error("invalid role");
  if (!decoded.sub || !decoded.jti) throw new Error("missing claims");
  return { sub: decoded.sub, role: decoded.role, jti: decoded.jti };
}

