import { z } from "zod";
import { api } from "./client";

export const licencaKeys = {
  all: ["licencas"] as const,
  lists: () => [...licencaKeys.all, "list"] as const,
  list: (params?: Record<string, unknown>) =>
    [...licencaKeys.lists(), params] as const,
  stats: () => [...licencaKeys.all, "stats"] as const,
  details: () => [...licencaKeys.all, "detail"] as const,
  detail: (id: string) => [...licencaKeys.details(), id] as const,
  sessoes: (id: string) => [...licencaKeys.detail(id), "sessoes"] as const,
};

export const LicencaSchema = z
  .object({
    id: z.string(),
    nome_utilizador: z
      .string()
      .nullish()
      .transform((v) => v ?? "Anónimo"),
    discord_id: z.string().nullable().optional(),
    hwid: z.string().nullable().optional(),
    chave: z.string(),
    chave_tipo: z.string(),
    expira_em: z.string().nullable().optional(),
    bloqueado: z.boolean().optional().default(false),
    role: z.string().optional().default("user"),
    criado_em: z.string(),
    status: z.union([
      z.literal("ativa"),
      z.literal("expirada"),
      z.literal("vitalicio"),
      z.string(),
    ]),
  })
  .passthrough();
export type Licenca = z.infer<typeof LicencaSchema>;

export const LicencaStatsSchema = z
  .object({
    total: z.number(),
    ativas: z.number(),
    expiradas: z.number(),
    vitalicias: z.number(),
    com_hwid: z.number(),
  })
  .passthrough();
export type LicencaStats = z.infer<typeof LicencaStatsSchema>;

export const LicencaDetailStatsSchema = z
  .object({
    total_sessoes: z.number().optional().default(0),
    sessoes_ativas: z.number().optional().default(0),
    ultima_sessao_em: z.string().nullable().optional(),
    tempo_total_segundos: z.number().optional().default(0),
  })
  .passthrough();

export const LicencaDetailSchema = LicencaSchema.extend({
  stats: LicencaDetailStatsSchema,
});
export type LicencaDetail = z.infer<typeof LicencaDetailSchema>;

export const UserSessaoSchema = z
  .object({
    id: z.string(),
    inicio_em: z.string(),
    fim_em: z.string().nullable().optional(),
    hwid: z
      .string()
      .nullish()
      .transform((v) => v ?? ""),
    servidor: z
      .string()
      .nullish()
      .transform((v) => v ?? ""),
    janela_processo: z.string().optional(),
    duracao_segundos: z.number().optional().default(0),
    estado: z.union([z.literal("ativa"), z.literal("concluida"), z.string()]),
    acoes_recolhidas: z.number().nullable().optional(),
  })
  .passthrough();
export type UserSessao = z.infer<typeof UserSessaoSchema>;

export interface ListLicencasParams {
  limit?: number;
  offset?: number;
  q?: string;
  tipo?: string;
  status?: string;
}

export interface CreateLicencaData {
  nome_utilizador: string;
  tipo: string;
  expira_em?: string | null;
  discord_id?: string | null;
}

export interface UpdateLicencaData {
  nome_utilizador?: string;
  tipo?: string;
  expira_em?: string | null;
  bloqueado?: boolean;
  discord_id?: string | null;
  hwid?: string | null;
  role?: string;
}

export interface RenewLicencaData {
  tipo?: string;
  expira_em?: string;
  extender?: boolean;
  dias?: number;
}

export async function listLicencas(
  params?: ListLicencasParams,
): Promise<{ rows: Licenca[]; total: number }> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));
  if (params?.q) query.set("q", params.q);
  if (params?.tipo) query.set("tipo", params.tipo);
  if (params?.status) query.set("status", params.status);

  const qs = query.toString();
  const path = qs ? `/admin/licencas?${qs}` : "/admin/licencas";
  const raw = await api<{ rows: unknown[]; total: number }>(path);

  return {
    rows: z.array(LicencaSchema).parse(raw.rows || []),
    total: typeof raw.total === "number" ? raw.total : (raw.rows || []).length,
  };
}

export async function getLicencaStats(): Promise<LicencaStats> {
  const raw = await api<unknown>("/admin/licencas/stats");
  return LicencaStatsSchema.parse(raw);
}

export async function getLicenca(id: string): Promise<LicencaDetail> {
  const raw = await api<unknown>(`/admin/licencas/${encodeURIComponent(id)}`);
  return LicencaDetailSchema.parse(raw);
}

export async function getLicencaSessoes(id: string): Promise<UserSessao[]> {
  const raw = await api<unknown[]>(
    `/admin/licencas/${encodeURIComponent(id)}/sessoes`,
  );
  return z.array(UserSessaoSchema).parse(raw || []);
}

export async function createLicenca(data: CreateLicencaData): Promise<{
  id: string;
  chave: string;
  tipo: string;
  expira_em?: string | null;
  dm_enviada?: boolean;
}> {
  return api("/admin/licencas", "POST", data);
}

export async function updateLicenca(
  id: string,
  data: UpdateLicencaData,
): Promise<Licenca> {
  const raw = await api<unknown>(
    `/admin/licencas/${encodeURIComponent(id)}`,
    "PATCH",
    data,
  );
  return LicencaSchema.parse(raw);
}

export async function renewLicenca(
  id: string,
  data: RenewLicencaData,
): Promise<{ ok: boolean; tipo: string; expira_em: string | null }> {
  return api(
    `/admin/licencas/${encodeURIComponent(id)}/renovar`,
    "PATCH",
    data,
  );
}

export async function resetHwid(
  id: string,
): Promise<{ ok: boolean; id: string; nome_utilizador: string }> {
  return api(`/admin/licencas/${encodeURIComponent(id)}/reset-hwid`, "PATCH");
}

export async function regenerateKey(
  id: string,
): Promise<{ ok: boolean; chave: string; dm_enviada?: boolean }> {
  return api(
    `/admin/licencas/${encodeURIComponent(id)}/regenerar-chave`,
    "POST",
  );
}

export async function revokeLicenca(
  id: string,
): Promise<{ ok: boolean; id: string; expira_em: string }> {
  return api(`/admin/licencas/${encodeURIComponent(id)}/revogar`, "POST");
}

export async function deleteLicenca(
  id: string,
): Promise<{ ok: boolean; id: string }> {
  return api(`/admin/licencas/${encodeURIComponent(id)}`, "DELETE");
}
