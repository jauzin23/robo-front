import { z } from "zod";
import { api } from "./client";

export const segurancaKeys = {
  all: ["seguranca"] as const,
  incidentes: (params?: Record<string, unknown>) =>
    [...segurancaKeys.all, "incidentes", params] as const,
};

export const IncidenteSegurancaSchema = z
  .object({
    id: z.string(),
    tipo: z.string(),
    id_utilizador: z.string().nullable().optional(),
    nome_utilizador: z.string().nullable().optional(),
    discord_id: z.string().nullable().optional(),
    chave: z.string().nullable().optional(),
    hwid_registado: z.string().nullable().optional(),
    hwid_tentativa: z.string().nullable().optional(),
    detalhes: z.any().nullable().optional(),
    ts: z.string(),
  })
  .passthrough();
export type IncidenteSeguranca = z.infer<typeof IncidenteSegurancaSchema>;

export const ListIncidentesResponseSchema = z.object({
  rows: z.array(IncidenteSegurancaSchema),
  total: z.number(),
});
export type ListIncidentesResponse = z.infer<
  typeof ListIncidentesResponseSchema
>;

export async function listIncidentes(params?: {
  limit?: number;
  offset?: number;
}): Promise<ListIncidentesResponse> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));

  const qs = query.toString();
  const path = qs
    ? `/admin/seguranca/incidentes?${qs}`
    : "/admin/seguranca/incidentes";
  const raw = await api<{ rows: unknown[]; total?: number }>(path);

  const rows = z.array(IncidenteSegurancaSchema).parse(raw.rows || []);
  const total = typeof raw.total === "number" ? raw.total : rows.length;

  return {
    rows,
    total,
  };
}
