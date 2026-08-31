function getApiUrl(): string {
  // 1. Se estiver a rodar no browser de produção
  if (typeof window !== "undefined") {
    if (window.location.hostname.includes("jauzin23.com")) {
      return "https://vaivarrer.jauzin23.com";
    }
  }

  // 2. Se houver variável de ambiente explicitamente definida
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }

  // 3. Fallback para dev local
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
