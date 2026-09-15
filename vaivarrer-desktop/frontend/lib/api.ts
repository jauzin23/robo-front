import {
  SetAPIBaseURL,
  SaveSession,
  ClearSession,
  SilentLogin,
  GetSavedLicenseKey,
  GetHWID,
} from "@/bindings/vaivarrer-desktop/backend/auth/service";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://vaivarrer.jauzin23.com";

const SESSION_ACCESS_KEY = "cliente_session_access_token";
let inMemoryAccessToken: string | null = null;
let inMemoryLicenseKey: string | null = null;

function getAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (typeof window !== "undefined") {
    return sessionStorage.getItem(SESSION_ACCESS_KEY);
  }
  return null;
}

function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
  if (typeof window !== "undefined") {
    if (token) {
      sessionStorage.setItem(SESSION_ACCESS_KEY, token);
    } else {
      sessionStorage.removeItem(SESSION_ACCESS_KEY);
    }
  }
}

export function getClientAccessToken(): string {
  return getAccessToken() ?? "";
}

export function resolveImageUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== "string" || !url.trim()) return undefined;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:")
  ) {
    return trimmed;
  }
  const cleanPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return `${API_URL}${cleanPath}`;
}

export async function clearClientTokens() {
  setAccessToken(null);
  inMemoryLicenseKey = null;
  cachedProfile = null;

  // Limpeza de quaisquer chaves antigas de localStorage em texto simples
  if (typeof window !== "undefined") {
    localStorage.removeItem("cliente_access_token");
    localStorage.removeItem("cliente_refresh_token");
    localStorage.removeItem("cliente_license_key");
  }

  try {
    await ClearSession();
  } catch {}
}

export async function setClientTokens(accessToken: string, refreshToken?: string, licenseKey?: string) {
  setAccessToken(accessToken);
  if (licenseKey) {
    inMemoryLicenseKey = licenseKey;
  }

  try {
    await SetAPIBaseURL(API_URL);
    if (refreshToken) {
      await SaveSession(refreshToken, licenseKey ?? inMemoryLicenseKey ?? "");
    }
  } catch (e) {
    console.error("Erro ao salvar sessão segura no Go backend:", e);
  }
}

export function setClientLicenseKey(chave: string) {
  inMemoryLicenseKey = chave;
}

export async function getClientLicenseKey(): Promise<string> {
  if (inMemoryLicenseKey) return inMemoryLicenseKey;
  try {
    const saved = await GetSavedLicenseKey();
    if (saved) {
      inMemoryLicenseKey = saved;
      return saved;
    }
  } catch {}
  return "";
}

export const LICENSE_EXPIRED_EVENT = "vaivarrer:license_expired";

export function emitLicenseExpired(detail?: { message?: string; reason?: string }) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(LICENSE_EXPIRED_EVENT, {
        detail: detail || {
          message: "A tua licença expirou ou foi revogada. Por favor, renova a tua subscrição.",
          reason: "LICENSE_EXPIRED",
        },
      }),
    );
  }
}

export async function refreshClientAccessToken(): Promise<string> {
  try {
    await SetAPIBaseURL(API_URL);
    const session = await SilentLogin();
    if (!session || !session.accessToken) {
      throw new Error("Falha no login silencioso");
    }
    setAccessToken(session.accessToken);
    if (session.licenseKey) {
      inMemoryLicenseKey = session.licenseKey;
    }
    return session.accessToken;
  } catch (err: any) {
    const errMsg = err?.message || String(err);
    if (errMsg.includes("403") || errMsg.includes("expirada")) {
      emitLicenseExpired({
        message: "A tua licença expirou. Por favor, renova a tua subscrição.",
        reason: "LICENSE_EXPIRED",
      });
    }
    await clearClientTokens();
    throw err;
  }
}

export async function restoreSession(): Promise<boolean> {
  try {
    await refreshClientAccessToken();
    return true;
  } catch {
    return false;
  }
}

async function withClientAuth(path: string, init: RequestInit = {}) {
  let access = getAccessToken();
  if (!access) {
    try {
      access = await refreshClientAccessToken();
    } catch {
      // continua para o fetch para retornar 401 se necessário
    }
  }

  const headers = new Headers(init.headers);
  if (access) headers.set("Authorization", `Bearer ${access}`);
  
  const exec = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers,
    });

  let r = await exec();
  if (r.status === 401) {
    try {
      access = await refreshClientAccessToken();
      headers.set("Authorization", `Bearer ${access}`);
      r = await exec();
    } catch (e: any) {
      if (e?.message?.includes("403") || e?.message?.includes("expirada")) {
        emitLicenseExpired({
          message: "A tua licença expirou. O teu acesso foi suspenso.",
          reason: "LICENSE_EXPIRED",
        });
      }
      throw new Error("Sessão expirada. Por favor, autentica-te novamente.");
    }
  }

  if (r.status === 403) {
    let errorData: any = null;
    try {
      errorData = await r.clone().json();
    } catch (_) {}

    if (errorData?.code === "LICENSE_EXPIRED" || errorData?.code === "ACCOUNT_SUSPENDED") {
      emitLicenseExpired({
        message: errorData.error || "A tua licença expirou. O teu acesso foi suspenso.",
        reason: errorData.code,
      });
      await clearClientTokens();
      throw new Error(errorData.error || "Licença expirada");
    }
  }

  if (!r.ok) {
    let errorText = "";
    try {
      const errJson = await r.clone().json();
      errorText = errJson.error || JSON.stringify(errJson);
    } catch (_) {
      errorText = await r.text();
    }
    throw new Error(errorText);
  }
  return r;
}

