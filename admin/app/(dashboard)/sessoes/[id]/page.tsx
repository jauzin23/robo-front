"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { apiGet, apiPost } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Timeline,
  TimelineItem,
  TimelineSeparator,
  TimelineIndicator,
} from "@/components/ui/timeline";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeftIcon,
  RotateCwIcon,
  Share2Icon,
  CopyIcon,
  CheckIcon,
  CompassIcon,
  CrosshairIcon,
  ZapIcon,
  ServerIcon,
  LaptopIcon,
  TerminalIcon,
  SearchIcon,
  CalendarIcon,
  AlertTriangleIcon,
  BugIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  SquareIcon,
  PlayIcon,
  EyeIcon,
  ClockIcon,
  TrendingDownIcon,
  MinusIcon,
  ActivityIcon,
  CameraIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  SessionScreenshotDialog,
  type ScreenshotData,
} from "@/components/session-screenshot-dialog";

// Interfaces

export interface SessionConfig {
  goalType?: string;
  goalValue?: number;
  goalTime?: string;
  goalAction?: string;
  emergencyKey?: string;
  notifyDiscord?: boolean;
  cameraSensitivity?: string;
}

interface SessaoInfo {
  id: string;
  inicio_em: string;
  fim_em?: string | null;
  hwid: string;
  servidor: string;
  janela_processo?: string;
  nome_utilizador: string;
  utilizador_id: string;
  duracao_segundos: number;
  estado: "ativa" | "concluida";
  acoes_recolhidas?: number | null;
  acoes_restantes?: number | null;
  configuracao?: SessionConfig | null;
}

interface SessionEvent {
  id: string;
  session_id: string;
  tipo: string;
  ts: string;
  meta: any;
}

interface SweepStep {
  step: number;
  total_steps?: number;
  angle_deg?: number;
  mickeys?: number;
  duration_ms?: number;
  startTs: string;
  endTs?: string;
  startSec: number;
  endSec?: number;
}

interface GroupedSweep {
  id: string;
  tipo: "SWEEP";
  startTs: string;
  endTs: string;
  startSec: number;
  endSec: number;
  duracaoSec: number;
  totalActiveMs: number;
  stepCount: number;
  totalStepsExpected: number;
  isInterrupted: boolean;
  minAngle: number;
  maxAngle: number;
  steps: SweepStep[];
}

interface ChronoItem {
  id: string;
  kind: "EVENT" | "SWEEP_GROUP";
  tipo: string;
  title: string;
  ts: string;
  endTs?: string;
  startSec: number;
  endSec?: number;
  duracaoSec?: number;
  meta?: any;
  sweep?: GroupedSweep;
}

// Formatação de Tempo

function formatDuration(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec % 60);
  return `${m}m ${s}s`;
}

function formatDurationDetailed(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = (totalSec % 60).toFixed(1);
  return `${m}m ${s}s`;
}

function formatRelativeSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1);
  return `+${m}:${s.padStart(4, "0")}s`;
}

function formatIsoTime(isoStr: string): string {
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString("pt-PT", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return isoStr;
  }
}

function formatIsoFull(isoStr: string): string {
  try {
    const d = new Date(isoStr);
    return `${d.toLocaleDateString("pt-PT")} ${d.toLocaleTimeString("pt-PT")}`;
  } catch {
    return isoStr;
  }
}

function formatGoalText(config?: SessionConfig | null): string {
  if (!config || !config.goalType) return "Padrão";
  switch (config.goalType) {
    case "complete":
      return "Concluir tudo";
    case "stop_at_one":
      return "Parar no 1 restante";
    case "count":
      return `Recolher ${config.goalValue ?? 0}`;
    case "remaining":
      return `Restar ${config.goalValue ?? 0}`;
    case "time":
      return `Até às ${config.goalTime || "--:--"}`;
    case "none":
      return "Sem meta definida";
    default:
      return config.goalType;
  }
}

function formatActionText(action?: string): string {
  switch (action) {
    case "f8_quit":
      return "F8 Quit (Fechar FiveM)";
    case "shutdown_pc":
      return "Desligar PC";
    case "lock_windows":
      return "Bloquear Windows";
    case "stop_agent":
      return "Parar Agente";
    default:
      return action ? action : "F8 Quit";
  }
}

// Humanização de Erros e Diagnósticos

function humanizeDiagnosticError(ev: any): string {
  if (!ev) return "Sem informação detalhada.";
  const meta = typeof ev.meta === "string" ? JSON.parse(ev.meta || "{}") : ev.meta || {};
  const errorRaw = meta.error || meta.message || meta.friendly_error || "";
  const exitCode = meta.exit_code;
  const combined = `${errorRaw} ${meta.stderr_tail || ""}`.toLowerCase();

  if (
    exitCode === 10 ||
    combined.includes("[screen_error]") ||
    combined.includes("windowed=1") ||
    combined.includes("windowed=2") ||
    combined.includes("janela")
  ) {
    return "O FiveM está em modo Janela (Windowed=1). Requer Ecrã Inteiro (Fullscreen) para evitar bloqueio anti-cheat.";
  }
  if (exitCode === 6 || combined.includes("[window_error]") || combined.includes("nenhuma janela")) {
    return "Nenhuma janela do FiveM / GTA V encontrada aberta.";
  }
  if (exitCode === 2 || combined.includes("[license_error]") || combined.includes("hwid")) {
    return "Erro de validação de licença ou hardware (HWID) não autorizado.";
  }
  if (exitCode === 3 || combined.includes("[model_error]")) {
    return "Falha ao carregar modelo de visão neural.";
  }
  if (
    combined.includes("nenhum executável") ||
    combined.includes("missing_executable") ||
    combined.includes("executável do bot") ||
    combined.includes("motor do agente não encontrado") ||
    combined.includes("executável indisponível")
  ) {
    return "Executável do motor do agente não encontrado no cliente (instalação incompleta ou ficheiro bloqueado/removido pelo antivírus).";
  }
  if (combined.includes("timeout") || combined.includes("tempo limite")) {
    return "Tempo limite excedido durante a inicialização do motor do agente.";
  }
  if (errorRaw === "unexpected_process_exit") {
    return "O processo do bot encerrou inesperadamente (terminado pelo utilizador ou SO).";
  }
  return errorRaw || "Falha crítica no executável";
}

function formatCrashOrError(errorRaw: string, meta?: any): string {
  return humanizeDiagnosticError({ meta: { error: errorRaw, ...(meta || {}) } });
}

const formatRelativeOffset = formatRelativeSec;
const MetadataSummary = MetaChips;

// Sub-Componente de Meta Chips

function MetaChips({ meta, onOpenRaw }: { meta: any; onOpenRaw?: () => void }) {
  const parsed = React.useMemo(() => {
    if (!meta) return null;
    if (typeof meta === "string") {
      try {
        return JSON.parse(meta);
      } catch {
        return { raw: meta };
      }
    }
    return meta;
  }, [meta]);

  if (!parsed || Object.keys(parsed).length === 0) {
    return <span className="text-muted-foreground/60 text-xs italic">-</span>;
  }

  const chips: Array<{ label: string; value: string }> = [];

  if (parsed.window) chips.push({ label: "Janela", value: String(parsed.window) });
  if (parsed.server_id) chips.push({ label: "Servidor", value: String(parsed.server_id) });
  if (parsed.target_hwnd) chips.push({ label: "HWND", value: String(parsed.target_hwnd) });
  if (parsed.reason) chips.push({ label: "Motivo", value: String(parsed.reason) });
  if (parsed.confidence !== undefined) {
    chips.push({ label: "Confiança", value: `${(Number(parsed.confidence) * 100).toFixed(0)}%` });
  }
  if (parsed.mickeys !== undefined && parsed.step === undefined) {
    chips.push({ label: "Mickeys", value: String(parsed.mickeys) });
  }
  if (parsed.duration_ms !== undefined) {
    chips.push({ label: "Duração", value: `${parsed.duration_ms}ms` });
  }
  if (parsed.exit_code !== undefined) {
    chips.push({ label: "Exit Code", value: String(parsed.exit_code) });
  }
  if (parsed.error || parsed.message) {
    chips.push({ label: "Erro", value: String(parsed.error || parsed.message) });
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {chips.length > 0 ? (
        chips.map((chip, idx) => (
          <span
            key={idx}
            className="inline-flex items-center gap-1 rounded-md bg-muted/50 px-2 py-0.5 font-mono text-[11px] text-foreground border border-border/50"
          >
            <span className="text-muted-foreground">{chip.label}:</span>
            <span className="font-semibold truncate max-w-[220px]">{chip.value}</span>
          </span>
        ))
      ) : (
        <span className="font-mono text-[11px] text-muted-foreground truncate max-w-xs">
          {JSON.stringify(parsed)}
        </span>
      )}

      {onOpenRaw && (
        <button
          type="button"
          onClick={onOpenRaw}
          className="text-[11px] text-primary hover:underline ml-1 cursor-pointer font-sans"
        >
          JSON
        </button>
      )}
    </div>
  );
}

