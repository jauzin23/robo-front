/**
 * Cliente HTTP unificado do VaiVarrer Admin.
 * Gere a resolução dinâmica da URL base da API, requisições tipadas e tratamento de erros.
 */

import { panelToken, endSession } from "./panelSession";

declare global {
  interface Window {
    __ENV__?: {
      apiUrl?: string;
    };
  }
}

function isRemoteClient(): boolean {
  if (typeof window === "undefined" || !window.location) return false;
  const host = window.location.hostname;
  return host !== "localhost" && host !== "127.0.0.1";
}

function isLocalAddress(url: string): boolean {
  return (
    url.includes("localhost") ||
    url.includes("127.0.0.1") ||
    url.startsWith("http://0.0.0.0")
  );
}

export function getApiUrl(): string {
  if (import.meta.env.BASE_URL === "/admin/") return window.location.origin;
  // 1. Override manual guardado em localStorage pelo utilizador
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("admin_api_url");
      if (saved && saved.trim()) {
        return saved.trim().replace(/\/+$/, "");
      }
    } catch {}
  }

  // 2. Variável de ambiente em tempo de execução injetada via window.__ENV__ (/env.js)
  if (typeof window !== "undefined" && window.__ENV__?.apiUrl) {
    const runtimeUrl = window.__ENV__.apiUrl.trim();
    if (runtimeUrl) {
      if (!(isLocalAddress(runtimeUrl) && isRemoteClient())) {
        return runtimeUrl.replace(/\/+$/, "");
      }
    }
  }

  // 3. Variável de ambiente VITE_API_URL / NEXT_PUBLIC_API_URL
  const envVite =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.VITE_API_URL
      : undefined;
  if (typeof envVite === "string" && envVite.trim()) {
    const trimmed = envVite.trim();
    if (!(isLocalAddress(trimmed) && isRemoteClient())) {
      return trimmed.replace(/\/+$/, "");
    }
  }

  const envProcess =
    typeof process !== "undefined" && process.env
      ? process.env.VITE_API_URL || process.env.NEXT_PUBLIC_API_URL
      : undefined;
  if (typeof envProcess === "string" && envProcess.trim()) {
    const trimmed = envProcess.trim();
    if (!(isLocalAddress(trimmed) && isRemoteClient())) {
      return trimmed.replace(/\/+$/, "");
    }
  }

  // 4. Resolução dinâmica no browser
  if (typeof window !== "undefined" && window.location) {
    const { protocol, hostname } = window.location;

    // Se acedido via "admin.dominio.com", redireciona para "vaivarrer.dominio.com"
    if (hostname.startsWith("admin.")) {
      return `${protocol}//${hostname.replace(/^admin\./, "vaivarrer.")}`;
    }

    const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname);
    const isIpv6 = hostname.includes(":") || hostname.startsWith("[");
    const isLocalOrIp =
      hostname === "localhost" || hostname === "127.0.0.1" || isIpv4 || isIpv6;

    if (!isLocalOrIp) {
      const parts = hostname.split(".");
      if (parts.length >= 2) {
        const baseDomain = parts.slice(-2).join(".");
        return `${protocol}//vaivarrer.${baseDomain}`;
      }
    }

    // Por predefinição quando acedido via IP, localhost ou porta do admin (3002),
    // utiliza o proxy reverso da mesma origem (URL relativa "")
    return "";
  }

  // 5. Fallback padrão fora do browser
  return "";
}

export function setApiUrl(url: string | null): void {
  if (typeof window !== "undefined") {
    try {
      if (url && url.trim()) {
        localStorage.setItem("admin_api_url", url.trim().replace(/\/+$/, ""));
      } else {
        localStorage.removeItem("admin_api_url");
      }
    } catch {}
  }
}

export const setManualApiUrl = setApiUrl;

/**
 * Converte URLs relativas (/uploads/logos/...) para URLs absolutas no host configurado da API.
 */
export function resolveImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== "string" || !url.trim()) return null;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  const baseUrl = getApiUrl();
  const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return baseUrl ? `${baseUrl}${cleanPath}` : cleanPath;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function extractErrorMessage(res: Response): Promise<string> {
  const errText = await res.text().catch(() => "");
  if (!errText) return `Erro HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(errText);
    if (parsed.error && typeof parsed.error === "string") return parsed.error;
    if (parsed.message && typeof parsed.message === "string")
      return parsed.message;
  } catch {}
  return errText;
}

/**
 * Wrapper HTTP tipado central com tratamento de erros consistente e resolução de base URL.
 */
export async function api<T = unknown>(
  path: string,
  method: string = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const baseUrl = getApiUrl();
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = baseUrl ? `${baseUrl}${cleanPath}` : cleanPath;

  const headers: Record<string, string> = {};
  const token = cleanPath.startsWith("/admin/") ? panelToken(baseUrl) : undefined;
  if (token) headers.Authorization = "Bearer " + token;
  let body: BodyInit | undefined = undefined;

  if (data !== undefined) {
    if (typeof FormData !== "undefined" && data instanceof FormData) {
      body = data;
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(data);
    }
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    signal,
  }).catch((err: Error) => {
    throw new Error(
      `Não foi possível ligar ao servidor VaiVarrer (${err.message || "rede indisponível"}).`,
    );
  });

  if (!response.ok) {
    if (response.status === 401) endSession(token);
    const errorMsg = await extractErrorMessage(response);
    throw new ApiError(response.status, errorMsg);
  }

  if (response.status === 204) {
    return undefined as unknown as T;
  }

  const text = await response.text();
  if (!text) {
    return {} as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

// Helpers complementares
export const apiGet = <T>(path: string) => api<T>(path, "GET");
export const apiPost = <T>(path: string, body?: unknown) =>
  api<T>(path, "POST", body);
export const apiPatch = <T>(path: string, body?: unknown) =>
  api<T>(path, "PATCH", body);
export const apiDelete = <T>(path: string) => api<T>(path, "DELETE");
