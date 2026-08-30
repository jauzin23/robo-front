import { createHash, timingSafeEqual } from "node:crypto";

export function sha256Base64url(input) {
  return createHash("sha256").update(input).digest("base64url");
}

export function safeEqual(a, b) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