export async function clienteSessaoIniciar(input: {
  hwid: string;
  janela_processo?: string;
  servidor?: string;
}) {
  const r = await withClientAuth("/cliente/sessoes/iniciar", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return r.json();
}

export async function clienteSessaoFecharAberta(sessionId?: string) {
  try {
    const r = await withClientAuth("/cliente/sessoes/fechar-aberta", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(sessionId ? { sessionId } : {}),
    });
    return await r.json();
  } catch (err) {
    console.warn("Aviso ao fechar sessão aberta:", err);
    return null;
  }
}

export async function clienteSessaoTerminar(sessionId: string) {
  if (!sessionId) return null;
  try {
    const r = await withClientAuth(`/cliente/sessoes/${sessionId}/fechar`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    return await r.json();
  } catch {
    return clienteSessaoFecharAberta(sessionId);
  }
}

export async function clienteSessaoEnviarEvento(
  sessionId: string,
  tipo: string,
  meta?: any,
) {
  if (!sessionId) return null;
  try {
    const r = await withClientAuth(`/cliente/sessoes/${sessionId}/events`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tipo,
        meta: meta || {},
        ts: new Date().toISOString(),
      }),
    });
    return await r.json();
  } catch (err) {
    console.warn("Aviso ao enviar evento de sessão:", err);
    return null;
  }
}

export type ClienteSessao = {
  id: string;
  inicio_em: string;
  fim_em: string | null;
  hwid: string;
  servidor?: string;
  servidor_logo_url?: string | null;
  janela_processo?: string;
  duracao_segundos: number;
};

export async function clienteSessoes(limit = 10, offset = 0): Promise<{ rows: ClienteSessao[]; total: number }> {
  const r = await withClientAuth(`/cliente/sessoes?limit=${limit}&offset=${offset}`);
  return r.json();
}

export type ClientePerfil = {
  id: string;
  nome_utilizador: string;
  hwid: string | null;
  criado_em: string;
  chave?: string | null;
  chave_tipo?: string | null;
  expira_em?: string | null;
};

let cachedProfile: ClientePerfil | null = null;

export function getCachedProfile(): ClientePerfil | null {
  return cachedProfile;
}

export async function clienteMe(forceRefresh = false): Promise<ClientePerfil> {
  if (!forceRefresh && cachedProfile) {
    return cachedProfile;
  }
  const r = await withClientAuth("/cliente/me");
  const data: ClientePerfil = await r.json();
  cachedProfile = data;
  return data;
}

export async function clienteAtualizarPerfil(input: {
  nome_utilizador?: string;
}) {
  const r = await withClientAuth("/cliente/perfil", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const data = await r.json();
  if (cachedProfile) {
    cachedProfile = { ...cachedProfile, ...data };
  }
  return data;
}

export async function getDesktopInstallationId() {
  if (typeof window === "undefined") return "desktop-unknown";
  try {
    const hwid = await GetHWID();
    if (hwid && hwid !== "desktop-unknown") return hwid;
  } catch (e) {
    console.error("Failed to get HWID from backend:", e);
  }
  
  const key = "desktop_installation_id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const id = `desktop-${crypto.randomUUID()}`;
  localStorage.setItem(key, id);
  return id;
}

export type ServerBot = {
  id: string;
  version: string;
  download_url: string;
};

export type ServerInfo = {
  id: string;
  name: string;
  logo_url?: string;
  latest_bot: ServerBot | null;
};

let cachedModels: ServerInfo[] | null = null;
let cachedModelsTimestamp = 0;
const MODELS_CACHE_TTL_MS = 15_000;

export function clearCachedModels() {
  cachedModels = null;
  cachedModelsTimestamp = 0;
}

export async function getModels(forceRefresh = false): Promise<ServerInfo[]> {
  const isExpired = Date.now() - cachedModelsTimestamp > MODELS_CACHE_TTL_MS;
  if (!forceRefresh && !isExpired && cachedModels) return cachedModels;

  const r = await withClientAuth("/models");
  const data = await r.json();
  if (Array.isArray(data)) {
    cachedModels = data;
    cachedModelsTimestamp = Date.now();
  }
  return data;
}
