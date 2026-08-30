import { SetAPIBaseURL, SetRefreshToken, GetHWID } from "@/wailsjs/go/auth/Service";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "https://vaivarrer.jauzin23.com";
const ACCESS_KEY = "cliente_access_token";
const REFRESH_KEY = "cliente_refresh_token";
const LICENSE_KEY = "cliente_license_key";

function getAccessToken() {
  return typeof window !== "undefined" ? localStorage.getItem(ACCESS_KEY) : null;
}

function setAccessToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_KEY, token);
}

function getRefreshToken() {
  return typeof window !== "undefined" ? localStorage.getItem(REFRESH_KEY) : null;
}

export async function setClientTokens(accessToken: string, refreshToken?: string) {
  setAccessToken(accessToken);
  if (typeof window !== "undefined" && refreshToken) {
    localStorage.setItem(REFRESH_KEY, refreshToken);
    await SetRefreshToken(refreshToken);
  }
  await SetAPIBaseURL(API_URL);
}

export function setClientLicenseKey(chave: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(LICENSE_KEY, chave);
}

export function getClientLicenseKey() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(LICENSE_KEY) ?? "";
}

export async function refreshClientAccessToken() {
  const refresh = getRefreshToken();
  if (!refresh) throw new Error("Sem refresh token");
  const r = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${refresh}`,
      "x-refresh-in-body": "1",
    },
  });
  if (!r.ok) throw new Error("Falha no refresh");
  const data = (await r.json()) as { accessToken: string; refreshToken?: string };
  await setClientTokens(data.accessToken, data.refreshToken);
  return data.accessToken;
}

export async function restoreSession() {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  try {
    await refreshClientAccessToken();
    return true;
  } catch {
    return false;
  }
}

async function withClientAuth(path: string, init: RequestInit = {}) {
  let access = getAccessToken();
  const headers = new Headers(init.headers);
  if (access) headers.set("Authorization", `Bearer ${access}`);
  const exec = () =>
    fetch(`${API_URL}${path}`, {
      ...init,
      headers,
    });

  let r = await exec();
  if (r.status === 401) {
    access = await refreshClientAccessToken();
    headers.set("Authorization", `Bearer ${access}`);
    r = await exec();
  }
  if (!r.ok) throw new Error(await r.text());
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

export async function clienteSessaoFecharAberta() {
  const r = await withClientAuth("/cliente/sessoes/fechar-aberta", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });
  return r.json();
}

export type ClienteSessao = {
  id: string;
  inicio_em: string;
  fim_em: string | null;
  hwid: string;
  servidor?: string;
  estado: "ativa" | "concluida";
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
  pais: string;
  fuso_horario: string;
  criado_em: string;
  chave?: string | null;
  chave_tipo?: string | null;
  expira_em?: string | null;
};

export type ClienteProfile = ClientePerfil;

export async function clienteMe(): Promise<ClientePerfil> {
  const r = await withClientAuth("/cliente/me");
  return r.json();
}

export async function clienteAtualizarPerfil(input: {
  nome_utilizador?: string;
  pais?: string;
  fuso_horario?: string;
}) {
  const r = await withClientAuth("/cliente/perfil", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return r.json();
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

export async function getModels(): Promise<ServerInfo[]> {
  const r = await withClientAuth("/models");
  return r.json();
}

