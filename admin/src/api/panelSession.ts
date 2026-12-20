import { useSyncExternalStore } from "react";

type Session = { base: string; token: string };
let session: Session | null = null;
let timer: ReturnType<typeof setTimeout>;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePanelSession() {
  return useSyncExternalStore(subscribe, () => session);
}

export function endSession(token?: string) {
  if (!session || session.token !== token) return;
  clearTimeout(timer);
  session = null;
  listeners.forEach((notify) => notify());
}

export function panelToken(base: string) {
  if (session && session.base !== base) endSession(session.token);
  return session?.token;
}

export async function login(base: string, key: string) {
  const url = new URL(base + "/admin/login", window.location.origin);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  ) {
    throw new Error("Usa HTTPS para iniciar sessão fora do computador local.");
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (
    !response.ok ||
    typeof result.token !== "string" ||
    !result.token ||
    !Number.isSafeInteger(result.lifetimeMs) ||
    result.lifetimeMs <= 0
  ) {
    throw new Error(result.error || "Resposta de autenticação inválida.");
  }
  clearTimeout(timer);
  session = { base, token: result.token };
  timer = setTimeout(() => endSession(result.token), result.lifetimeMs);
  listeners.forEach((notify) => notify());
}

export function logout() {
  if (!session) return;
  const { base, token } = session;
  endSession(token);
  void fetch(base + "/admin/logout", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    keepalive: true,
  }).catch(() => undefined);
}
