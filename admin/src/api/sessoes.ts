import { z } from "zod";
import { api } from "./client";

export const sessaoKeys = {
  all: ["sessoes"] as const,
  lists: () => [...sessaoKeys.all, "list"] as const,
  list: (params?: Record<string, unknown>) =>
    [...sessaoKeys.lists(), params] as const,
  details: () => [...sessaoKeys.all, "detail"] as const,
  detail: (id: string) => [...sessaoKeys.details(), id] as const,
  events: (id: string, params?: Record<string, unknown>) =>
    [...sessaoKeys.detail(id), "events", params] as const,
  stuckCheck: (id: string) =>
    [...sessaoKeys.detail(id), "stuck-check"] as const,
  activity: (range?: string) => [...sessaoKeys.all, "activity", range] as const,
};

export const SessionConfigSchema = z
  .object({
    goalType: z.string().optional(),
    goalValue: z.number().optional(),
    goalTime: z.string().optional(),
    goalAction: z.string().optional(),
    emergencyKey: z.string().optional(),
    notifyDiscord: z.boolean().optional(),
    cameraSensitivity: z.string().optional(),
  })
  .passthrough();
export type SessionConfig = z.infer<typeof SessionConfigSchema>;

export const SessaoSchema = z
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
    configuracao: SessionConfigSchema.nullish().catch(null),
    details_expired_at: z.string().nullish(),
    total_eventos: z.number().nullish(),
    erros: z.number().nullish(),
    janela_processo: z.string().optional().default("FiveM"),
    nome_utilizador: z
      .string()
      .nullish()
      .transform((value) => value ?? ""),
    utilizador_id: z
      .string()
      .nullish()
      .transform((v) => v ?? ""),
    duracao_segundos: z.number().optional().default(0),
    terminal_reason: z.string().nullable().optional(),
    estado: z.union([z.literal("ativa"), z.literal("concluida"), z.string()]),
    tem_erro: z.boolean().optional(),
    acoes_recolhidas: z.number().nullable().optional(),
    acoes_restantes: z.number().nullable().optional(),
  })
  .passthrough();
export type Sessao = z.infer<typeof SessaoSchema>;

export const SessionEventSchema = z
  .object({
    id: z.string(),
    session_id: z.string(),
    cursor: z.string().optional(),
    tipo: z.string(),
    ts: z.string(),
    received_at: z.string().nullable().optional(),
    source: z.string().nullable().optional(),
    client_seq: z.union([z.number(), z.string()]).nullable().optional(),
    meta: z.any().optional(),
  })
  .passthrough();
export type SessionEvent = z.infer<typeof SessionEventSchema>;

export const SessionEventsResponseSchema = z.object({
  sessao: SessaoSchema,
  events: z.array(SessionEventSchema),
  total: z.number(),
  has_more: z.boolean(),
});
export type SessionEventsResponse = z.infer<typeof SessionEventsResponseSchema>;

export const SessaoAtividadePointSchema = z.object({
  date: z.string(),
  sessoes: z.number(),
  concluidas: z.number(),
  conexoes: z.number().optional().default(0),
  ativas: z.number(),
});
export type SessaoAtividadePoint = z.infer<typeof SessaoAtividadePointSchema>;

export const StuckCheckResultSchema = z
  .object({
    isStuck: z.boolean(),
    consecutiveRelocates: z.number(),
    message: z.string().optional(),
    firstRelocateTs: z.string().nullable().optional(),
  })
  .passthrough();
export type StuckCheckResult = z.infer<typeof StuckCheckResultSchema>;

export interface ListSessoesParams {
  limit?: number;
  offset?: number;
  ativas_only?: boolean;
  q?: string;
}

