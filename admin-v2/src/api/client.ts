/**
 * Cliente HTTP unificado do VaiVarrer Admin v2 (padrão OSG adaptado).
 * Gere a resolução dinâmica da URL base da API, requisições tipadas e tratamento de erros.
 */

export function getApiUrl(): string {
  // 1. Override manual guardado em localStorage pelo utilizador
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("admin_api_url");
      if (saved && saved.trim()) {
        return saved.trim().replace(/\/+$/, "");
      }
    } catch {}
  }

  // 2. Variável de ambiente VITE_API_URL / NEXT_PUBLIC_API_URL
  const envVite =
    typeof import.meta !== "undefined" && import.meta.env
      ? import.meta.env.VITE_API_URL
      : undefined;
  if (typeof envVite === "string" && envVite.trim()) {
    return envVite.trim().replace(/\/+$/, "");
  }

  const envProcess =
    typeof process !== "undefined" && process.env
      ? process.env.VITE_API_URL || process.env.NEXT_PUBLIC_API_URL
      : undefined;
  if (typeof envProcess === "string" && envProcess.trim()) {
    return envProcess.trim().replace(/\/+$/, "");
  }

  // 3. Resolução dinâmica no browser quando alojado em subdomínios de produção
  if (typeof window !== "undefined" && window.location) {
    const { protocol, hostname } = window.location;

    // Se acedido via "admin.dominio.com", redireciona para "vaivarrer.dominio.com"
    if (hostname.startsWith("admin.")) {
      return `${protocol}//${hostname.replace(/^admin\./, "vaivarrer.")}`;
    }

    const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname);
    const isIpv6 = hostname.includes(":") || hostname.startsWith("[");
    const isLocalOrIp =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      isIpv4 ||
      isIpv6;

    if (!isLocalOrIp) {
      const parts = hostname.split(".");
      if (parts.length >= 2) {
        const baseDomain = parts.slice(-2).join(".");
        return `${protocol}//vaivarrer.${baseDomain}`;
      }
    }
  }

  // 4. Fallback padrão da API de produção VaiVarrer
  return "https://vaivarrer.jauzin23.com";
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
  return `${baseUrl}${cleanPath}`;
}

async function extractErrorMessage(res: Response): Promise<string> {
  const errText = await res.text().catch(() => "");
  if (!errText) return `Erro HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(errText);
    if (parsed.error && typeof parsed.error === "string") return parsed.error;
    if (parsed.message && typeof parsed.message === "string") return parsed.message;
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
): Promise<T> {
  const baseUrl = getApiUrl();
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${baseUrl}${cleanPath}`;

  const headers: Record<string, string> = {};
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
  }).catch((err: Error) => {
    throw new Error(
      `Não foi possível ligar ao servidor VaiVarrer (${err.message || "rede indisponível"}).`,
    );
  });

  if (!response.ok) {
    const errorMsg = await extractErrorMessage(response);
    throw new Error(errorMsg);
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
export const apiPost = <T>(path: string, body?: unknown) => api<T>(path, "POST", body);
export const apiPatch = <T>(path: string, body?: unknown) => api<T>(path, "PATCH", body);
export const apiDelete = <T>(path: string) => api<T>(path, "DELETE");
