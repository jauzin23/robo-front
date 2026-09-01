export function getApiUrl(): string {
  // 1. Se a variável de ambiente NEXT_PUBLIC_API_URL for fornecida no build/runtime
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, "");
  }

  // 2. Resolução dinâmica em ambiente de execução no browser:
  if (typeof window !== "undefined") {
    const { protocol, hostname } = window.location;

    // Se for localhost ou endereço IP (IPv4 / IPv6), usa o mesmo host na porta 3001
    const isIpv4 = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(hostname);
    const isIpv6 = hostname.includes(":") || hostname.startsWith("[");
    const isLocalOrIp = hostname === "localhost" || hostname === "127.0.0.1" || isIpv4 || isIpv6;

    if (isLocalOrIp) {
      return `${protocol}//${hostname}:3001`;
    }

    // Se a página estiver a ser acedida ex: "https://admin.exemplo.com",
    // assume que a API está em "https://vaivarrer.exemplo.com"
    if (hostname.startsWith("admin.")) {
      return `${protocol}//${hostname.replace(/^admin\./, "vaivarrer.")}`;
    }

    const parts = hostname.split(".");
    if (parts.length >= 2) {
      const baseDomain = parts.slice(-2).join(".");
      return `${protocol}//vaivarrer.${baseDomain}`;
    }

    return `${protocol}//${hostname}:3001`;
  }

  // 3. Fallback de desenvolvimento local
  return "http://localhost:3001";
}

export async function apiGet(path: string) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, { cache: "no-store" });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Erro HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiPost(path: string, body?: unknown) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Erro HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiDelete(path: string) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, { method: "DELETE" });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Erro HTTP ${res.status}`);
  }
  return res.json();
}

export async function apiPatch(path: string, body?: unknown) {
  const baseUrl = getApiUrl();
  const res = await fetch(`${baseUrl}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Erro HTTP ${res.status}`);
  }
  return res.json();
}