export async function listSessoes(
  params?: ListSessoesParams,
): Promise<{ rows: Sessao[]; total: number }> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));
  if (params?.ativas_only) query.set("ativas_only", "true");
  if (params?.q) query.set("q", params.q);

  const qs = query.toString();
  const path = qs ? `/admin/sessoes?${qs}` : "/admin/sessoes";
  const raw = await api<{ rows: unknown[]; total: number }>(path);

  return {
    rows: z.array(SessaoSchema).parse(raw.rows || []),
    total: typeof raw.total === "number" ? raw.total : 0,
  };
}

export async function getSessao(
  id: string,
  signal?: AbortSignal,
): Promise<Sessao> {
  return SessaoSchema.parse(
    await api(
      "/admin/sessoes/" + encodeURIComponent(id) + "/summary",
      "GET",
      undefined,
      signal
        ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
        : AbortSignal.timeout(12000),
    ),
  );
}
export type TimelinePage = { events: SessionEvent[]; has_more: boolean };
export async function getTimeline(
  id: string,
  params: Record<string, string>,
  signal: AbortSignal,
): Promise<TimelinePage> {
  const path =
    "/admin/sessoes/" +
    encodeURIComponent(id) +
    "/timeline?" +
    new URLSearchParams(params);
  return SessionEventsResponseSchema.pick({
    events: true,
    has_more: true,
  }).parse(
    await api(
      path,
      "GET",
      undefined,
      signal
        ? AbortSignal.any([signal, AbortSignal.timeout(12000)])
        : AbortSignal.timeout(12000),
    ),
  );
}

export async function getSessaoEvents(
  id: string,
  params?: { limit?: number; offset?: number },
): Promise<SessionEventsResponse> {
  const query = new URLSearchParams();
  if (params?.limit !== undefined) query.set("limit", String(params.limit));
  if (params?.offset !== undefined) query.set("offset", String(params.offset));

  const qs = query.toString();
  const path = `/admin/sessoes/${encodeURIComponent(id)}/events${qs ? `?${qs}` : ""}`;
  const raw = await api<unknown>(path);
  return SessionEventsResponseSchema.parse(raw);
}

export async function getStuckCheck(id: string): Promise<StuckCheckResult> {
  const raw = await api<unknown>(
    `/admin/sessoes/${encodeURIComponent(id)}/stuck-check`,
  );
  return StuckCheckResultSchema.parse(raw);
}

export async function pararSessao(
  id: string,
  execute_action: boolean = true,
): Promise<{ ok?: boolean; dispatched_realtime?: boolean; message?: string }> {
  return api(`/admin/sessoes/${encodeURIComponent(id)}/parar`, "POST", {
    execute_action,
  });
}

export async function deleteSessao(
  id: string,
): Promise<{ ok: boolean; id: string }> {
  return api(`/admin/sessoes/${encodeURIComponent(id)}`, "DELETE");
}

export async function clearSessoesConcluidas(): Promise<{
  ok?: boolean;
  deleted: number;
}> {
  return api("/admin/sessoes?apenas_concluidas=true", "DELETE");
}

const ScreenshotSchema = z.object({
  ok: z.literal(true),
  id: z.string(),
  screenshot_b64: z
    .string()
    .regex(
      /^(?:data:image\/(?:jpeg|png);base64,)?(?:\/9j\/|iVBORw0KGgo)[A-Za-z0-9+/]+={0,2}$/,
    ),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  duration_ms: z.number().nonnegative(),
});

export async function screenshotSessao(id: string, signal: AbortSignal) {
  const raw = await api(
    `/admin/sessoes/${encodeURIComponent(id)}/screenshot`,
    "POST",
    undefined,
    signal,
  );
  const result = ScreenshotSchema.safeParse(raw);
  if (!result.success || result.data.id !== id) {
    throw new Error("A resposta da captura é inválida para esta sessão.");
  }
  return result.data;
}

export async function getSessaoAtividade(
  range: "24h" | "7d" | "30d" = "24h",
): Promise<SessaoAtividadePoint[]> {
  const raw = await api<unknown[]>(
    `/admin/sessoes/atividade?range=${encodeURIComponent(range)}`,
  );
  return z.array(SessaoAtividadePointSchema).parse(raw || []);
}