// Componente Principal

export default function SessaoDetalhePage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.id as string;

  const [sessao, setSessao] = React.useState<SessaoInfo | null>(null);
  const [events, setEvents] = React.useState<SessionEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [stopping, setStopping] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Paginação e controlo de performance
  const [totalEvents, setTotalEvents] = React.useState(0);
  const [hasMoreEvents, setHasMoreEvents] = React.useState(false);
  const PAGE_LIMIT = 300;

  // Janela de renderização para poupar memória e evitar congelamento do browser
  const [timelineVisibleCount, setTimelineVisibleCount] = React.useState(150);
  const [tableVisibleCount, setTableVisibleCount] = React.useState(150);

  // Deteção de bot preso
  const [stuckInfo, setStuckInfo] = React.useState<{ stuck: boolean; consecutive_relocates: number; stuck_since?: string } | null>(null);

  // Filtros de visualização
  const [filterType, setFilterType] = React.useState<"todos" | "acoes" | "sweeps" | "alvos" | "erros">("todos");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [expandedSweeps, setExpandedSweeps] = React.useState<Record<string, boolean>>({});

  // Tabela: Modo agrupado vs detalhado bruto
  const [tableGroupedMode, setTableGroupedMode] = React.useState(true);

  // Modais de inspeção
  const [inspectEvent, setInspectEvent] = React.useState<SessionEvent | ChronoItem | null>(null);
  const [selectedErrorEvent, setSelectedErrorEvent] = React.useState<SessionEvent | null>(null);

  // Carregamento progressivo de dados
  const loadData = React.useCallback(
    async (showToast = false, append = false) => {
      if (!sessionId) return;
      try {
        if (!append) {
          setLoading(true);
        } else {
          setLoadingMore(true);
        }
        const offset = append ? events.length : 0;
        const res = await apiGet(`/admin/sessoes/${sessionId}/events?limit=${PAGE_LIMIT}&offset=${offset}`);
        setSessao(res.sessao);
        if (append) {
          setEvents((prev) => [...prev, ...(res.events || [])]);
        } else {
          setEvents(res.events || []);
          setTimelineVisibleCount(150);
          setTableVisibleCount(150);
        }
        setTotalEvents(res.total ?? (res.events || []).length);
        setHasMoreEvents(Boolean(res.has_more));
        if (showToast) toast.success("Telemetria da sessão atualizada.");
      } catch (err: any) {
        toast.error(err.message || "Erro ao carregar telemetria da sessão");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [sessionId, events.length],
  );

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // Monitorização em tempo real de estado preso (polling 15s quando ativa)
  React.useEffect(() => {
    if (!sessionId || sessao?.estado !== "ativa") return;
    const checkStuck = async () => {
      try {
        const res = await apiGet(`/admin/sessoes/${sessionId}/stuck-check`);
        setStuckInfo(res);
      } catch (_) {}
    };
    checkStuck();
    const interval = setInterval(checkStuck, 15_000);
    return () => clearInterval(interval);
  }, [sessionId, sessao?.estado]);

  const handleCopyLink = () => {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    toast.success("Link da sessão copiado.");
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleStopSession = async (executeAction = false) => {
    if (!sessionId) return;
    try {
      setStopping(true);
      const res: any = await apiPost(`/admin/sessoes/${sessionId}/parar`, { execute_action: executeAction });
      if (res?.dispatched_realtime) {
        toast.success(
          executeAction
            ? "Sessão interrompida e ordem de ação final enviada ao cliente!"
            : "Sessão interrompida instantaneamente no cliente!"
        );
      } else {
        toast.success("Comando de paragem enviado com sucesso!");
      }
      await loadData();
    } catch (err: any) {
      toast.error(err.message || "Erro ao parar sessão");
    } finally {
      setStopping(false);
    }
  };

  const [takingScreenshot, setTakingScreenshot] = React.useState(false);
  const [screenshotData, setScreenshotData] = React.useState<ScreenshotData | null>(null);
  const [screenshotDialogOpen, setScreenshotDialogOpen] = React.useState(false);

  const handleTakeScreenshot = async () => {
    if (!sessionId) return;
    try {
      setTakingScreenshot(true);
      toast.loading("A solicitar captura de ecrã ao utilizador...", { id: "screenshot-req" });
      const res: any = await apiPost(`/admin/sessoes/${sessionId}/screenshot`);
      toast.dismiss("screenshot-req");
      if (res && res.screenshot_b64) {
        setScreenshotData({
          screenshot_b64: res.screenshot_b64,
          width: res.width,
          height: res.height,
          duration_ms: res.duration_ms,
          timestamp: new Date().toISOString(),
          windowTitle: sessao?.janela_processo || "FiveM",
        });
        setScreenshotDialogOpen(true);
        toast.success(`Captura obtida com sucesso em ${res.duration_ms || 0}ms!`);
      } else {
        toast.error("Resposta da captura inválida");
      }
    } catch (err: any) {
      toast.dismiss("screenshot-req");
      const msg = err.message || "";
      if (msg.includes("504") || msg.toLowerCase().includes("timeout") || msg.toLowerCase().includes("tempo limite")) {
        toast.error("Tempo limite excedido: o bot do cliente demorou a responder ao pedido.");
      } else if (msg.includes("desconect") || msg.includes("disconnect")) {
        toast.error("Cliente offline: o bot fechou ou perdeu a ligação em tempo real.");
      } else {
        toast.error(msg || "Erro ao obter captura de ecrã");
      }
    } finally {
      setTakingScreenshot(false);
    }
  };

  const toggleSweepExpand = (id: string) => {
    setExpandedSweeps((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Agrupamento Cronológico de Sweeps e Eventos
  const { chronoItems, groupedTableRows, stats } = React.useMemo(() => {
    if (!sessao) {
      return {
        chronoItems: [] as ChronoItem[],
        groupedTableRows: [] as ChronoItem[],
        stats: {
          sweepsCount: 0,
          totalSweepSteps: 0,
          targetsLockedCount: 0,
          sprintDurationSec: 0,
          crashesCount: 0,
          errorsCount: 0,
          lastCrashOrError: null as any,
          initialActionsCount: null as number | null,
          currentActionsRemaining: null as number | null,
          actionsCollectedCount: 0,
        },
      };
    }

    const sessionStartMs = new Date(sessao.inicio_em).getTime();

    const apiCollected = typeof sessao?.acoes_recolhidas === "number" ? sessao.acoes_recolhidas : null;
    const apiRemaining = typeof sessao?.acoes_restantes === "number" ? sessao.acoes_restantes : null;

    let sweepsCount = 0;
    let totalSweepSteps = 0;
    let targetsLockedCount = 0;
    let sprintDurationSec = 0;
    let crashesCount = 0;
    let errorsCount = 0;
    let lastCrashOrError: any = null;
    let initialActionsCount: number | null = null;
    let currentActionsRemaining: number | null = apiRemaining;
    let actionsCollectedCount = apiCollected ?? 0;

    const items: ChronoItem[] = [];
    let currentSweep: GroupedSweep | null = null;

    const closeCurrentSweep = (interrupted = false) => {
      if (!currentSweep) return;
      if (interrupted && currentSweep.stepCount < currentSweep.totalStepsExpected) {
        currentSweep.isInterrupted = true;
      }
      currentSweep.duracaoSec = Math.max(0.1, currentSweep.endSec - currentSweep.startSec);

      sweepsCount++;
      totalSweepSteps += currentSweep.stepCount;

      const sweepObj = { ...currentSweep };
      items.push({
        id: sweepObj.id,
        kind: "SWEEP_GROUP",
        tipo: "SWEEP",
        title: sweepObj.isInterrupted
          ? `Varrimento Interrompido (${sweepObj.stepCount}/${sweepObj.totalStepsExpected} passos)`
          : `Varrimento de Setor (${sweepObj.stepCount} passos)`,
        ts: sweepObj.startTs,
        endTs: sweepObj.endTs,
        startSec: sweepObj.startSec,
        endSec: sweepObj.endSec,
        duracaoSec: sweepObj.duracaoSec,
        sweep: sweepObj,
      });

      currentSweep = null;
    };

    const sortedEvents = [...events].sort(
      (a, b) => new Date(a.ts).getTime() - new Date(b.ts).getTime(),
    );

    // Percorrer eventos cronologicamente
    for (let i = 0; i < sortedEvents.length; i++) {
      const ev = sortedEvents[i];
      const evMs = new Date(ev.ts).getTime();
      const evSec = Math.max(0, (evMs - sessionStartMs) / 1000);
      const meta = typeof ev.meta === "string" ? JSON.parse(ev.meta || "{}") : ev.meta || {};
      const tipoUpper = (ev.tipo || "").toUpperCase();

      // Caso 1: SWEEP_START
      if (tipoUpper === "SWEEP_START") {
        const stepNum = meta.step || 1;
        const totalSteps = meta.total_steps || 6;
        const angle = meta.angle_deg ?? 0;
        const mickeys = meta.mickeys ?? 0;

        if (currentSweep) {
          if (stepNum === 1) {
            closeCurrentSweep(false);
          }
        }

        if (!currentSweep) {
          currentSweep = {
            id: `sweep-group-${i}`,
            tipo: "SWEEP",
            startTs: ev.ts,
            endTs: ev.ts,
            startSec: evSec,
            endSec: evSec + 0.1,
            duracaoSec: 0.1,
            totalActiveMs: 0,
            stepCount: 0,
            totalStepsExpected: totalSteps,
            isInterrupted: false,
            minAngle: angle,
            maxAngle: angle,
            steps: [],
          };
        }

        currentSweep.stepCount = Math.max(currentSweep.stepCount, stepNum);
        currentSweep.minAngle = Math.min(currentSweep.minAngle, angle);
        currentSweep.maxAngle = Math.max(currentSweep.maxAngle, angle);
        currentSweep.steps.push({
          step: stepNum,
          total_steps: totalSteps,
          angle_deg: angle,
          mickeys,
          startTs: ev.ts,
          startSec: evSec,
        });

        continue;
      }

      // Caso 2: SWEEP_END
      if (tipoUpper === "SWEEP_END") {
        if (currentSweep) {
          currentSweep.endTs = ev.ts;
          currentSweep.endSec = evSec;
          const durMs = meta.duration_ms || 100;
          currentSweep.totalActiveMs += durMs;

          if (currentSweep.steps.length > 0) {
            const lastStep = currentSweep.steps[currentSweep.steps.length - 1];
            lastStep.endTs = ev.ts;
            lastStep.endSec = evSec;
            lastStep.duration_ms = durMs;
            if (meta.mickeys !== undefined) lastStep.mickeys = meta.mickeys;
          }

          if (currentSweep.stepCount >= currentSweep.totalStepsExpected) {
            closeCurrentSweep(false);
          }
        }
        continue;
      }

      // Qualquer outro evento interrompe o sweep se estava aberto
      if (currentSweep) {
        closeCurrentSweep(true);
      }

      // Caso 3: TARGET_LOCKED
      if (tipoUpper === "TARGET_LOCKED") {
        targetsLockedCount++;
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: "Alvo Bloqueado",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 4: TARGET_LOST
      if (tipoUpper === "TARGET_LOST") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: "Alvo Perdido",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 5: SPRINT
      if (tipoUpper === "SPRINT_START") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: "Início de Corrida (W+Shift)",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }
      if (tipoUpper === "SPRINT_END") {
        const dur = meta.duration_ms ? meta.duration_ms / 1000 : 1;
        sprintDurationSec += dur;
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: "Fim de Corrida",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 6: AIM_CORRECTION
      if (tipoUpper === "AIM_CORRECTION") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Ajuste de Mira (${meta.mickeys ?? 0} mickeys)`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 6.9: ADMIN_STOP (Interrupção Remota pelo Administrador)
      if (tipoUpper === "ADMIN_STOP") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: "Interrupção Remota pelo Administrador",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 7: BOT_START / BOT_STOP / SESSION_START / SESSION_STOP
      if (tipoUpper === "BOT_START" || tipoUpper === "SESSION_START") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: tipoUpper === "SESSION_START" ? "Sessão Iniciada no Cliente" : "Inicialização do Agente",
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }
      if (tipoUpper === "BOT_STOP" || tipoUpper === "SESSION_STOP") {
        const done = typeof meta?.actions_done === "number" ? meta.actions_done : parseInt(meta?.actions_done, 10);
        if (!isNaN(done) && done > 0) {
          actionsCollectedCount = Math.max(actionsCollectedCount, done);
        }
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: tipoUpper === "SESSION_STOP" ? "Sessão Concluída no Cliente" : `Encerramento do Agente (${meta?.reason || "Parado"})`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 7.1: GOAL_REACHED (Meta Concluída pelo Motor)
      if (tipoUpper === "GOAL_REACHED") {
        const done = typeof meta?.actions_done === "number" ? meta.actions_done : parseInt(meta?.actions_done, 10);
        const rem = typeof meta?.remaining === "number" ? meta.remaining : parseInt(meta?.remaining, 10);
        if (!isNaN(done) && done > 0) {
          actionsCollectedCount = Math.max(actionsCollectedCount, done);
        }
        if (!isNaN(rem)) {
          currentActionsRemaining = rem;
        }
        const doneText = !isNaN(done) ? `${done} cócós recolhidos` : "Meta alcançada";
        const remText = !isNaN(rem) ? `, ${rem} restantes` : "";
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Meta Concluída (${doneText}${remText})`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 8: ACTIONS_UPDATE (OCR de Ações Restantes / Cócós)
      if (tipoUpper === "ACTIONS_UPDATE") {
        const remaining = typeof meta?.remaining === "number" ? meta.remaining : parseInt(meta?.remaining, 10);
        if (!isNaN(remaining)) {
          if (initialActionsCount === null) {
            initialActionsCount = remaining;
          }
          currentActionsRemaining = remaining;
          const collectedFromDelta = Math.max(0, (initialActionsCount ?? remaining) - remaining);
          actionsCollectedCount = Math.max(actionsCollectedCount, collectedFromDelta);
        }

        const prevText = meta?.previous !== undefined && meta?.previous !== null ? ` (anterior: ${meta.previous})` : "";
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Ações Restantes: ${meta?.remaining ?? "?"}${prevText}`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 8.1: BOT_UNSTICK (Desbloqueio Autónomo Anti-Stuck)
      if (tipoUpper === "BOT_UNSTICK") {
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Desbloqueio Anti-Stuck (Viragem ${meta.angle_deg ?? 150}°)`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      if (tipoUpper === "TIMEOUT") {
        errorsCount++;
        const desc = "Tempo Limite de Sessão / Inatividade Excedido";
        if (!lastCrashOrError) lastCrashOrError = { tipo: ev.tipo, message: desc, meta, ts: ev.ts, id: ev.id };
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: desc,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Caso 8: CRASH ou ERROS
      if (tipoUpper.includes("CRASH")) {
        crashesCount++;
        const desc = formatCrashOrError(meta.error || meta.message || "Falha crítica", meta);
        lastCrashOrError = { tipo: ev.tipo, message: desc, meta, ts: ev.ts, id: ev.id };
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Crash Detetado: ${desc}`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      if (tipoUpper.includes("ERROR") || (tipoUpper.includes("WARNING") && meta.level === "ERROR")) {
        errorsCount++;
        const desc = formatCrashOrError(meta.message || meta.error || "Erro de execução", meta);
        if (!lastCrashOrError) lastCrashOrError = { tipo: ev.tipo, message: desc, meta, ts: ev.ts, id: ev.id };
        items.push({
          id: ev.id || `ev-${i}`,
          kind: "EVENT",
          tipo: ev.tipo,
          title: `Erro: ${desc}`,
          ts: ev.ts,
          startSec: evSec,
          meta,
        });
        continue;
      }

      // Outros
      items.push({
        id: ev.id || `ev-${i}`,
        kind: "EVENT",
        tipo: ev.tipo,
        title: ev.tipo,
        ts: ev.ts,
        startSec: evSec,
        meta,
      });
    }

    if (currentSweep) {
      closeCurrentSweep(true);
    }

    if (apiCollected !== null) {
      actionsCollectedCount = Math.max(actionsCollectedCount, apiCollected);
    }
    if (currentActionsRemaining === null && apiRemaining !== null) {
      currentActionsRemaining = apiRemaining;
    }

    return {
      chronoItems: items,
      groupedTableRows: items,
      stats: {
        sweepsCount,
        totalSweepSteps,
        targetsLockedCount,
        sprintDurationSec,
        crashesCount,
        errorsCount,
        lastCrashOrError,
        initialActionsCount,
        currentActionsRemaining,
        actionsCollectedCount,
      },
    };
  }, [sessao, events]);

  // Itens Filtrados da Timeline
  const filteredChronoItems = React.useMemo(() => {
    return chronoItems.filter((item) => {
      if (filterType === "sweeps" && item.tipo !== "SWEEP") return false;
      if (filterType === "alvos" && !item.tipo.includes("TARGET")) return false;
      if (filterType === "erros" && !item.tipo.includes("CRASH") && !item.tipo.includes("ERROR")) return false;
      if (filterType === "acoes" && item.tipo !== "ACTIONS_UPDATE" && item.tipo !== "GOAL_REACHED") return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesTitle = item.title.toLowerCase().includes(q);
        const matchesTipo = item.tipo.toLowerCase().includes(q);
        const matchesMeta = item.meta ? JSON.stringify(item.meta).toLowerCase().includes(q) : false;
        const matchesSweep = item.sweep
          ? item.sweep.steps.some(
              (s) =>
                String(s.step).includes(q) ||
                String(s.angle_deg).includes(q) ||
                String(s.mickeys).includes(q),
            )
          : false;
        return matchesTitle || matchesTipo || matchesMeta || matchesSweep;
      }

      return true;
    });
  }, [chronoItems, filterType, searchQuery]);

  const filteredRawEvents = React.useMemo(() => {
    return events.filter((ev) => {
      if (filterType === "sweeps" && !ev.tipo.includes("SWEEP")) return false;
      if (filterType === "alvos" && !ev.tipo.includes("TARGET")) return false;
      if (filterType === "erros" && !ev.tipo.includes("CRASH") && !ev.tipo.includes("ERROR")) return false;
      if (filterType === "acoes" && ev.tipo !== "ACTIONS_UPDATE" && ev.tipo !== "GOAL_REACHED") return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          ev.tipo.toLowerCase().includes(q) ||
          JSON.stringify(ev.meta).toLowerCase().includes(q) ||
          ev.ts.includes(q)
        );
      }
      return true;
    });
  }, [events, filterType, searchQuery]);

  return (
    <div className="flex flex-1 flex-col gap-6 max-w-6xl mx-auto w-full pb-12">
      {/* 1. Header da Página */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => router.push("/sessoes")}
            className="rounded-xl border-border hover:bg-muted"
            title="Voltar à lista de sessões"
          >
            <ArrowLeftIcon className="size-4" />
          </Button>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                Timeline da Sessão
              </h1>
              {sessao && (
                sessao.estado === "ativa" ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 font-medium"
                  >
                    Em Execução
                  </Badge>
                ) : stats.crashesCount > 0 || stats.errorsCount > 0 ? (
                  <Badge variant="destructive" className="gap-1 font-semibold">
                    <AlertTriangleIcon className="size-3" />
                    Falhada
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="text-muted-foreground font-medium">
                    Concluída
                  </Badge>
                )
              )}
            </div>

            <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 font-mono">
              <span className="text-foreground font-semibold">
                @{sessao?.nome_utilizador || "..."}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <ServerIcon className="size-3" />
                {sessao?.servidor || "Servidor Padrão"}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <CalendarIcon className="size-3" />
                {sessao?.inicio_em
                  ? new Date(sessao.inicio_em).toLocaleString("pt-PT")
                  : "..."}
              </span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <LaptopIcon className="size-3" />
                {sessao?.janela_processo || "FiveM"}
              </span>
            </p>
          </div>
        </div>

        {/* Ações */}
        <div className="flex items-center gap-2">
          {sessao?.estado === "ativa" && (
            <>
              <Button
                variant="outline"
                size="sm"
                isDisabled={takingScreenshot || stopping}
                onPress={handleTakeScreenshot}
                className="gap-1.5 text-xs rounded-lg cursor-pointer"
              >
                <CameraIcon className={`size-3.5 ${takingScreenshot ? "animate-pulse text-primary" : ""}`} />
                <span>{takingScreenshot ? "A capturar..." : "Capturar Ecrã"}</span>
              </Button>

              <DropdownMenuTrigger>
                <Button
                  variant="destructive"
                  size="sm"
                  isDisabled={stopping || takingScreenshot}
                  className="gap-1.5 text-xs rounded-lg font-medium shadow-xs cursor-pointer"
                >
                  <SquareIcon className="size-3.5 fill-current" />
                  <span>{stopping ? "A parar..." : "Parar Sessão"}</span>
                  <ChevronDownIcon className="size-3 opacity-70 ml-0.5" />
                </Button>
                <DropdownMenu className="w-64" placement="bottom end">
                  <DropdownMenuItem onAction={() => handleStopSession(false)} className="cursor-pointer">
                    <SquareIcon className="size-3.5 text-muted-foreground mr-2 fill-current" />
                    <div>
                      <div className="font-semibold text-xs">Parar Apenas o Agente</div>
                      <div className="text-[10px] text-muted-foreground">Termina o bot; mantém o jogo aberto</div>
                    </div>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onAction={() => handleStopSession(true)} variant="destructive" className="cursor-pointer">
                    <ZapIcon className="size-3.5 mr-2" />
                    <div>
                      <div className="font-semibold text-xs">Parar e Executar Ação Final</div>
                      <div className="text-[10px] opacity-80">
                        {sessao?.configuracao?.goalAction === "shutdown_pc"
                          ? "Para o bot e desliga o PC"
                          : sessao?.configuracao?.goalAction === "lock_windows"
                          ? "Para o bot e bloqueia o Windows"
                          : "Para o bot e fecha o FiveM (F8 Quit)"}
                      </div>
                    </div>
                  </DropdownMenuItem>
                </DropdownMenu>
              </DropdownMenuTrigger>
            </>
          )}

          <Button
            variant="outline"
            size="sm"
            onPress={handleCopyLink}
            className="gap-1.5 text-xs rounded-lg"
          >
            {copiedLink ? (
              <>
                <CheckIcon className="size-3.5 text-emerald-500" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Share2Icon className="size-3.5" />
                <span>Partilhar</span>
              </>
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onPress={() => loadData(true)}
            className="gap-1.5 text-xs rounded-lg"
          >
            <RotateCwIcon className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </Button>
        </div>
      </div>

      {/* Alerta de bot preso em varrimento continuo */}
      {stuckInfo?.stuck && sessao?.estado === "ativa" && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in-0 duration-200">
          <div className="flex items-start gap-3">
            <AlertTriangleIcon className="size-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  Bot Preso / Fora da Área ({stuckInfo.consecutive_relocates} rotações 360° sem alvos)
                </h3>
                <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/15 text-[10px] font-bold">
                  Anti-Stuck
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-mono">
                O bot está em varrimento sucessivo sem encontrar alvos. O jogador pode ter saído da zona ou terminado as tarefas.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="destructive"
              size="sm"
              isDisabled={stopping}
              onPress={() => handleStopSession(true)}
              className="gap-1.5 text-xs font-semibold cursor-pointer shadow-xs"
            >
              <SquareIcon className="size-3.5 fill-current" />
              Parar e Executar Ação Final
            </Button>
          </div>
        </div>
      )}

      {/* Aviso de Erro / Crash */}
      {(stats.crashesCount > 0 || stats.errorsCount > 0) && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangleIcon className="size-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  {stats.crashesCount > 0
                    ? `${stats.crashesCount} Falha Crítica / Crash Registado`
                    : `${stats.errorsCount} Erro(s) de Execução`}
                </h3>
                <Badge variant="destructive" className="text-[10px] uppercase font-bold">
                  Diagnóstico Disponível
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1 font-mono">
                {stats.lastCrashOrError?.message || "Ocorreu uma falha no executável do bot."}
              </p>
            </div>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onPress={() => {
              const target =
                events.find((e) => e.tipo.includes("CRASH")) ||
                events.find((e) => e.tipo.includes("ERROR")) ||
                null;
              setSelectedErrorEvent(target);
            }}
            className="gap-1.5 text-xs font-semibold shrink-0"
          >
            <TerminalIcon className="size-3.5" />
            Ver Diagnóstico Completo
          </Button>
        </div>
      )}

      {/* Configuração da Sessão (Condição, Ação e Parâmetros) */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
          <div className="flex items-center gap-2">
            <CrosshairIcon className="size-4 text-primary" />
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Configuração da Sessão
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-muted-foreground">Meta:</span>
            <Badge variant="outline" className="font-semibold text-xs border-border bg-muted/40 text-foreground">
              {formatGoalText(sessao?.configuracao)}
            </Badge>
            <span className="text-muted-foreground ml-1">Ação:</span>
            <Badge variant="secondary" className="font-semibold text-xs text-muted-foreground">
              {formatActionText(sessao?.configuracao?.goalAction)}
            </Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 text-xs">
          <div>
            <span className="text-[11px] text-muted-foreground block">Condição de Paragem</span>
            <span className="font-medium text-foreground">
              {formatGoalText(sessao?.configuracao)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Ação Programada</span>
            <span className="font-medium text-foreground">
              {formatActionText(sessao?.configuracao?.goalAction)}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Tecla de Emergência</span>
            <span className="font-mono font-medium text-foreground">
              {sessao?.configuracao?.emergencyKey || "Q"}
            </span>
          </div>
          <div>
            <span className="text-[11px] text-muted-foreground block">Notificação Discord</span>
            <span className="font-medium text-foreground">
              {sessao?.configuracao?.notifyDiscord !== false ? "Ativa" : "Desativada"}
            </span>
          </div>
        </div>
      </div>

      {/* 2. KPI Cards da Sessão */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {/* Cócós / Ações Recolhidas */}
        <Card className="rounded-xl border-emerald-500/30 bg-emerald-500/[0.03]">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center justify-between">
              <span>Cócós Recolhidos</span>
              <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 border-emerald-500/30 text-emerald-500 font-mono">
                OCR
              </Badge>
            </CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums text-foreground">
              {stats.actionsCollectedCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-muted-foreground font-mono">
            {stats.currentActionsRemaining !== null ? (
              <span>
                {stats.currentActionsRemaining} restante(s)
                {stats.initialActionsCount !== null ? ` • início: ${stats.initialActionsCount}` : ""}
              </span>
            ) : stats.initialActionsCount !== null ? (
              `Início: ${stats.initialActionsCount}`
            ) : (
              "A aguardar leitura OCR"
            )}
          </CardContent>
        </Card>

        {/* Varrimentos */}
        <Card className="rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs font-medium">
              Varrimentos 360°
            </CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums">
              {stats.sweepsCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-muted-foreground font-mono">
            {stats.totalSweepSteps} passos no total
          </CardContent>
        </Card>

        {/* Alvos */}
        <Card className="rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs font-medium">
              Alvos Detectados
            </CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums">
              {stats.targetsLockedCount}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-muted-foreground font-mono">
            Deteções YOLO
          </CardContent>
        </Card>

        {/* Duração Ativa */}
        <Card className="rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs font-medium">
              Duração da Sessão
            </CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums font-mono">
              {formatDuration(sessao?.duracao_segundos || 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-muted-foreground font-mono">
            {chronoItems.length} eventos consolidados
          </CardContent>
        </Card>

        {/* Estado Operacional */}
        <Card className="rounded-xl">
          <CardHeader className="p-4 pb-2">
            <CardDescription className="text-xs font-medium">
              Estado do Executável
            </CardDescription>
            <CardTitle className="text-2xl font-bold tabular-nums">
              {stats.crashesCount > 0 ? (
                <span className="text-destructive font-bold">Falha</span>
              ) : stats.errorsCount > 0 ? (
                <span className="text-amber-500 font-bold">Avisos</span>
              ) : (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">Estável</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0 text-[11px] text-muted-foreground font-mono">
            {stats.crashesCount + stats.errorsCount} ocorrências
          </CardContent>
        </Card>
      </div>

      {/* 3. Barra de Filtros da Timeline */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/20 p-3 rounded-xl border">
        <div className="flex items-center gap-1.5 overflow-x-auto text-xs pb-1 sm:pb-0">
          {(
            [
              { id: "todos", label: "Todos" },
              { id: "acoes", label: "Apenas Ações" },
              { id: "sweeps", label: `Varrimentos (${stats.sweepsCount})` },
              { id: "alvos", label: `Alvos (${stats.targetsLockedCount})` },
              { id: "erros", label: `Falhas (${stats.crashesCount + stats.errorsCount})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setFilterType(t.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap text-xs ${
                filterType === t.id
                  ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/40"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Pesquisar evento ou passo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 text-xs h-8"
          />
        </div>
      </div>

      {/* 4. Timeline Cronológica Vertical */}
      <div className="rounded-xl border bg-card p-4 sm:p-6 shadow-xs">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <ActivityIcon className="size-4 text-primary" />
              Cronologia de Execução
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {filteredChronoItems.length} eventos · sweeps agrupados · offsets relativos ao início da sessão
            </p>
          </div>
        </div>

        {filteredChronoItems.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <ClockIcon className="size-8 text-muted-foreground/30 mx-auto" />
            <div className="text-sm font-medium text-muted-foreground">
              {loading ? "A carregar telemetria..." : "Nenhum evento corresponde aos filtros selecionados."}
            </div>
            {!loading && filterType !== "todos" && (
              <button
                type="button"
                onClick={() => setFilterType("todos")}
                className="text-xs text-primary hover:underline underline-offset-2"
              >
                Ver todos os eventos
              </button>
            )}
          </div>
        ) : (
          <Timeline orientation="vertical" className="max-w-3xl">
            {filteredChronoItems.slice(0, timelineVisibleCount).map((item, idx) => {
              const isSweep = item.kind === "SWEEP_GROUP";
              const isSessionStart = item.tipo === "SESSION_START";
              const isBotStart = item.tipo === "BOT_START";
              const isSessionStop = item.tipo === "SESSION_STOP";
              const isBotStop = item.tipo === "BOT_STOP";
              const isAdminStop = item.tipo === "ADMIN_STOP";
              const isStart = isSessionStart || isBotStart;
              const isStop = isSessionStop || isBotStop;
              const isTarget = item.tipo.includes("TARGET");
              const isTargetLocked = item.tipo === "TARGET_LOCKED";
              const isSprint = item.tipo.includes("SPRINT");
              const isAim = item.tipo.includes("AIM");
              const isActions = item.tipo === "ACTIONS_UPDATE";
              const isGoal = item.tipo === "GOAL_REACHED";
              const isUnstick = item.tipo === "BOT_UNSTICK";
              const isCrash = item.tipo.includes("CRASH");
              const isError = item.tipo.includes("ERROR") || item.tipo === "TIMEOUT";
              const isImportant = isStart || isStop || isCrash || isError || isUnstick || isGoal || isAdminStop;

              // Time gap indicator
              const prevItem = filteredChronoItems[idx - 1];
              const gapSec = prevItem ? item.startSec - prevItem.startSec : 0;
              const showGapLabel = gapSec > 60; // more than 1 min gap → label
              const gapLabel = gapSec > 3600
                ? `+${Math.floor(gapSec / 3600)}h ${Math.floor((gapSec % 3600) / 60)}m de intervalo`
                : `+${Math.floor(gapSec / 60)}m ${Math.floor(gapSec % 60)}s de intervalo`;

              // ACTIONS_UPDATE: compute delta from previous actions event
              let actionsDelta: number | null = null;
              if (isActions && item.meta?.previous !== undefined && item.meta?.previous !== null && item.meta?.remaining !== undefined) {
                const prev = Number(item.meta.previous);
                const curr = Number(item.meta.remaining);
                if (!isNaN(prev) && !isNaN(curr)) {
                  actionsDelta = curr - prev;
                }
              }

              // Dot style
              const dotClass = isAdminStop
                ? "border-rose-500 bg-rose-500/20"
                : isCrash
                ? "border-destructive bg-destructive/20"
                : isError
                ? "border-amber-500 bg-amber-500/20"
                : isGoal
                ? "border-emerald-500 bg-emerald-500/20"
                : isUnstick
                ? "border-purple-500 bg-purple-500/20"
                : isStart
                ? "border-primary bg-primary/20"
                : isStop
                ? "border-muted-foreground/60 bg-muted/60"
                : isTargetLocked
                ? "border-emerald-500 bg-emerald-500/20"
                : isTarget
                ? "border-amber-400 bg-amber-400/10"
                : isActions
                ? "border-blue-500 bg-blue-500/15"
                : isSprint || isAim
                ? "border-primary/30 bg-background"
                : "border-primary/30 bg-background";

              // Card border/bg
              const cardClass = isAdminStop
                ? "border-rose-500/40 bg-rose-500/[0.04]"
                : isCrash
                ? "border-destructive/40 bg-destructive/[0.03]"
                : isError
                ? "border-amber-500/30 bg-amber-500/[0.02]"
                : isGoal
                ? "border-emerald-500/40 bg-emerald-500/[0.04]"
                : isUnstick
                ? "border-purple-500/30 bg-purple-500/[0.03]"
                : isStart
                ? "border-primary/25 bg-primary/[0.02]"
                : isTargetLocked
                ? "border-emerald-500/25 bg-emerald-500/[0.02]"
                : isActions
                ? "border-blue-500/25 bg-blue-500/[0.02]"
                : "border-border/60";

              // Badge style
              const badgeVariant: "destructive" | "outline" | "secondary" =
                isAdminStop || isCrash || isError ? "destructive" :
                isGoal || isTargetLocked || isActions || isUnstick ? "outline" :
                "secondary";
              const badgeExtraClass =
                isAdminStop ? "border-rose-500/50 text-rose-600 dark:text-rose-400 bg-rose-500/15 font-semibold" :
                isGoal ? "border-emerald-500/50 text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 font-semibold" :
                isUnstick ? "border-purple-500/40 text-purple-600 dark:text-purple-400 bg-purple-500/10" :
                isTargetLocked ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10" :
                isActions ? "border-blue-500/40 text-blue-600 dark:text-blue-400 bg-blue-500/10" :
                isStart ? "border-primary/40 text-primary bg-primary/10" :
                "";

              return (
                <React.Fragment key={item.id}>
                  {/* Gap time label */}
                  {showGapLabel && idx > 0 && (
                    <div className="ms-7 -mt-3 mb-1 flex items-center gap-2">
                      <div className="h-px flex-1 bg-border/40" />
                      <span className="text-[10px] text-muted-foreground/60 font-mono whitespace-nowrap flex items-center gap-1">
                        <ClockIcon className="size-2.5" />
                        {gapLabel}
                      </span>
                      <div className="h-px flex-1 bg-border/40" />
                    </div>
                  )}

                  <TimelineItem step={idx + 1} className="transition-all">
                    <TimelineSeparator />

                    {/* Dot */}
                    <TimelineIndicator
                      className={`flex items-center justify-center ${dotClass} ${
                        isImportant ? "size-5" : isTargetLocked || isActions ? "size-4" : "size-3.5"
                      }`}
                    >
                      {isAdminStop && <SquareIcon className="size-2 fill-rose-500 text-rose-500" />}
                      {isStart && <PlayIcon className="size-2 fill-primary text-primary" />}
                      {isStop && !isAdminStop && <SquareIcon className="size-2 fill-muted-foreground text-muted-foreground" />}
                      {isGoal && <CheckIcon className="size-2 text-emerald-500 stroke-[3]" />}
                      {isSweep && <CompassIcon className="size-2 text-primary" />}
                      {isTargetLocked && <CrosshairIcon className="size-2 text-emerald-500" />}
                      {isTarget && !isTargetLocked && <CrosshairIcon className="size-2 text-amber-400" />}
                      {isSprint && <ZapIcon className="size-2 text-primary/60" />}
                      {isAim && <CrosshairIcon className="size-2 text-primary/60" />}
                      {isActions && <ActivityIcon className="size-2 text-primary" />}
                      {(isCrash || isError) && <AlertTriangleIcon className="size-2 text-destructive" />}
                    </TimelineIndicator>

                    {/* Card */}
                    <Card className={`w-full border transition-shadow hover:shadow-sm bg-card/80 ${cardClass}`}>
                      <CardHeader className="p-3 pb-1.5">
                        {/* Row: timestamp + badges */}
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 font-mono text-[11px]">
                            <span className="font-semibold text-foreground tabular-nums">
                              {formatRelativeOffset(item.startSec)}
                            </span>
                            <span className="text-muted-foreground/60">
                              {new Date(item.ts).toLocaleTimeString("pt-PT")}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isSweep && (
                              <Badge variant="outline" className="font-mono text-[10px] gap-1 h-5">
                                <CompassIcon className="size-2.5" />
                                {item.sweep?.isInterrupted ? "Interrompido" : "360°"}
                              </Badge>
                            )}
                            <Badge
                              variant={badgeVariant}
                              className={`text-[10px] font-mono h-5 ${badgeExtraClass}`}
                            >
                              {item.tipo}
                            </Badge>
                          </div>
                        </div>

                        {/* Title */}
                        <p className="text-sm font-semibold text-foreground mt-1 leading-snug">
                          {item.title}
                        </p>

                        {/* ACTIONS_UPDATE: delta pill */}
                        {isActions && actionsDelta !== null && (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            {actionsDelta < 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                                <TrendingDownIcon className="size-3" />
                                {Math.abs(actionsDelta)} {Math.abs(actionsDelta) === 1 ? "ação recolhida" : "ações recolhidas"}
                              </span>
                            ) : actionsDelta === 0 ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-muted/50 border border-border/50 px-2 py-0.5 text-[11px] font-mono text-muted-foreground">
                                <MinusIcon className="size-3" />
                                Sem alteração
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                                +{actionsDelta} (aumento)
                              </span>
                            )}
                          </div>
                        )}
                      </CardHeader>

                      <CardContent className="p-3 pt-1.5 space-y-2 text-xs">
                        {/* Sweep grouped content */}
                        {isSweep && item.sweep && (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground font-mono text-[11px]">
                              <span>
                                <span className="text-foreground font-semibold">{item.sweep.stepCount}</span>
                                {" "}passos
                              </span>
                              <span>
                                <span className="text-foreground font-semibold">{item.sweep.duracaoSec.toFixed(1)}s</span>
                                {" "}duração
                              </span>
                              <span>
                                {item.sweep.minAngle}°–{item.sweep.maxAngle}°
                              </span>
                              <span>
                                <span className="text-foreground font-semibold">{item.sweep.totalActiveMs}ms</span>
                                {" "}ativo
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleSweepExpand(item.id)}
                              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors font-medium"
                            >
                              {expandedSweeps[item.id] ? (
                                <ChevronUpIcon className="size-3.5" />
                              ) : (
                                <ChevronDownIcon className="size-3.5" />
                              )}
                              {expandedSweeps[item.id]
                                ? `Ocultar ${item.sweep.steps.length} passos`
                                : `Ver ${item.sweep.steps.length} passos individuais`}
                            </button>

                            {expandedSweeps[item.id] && (
                              <div className="rounded-lg border bg-muted/20 overflow-hidden animate-in slide-in-from-top-1 duration-150">
                                <div className="grid grid-cols-4 gap-1 px-3 py-1.5 border-b text-[10px] text-muted-foreground uppercase font-semibold bg-muted/30">
                                  <span>Passo</span>
                                  <span>Ângulo</span>
                                  <span>Mickeys</span>
                                  <span className="text-right">Duração</span>
                                </div>
                                <div className="divide-y divide-border/30 max-h-52 overflow-y-auto font-mono">
                                  {item.sweep.steps.map((st, sIdx) => (
                                    <div key={sIdx} className="grid grid-cols-4 gap-1 px-3 py-1.5 text-[11px] hover:bg-muted/20 transition-colors">
                                      <span className="font-semibold text-foreground">#{st.step}</span>
                                      <span className="text-primary">{st.angle_deg !== undefined ? `${st.angle_deg}°` : "-"}</span>
                                      <span className="text-muted-foreground">{st.mickeys ?? "-"}</span>
                                      <span className="text-right text-muted-foreground">{st.duration_ms ? `${st.duration_ms}ms` : "-"}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Other event metadata */}
                        {!isSweep && item.meta && (
                          <div className="flex flex-col gap-1.5">
                            <MetadataSummary
                              meta={item.meta}
                              onOpenRaw={() => setInspectEvent(item)}
                            />

                            {(isCrash || isError) && (
                              <div className="pt-0.5">
                                <Button
                                  variant="outline"
                                  size="xs"
                                  onPress={() => {
                                    setSelectedErrorEvent({
                                      id: item.id,
                                      session_id: sessionId || "",
                                      tipo: item.tipo,
                                      ts: item.ts,
                                      meta: item.meta,
                                    });
                                  }}
                                  className="h-6 gap-1 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/10"
                                >
                                  <TerminalIcon className="size-3" />
                                  <span>Abrir Diagnóstico</span>
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </TimelineItem>
                </React.Fragment>
              );
            })}
          </Timeline>
        )}

        {filteredChronoItems.length > timelineVisibleCount && (
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 border-t mt-4">
            <p className="text-xs text-muted-foreground font-mono">
              A exibir {timelineVisibleCount} de {filteredChronoItems.length} eventos agrupados carregados.
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onPress={() => setTimelineVisibleCount((prev) => prev + 150)}
                className="text-xs cursor-pointer"
              >
                Mostrar mais 150
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => setTimelineVisibleCount(filteredChronoItems.length)}
                className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Mostrar todos ({filteredChronoItems.length})
              </Button>
            </div>
          </div>
        )}

        {hasMoreEvents && (
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t mt-4 bg-muted/10 p-3 rounded-lg border">
            <div>
              <p className="text-xs font-semibold text-foreground">
                Existem mais eventos na base de dados ({totalEvents - events.length} não descarregados)
              </p>
              <p className="text-[11px] text-muted-foreground">
                O carregamento em blocos protege a memória RAM e previne lentidão no navegador.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              isDisabled={loadingMore}
              onPress={() => loadData(false, true)}
              className="gap-2 text-xs font-medium cursor-pointer shrink-0"
            >
              <RotateCwIcon className={`size-3.5 ${loadingMore ? "animate-spin text-primary" : ""}`} />
              <span>{loadingMore ? "A carregar telemetria..." : `Descarregar mais ${PAGE_LIMIT} eventos`}</span>
            </Button>
          </div>
        )}
      </div>

      {/* 5. Tabela de Logs / Registo Cronológico de Telemetria */}
      <div className="rounded-xl border bg-card p-4 sm:p-6 shadow-xs flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <TerminalIcon className="size-4 text-primary" />
              Registo Cronológico de Telemetria
            </h3>
            <p className="text-xs text-muted-foreground">
              Inspeção granular de cada evento registado pelo agente durante esta sessão.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Toggle de Agrupamento */}
            <div className="flex items-center bg-muted/40 p-0.5 rounded-lg border text-xs">
              <button
                type="button"
                onClick={() => setTableGroupedMode(true)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  tableGroupedMode
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Agrupado ({filteredChronoItems.length})
              </button>
              <button
                type="button"
                onClick={() => setTableGroupedMode(false)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  !tableGroupedMode
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Bruto ({filteredRawEvents.length})
              </button>
            </div>
          </div>
        </div>

        {/* Tabela */}
        <div className="overflow-x-auto rounded-xl border bg-background/50 max-h-[600px] scrollbar-thin">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-muted/40 border-b text-[11px] text-muted-foreground uppercase sticky top-0 backdrop-blur-xs z-10">
              <tr>
                <th className="py-2.5 px-3 w-28 whitespace-nowrap">Tempo (+Rel.)</th>
                <th className="py-2.5 px-3 w-44 whitespace-nowrap">Tipo de Evento</th>
                <th className="py-2.5 px-3">Resumo Técnico & Metadados</th>
                <th className="py-2.5 px-3 text-right w-24 whitespace-nowrap">Hora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {tableGroupedMode ? (
                // MODO AGRUPADO (Com sweeps consolidados)
                filteredChronoItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground text-xs">
                      {loading ? "A carregar telemetria..." : "Nenhum evento corresponde aos filtros selecionados."}
                    </td>
                  </tr>
                ) : (
                  filteredChronoItems.slice(0, tableVisibleCount).map((row) => {
                    const isSweep = row.kind === "SWEEP_GROUP";
                    const isCrash = row.tipo.includes("CRASH");
                    const isError = row.tipo.includes("ERROR");

                    return (
                      <React.Fragment key={row.id}>
                        <tr
                          className={`transition-colors ${
                            isCrash
                              ? "bg-destructive/5 hover:bg-destructive/10"
                              : isError
                              ? "bg-amber-500/5 hover:bg-amber-500/10"
                              : "hover:bg-muted/30"
                          }`}
                        >
                          <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap align-top font-medium pt-3">
                            {formatRelativeOffset(row.startSec)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold whitespace-nowrap align-top pt-2.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge
                                variant={isCrash || isError ? "destructive" : "outline"}
                                className="font-mono text-[10px]"
                              >
                                {row.tipo}
                              </Badge>
                              {isSweep && row.sweep && (
                                <Badge variant="secondary" className="font-mono text-[10px]">
                                  {row.sweep.stepCount} passos
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 align-top">
                            {isSweep && row.sweep ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 py-1">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-semibold text-foreground">
                                    {row.title}
                                  </span>
                                  <span className="text-muted-foreground">
                                    • Ângulos: {row.sweep.minAngle}° a {row.sweep.maxAngle}°
                                  </span>
                                  <span className="text-muted-foreground">
                                    • Duração ativa: {row.sweep.totalActiveMs}ms
                                  </span>
                                </div>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onPress={() => toggleSweepExpand(row.id)}
                                  className="h-6 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                                >
                                  {expandedSweeps[row.id] ? (
                                    <>
                                      <ChevronUpIcon className="size-3" />
                                      <span>Ocultar passos</span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDownIcon className="size-3" />
                                      <span>Ver {row.sweep.stepCount} passos</span>
                                    </>
                                  )}
                                </Button>
                              </div>
                            ) : (
                              <MetadataSummary
                                meta={row.meta}
                                onOpenRaw={() => setInspectEvent(row)}
                              />
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right text-muted-foreground whitespace-nowrap text-[11px] align-top pt-3 font-mono">
                            {new Date(row.ts).toLocaleTimeString("pt-PT")}
                          </td>
                        </tr>

                        {/* Sub-tabela de passos de sweep expandida */}
                        {isSweep && row.sweep && expandedSweeps[row.id] && (
                          <tr className="bg-muted/15">
                            <td colSpan={4} className="p-3 pl-8">
                              <div className="rounded-lg border bg-background/80 p-2.5 text-xs">
                                <div className="text-[11px] font-semibold text-foreground mb-1.5">
                                  Detalhamento Granular dos {row.sweep.stepCount} Passos do Varrimento:
                                </div>
                                <div className="grid grid-cols-4 gap-2 text-[10px] uppercase font-semibold text-muted-foreground pb-1 border-b">
                                  <span>Passo</span>
                                  <span>Ângulo Yaw</span>
                                  <span>Mickeys</span>
                                  <span className="text-right">Duração (ms)</span>
                                </div>
                                <div className="divide-y divide-border/30">
                                  {row.sweep.steps.map((s, idx) => (
                                    <div key={idx} className="grid grid-cols-4 gap-2 py-1 text-[11px] font-mono">
                                      <span className="text-foreground font-semibold">
                                        Passo {s.step} de {s.total_steps || 6}
                                      </span>
                                      <span className="text-primary font-medium">
                                        {s.angle_deg !== undefined ? `${s.angle_deg}°` : "-"}
                                      </span>
                                      <span className="text-muted-foreground">
                                        {s.mickeys ?? "-"}
                                      </span>
                                      <span className="text-right text-muted-foreground">
                                        {s.duration_ms ? `${s.duration_ms}ms` : "-"}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )
              ) : (
                // MODO BRUTO (Cada evento individual)
                events.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground text-xs">
                      Nenhum evento registado.
                    </td>
                  </tr>
                ) : (
                  events.slice(0, tableVisibleCount).map((ev, i) => {
                    const evMs = new Date(ev.ts).getTime();
                    const startMs = sessao ? new Date(sessao.inicio_em).getTime() : evMs;
                    const relSec = Math.max(0, (evMs - startMs) / 1000);
                    const isCrash = ev.tipo.includes("CRASH");
                    const isError = ev.tipo.includes("ERROR");

                    return (
                      <tr
                        key={ev.id || i}
                        className={`hover:bg-muted/30 transition-colors ${
                          isCrash
                            ? "bg-destructive/5 hover:bg-destructive/10"
                            : isError
                            ? "bg-amber-500/5 hover:bg-amber-500/10"
                            : ""
                        }`}
                      >
                        <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap align-top font-medium pt-3">
                          {formatRelativeOffset(relSec)}
                        </td>
                        <td className="py-2.5 px-3 font-semibold whitespace-nowrap align-top pt-2.5">
                          <Badge
                            variant={isCrash || isError ? "destructive" : "outline"}
                            className="font-mono text-[10px]"
                          >
                            {ev.tipo}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 align-top">
                          <MetadataSummary
                            meta={ev.meta}
                            onOpenRaw={() => setInspectEvent(ev)}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right text-muted-foreground whitespace-nowrap text-[11px] align-top pt-3 font-mono">
                          {new Date(ev.ts).toLocaleTimeString("pt-PT")}
                        </td>
                      </tr>
                    );
                  })
                )
              )}
            </tbody>
          </table>
        </div>

        {((tableGroupedMode && filteredChronoItems.length > tableVisibleCount) ||
          (!tableGroupedMode && events.length > tableVisibleCount)) && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t text-xs text-muted-foreground">
            <span className="font-mono">
              A exibir {tableVisibleCount} de {tableGroupedMode ? filteredChronoItems.length : events.length} registos carregados.
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="xs"
                onPress={() => setTableVisibleCount((prev) => prev + 150)}
                className="cursor-pointer"
              >
                Mostrar mais 150 registos
              </Button>
              <Button
                variant="ghost"
                size="xs"
                onPress={() => setTableVisibleCount(tableGroupedMode ? filteredChronoItems.length : events.length)}
                className="cursor-pointer"
              >
                Mostrar todos ({tableGroupedMode ? filteredChronoItems.length : events.length})
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL DE INSPEÇÃO JSON (Clean & Crisp) */}
      <Dialog
        isOpen={!!inspectEvent}
        onOpenChange={(open) => !open && setInspectEvent(null)}
        className="max-w-xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground text-base">
            <TerminalIcon className="size-4 text-primary" />
            <span>Metadados do Evento: {inspectEvent?.tipo}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Timestamp: {inspectEvent?.ts ? new Date(inspectEvent.ts).toLocaleString("pt-PT") : "-"}
          </DialogDescription>
        </DialogHeader>

        {inspectEvent && (
          <div className="space-y-3">
            <pre className="rounded-xl border bg-muted/30 p-3.5 text-xs font-mono text-foreground overflow-x-auto max-h-80 leading-relaxed scrollbar-thin">
              {JSON.stringify(inspectEvent.meta || inspectEvent, null, 2)}
            </pre>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
          <Button
            variant="outline"
            size="sm"
            onPress={() => {
              if (!inspectEvent) return;
              navigator.clipboard.writeText(
                JSON.stringify(inspectEvent.meta || inspectEvent, null, 2),
              );
              toast.success("JSON copiado para a área de transferência.");
            }}
            className="gap-1.5 text-xs"
          >
            <CopyIcon className="size-3.5" />
            Copiar JSON
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onPress={() => setInspectEvent(null)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </Dialog>

      {/* MODAL DE DIAGNÓSTICO DE ERRO / CRASH */}
      <Dialog
        isOpen={!!selectedErrorEvent}
        onOpenChange={(open) => !open && setSelectedErrorEvent(null)}
        className="max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground text-base">
            <BugIcon className="size-4.5 text-destructive" />
            <span>Diagnóstico de Falha: {selectedErrorEvent?.tipo}</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            Registado em{" "}
            {selectedErrorEvent?.ts
              ? new Date(selectedErrorEvent.ts).toLocaleString("pt-PT")
              : "data desconhecida"}
          </DialogDescription>
        </DialogHeader>

        {selectedErrorEvent && (
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1 text-xs font-mono">
            {/* Mensagem principal */}
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-1">
              <span className="text-[10px] uppercase font-bold text-destructive">
                Descrição do Erro:
              </span>
              <div className="text-sm font-semibold text-foreground">
                {selectedErrorEvent.meta?.error ||
                  selectedErrorEvent.meta?.message ||
                  selectedErrorEvent.meta?.reason ||
                  selectedErrorEvent.tipo}
              </div>
            </div>

            {/* Traceback */}
            {selectedErrorEvent.meta?.traceback && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-foreground">Traceback Python:</span>
                <pre className="rounded-lg border bg-muted/40 p-3 text-[11px] text-foreground overflow-x-auto whitespace-pre max-h-48 scrollbar-thin">
                  {selectedErrorEvent.meta.traceback}
                </pre>
              </div>
            )}

            {/* Stderr Tail */}
            {selectedErrorEvent.meta?.stderr_tail && (
              <div className="space-y-1">
                <span className="text-[11px] font-semibold text-foreground">Últimas Linhas Stderr:</span>
                <pre className="rounded-lg border bg-muted/40 p-3 text-[11px] text-amber-500 overflow-x-auto whitespace-pre max-h-48 scrollbar-thin">
                  {selectedErrorEvent.meta.stderr_tail}
                </pre>
              </div>
            )}

            {/* Metadados JSON */}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-foreground">Metadados JSON:</span>
              <pre className="rounded-lg border bg-muted/40 p-2.5 text-[10px] text-muted-foreground overflow-x-auto whitespace-pre max-h-36 scrollbar-thin">
                {JSON.stringify(selectedErrorEvent.meta, null, 2)}
              </pre>
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
          <Button
            variant="outline"
            size="sm"
            onPress={() => {
              if (!selectedErrorEvent) return;
              const text = JSON.stringify(selectedErrorEvent.meta || selectedErrorEvent, null, 2);
              navigator.clipboard.writeText(text);
              toast.success("Diagnóstico copiado.");
            }}
            className="gap-1.5 text-xs"
          >
            <CopyIcon className="size-3.5" />
            Copiar Diagnóstico
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onPress={() => setSelectedErrorEvent(null)}
            className="text-xs"
          >
            Fechar
          </Button>
        </DialogFooter>
      </Dialog>

      <SessionScreenshotDialog
        isOpen={screenshotDialogOpen}
        onOpenChange={setScreenshotDialogOpen}
        data={screenshotData}
        sessionId={sessionId}
      />
    </div>
  );
}
