"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { apiGet } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ArrowLeftIcon,
  RotateCwIcon,
  Share2Icon,
  CopyIcon,
  CheckIcon,
  CompassIcon,
  CrosshairIcon,
  ZapIcon,
  ClockIcon,
  ServerIcon,
  LaptopIcon,
  ZoomInIcon,
  ZoomOutIcon,
  Maximize2Icon,
  SlidersHorizontalIcon,
  LayersIcon,
  InfoIcon,
  TerminalIcon,
  SearchIcon,
  CalendarIcon,
  SparklesIcon,
} from "lucide-react";
import { toast } from "sonner";

// ─── Interfaces ─────────────────────────────────────────────────────────────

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
}

interface SessionEvent {
  id: string;
  session_id: string;
  tipo: string;
  ts: string;
  meta: any;
}

interface TimelineBlock {
  id: string;
  tipo: "SWEEP" | "TRACKING" | "SPRINT" | "AIM" | "OTHER";
  subtipo: string;
  startSec: number;
  endSec: number;
  duracaoSec: number;
  meta: any;
  tsRaw: string;
}

// ─── Formatação de Tempo ─────────────────────────────────────────────────────

function formatDuration(totalSec: number): string {
  if (isNaN(totalSec) || totalSec < 0) totalSec = 0;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const ms = Math.floor((totalSec % 1) * 10);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins.toString().padStart(2, "0")}m ${secs.toString().padStart(2, "0")}s`;
  }
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}.${ms}`;
}

function formatRulerTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

export default function SessaoTimelinePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const sessionId = params?.id;

  const [sessao, setSessao] = React.useState<SessaoInfo | null>(null);
  const [events, setEvents] = React.useState<SessionEvent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [copiedLink, setCopiedLink] = React.useState(false);

  // Controles de Visualização da Timeline
  const [pixelsPerSec, setPixelsPerSec] = React.useState(14); // escala padrão
  const [hoveredTime, setHoveredTime] = React.useState<number | null>(null);
  const [hoveredBlock, setHoveredBlock] = React.useState<TimelineBlock | null>(null);
  const [tooltipPos, setTooltipPos] = React.useState<{ x: number; y: number } | null>(null);
  const [searchFilter, setSearchFilter] = React.useState("");

  // Filtros de faixas visíveis
  const [showSweeps, setShowSweeps] = React.useState(true);
  const [showTracking, setShowTracking] = React.useState(true);
  const [showSprint, setShowSprint] = React.useState(true);
  const [showAim, setShowAim] = React.useState(true);

  const timelineContainerRef = React.useRef<HTMLDivElement>(null);

  // ─── Carregamento de Dados ──────────────────────────────────────────────────
  const loadData = React.useCallback(
    async (showToast = false) => {
      if (!sessionId) return;
      try {
        setLoading(true);
        const res = await apiGet(`/admin/sessoes/${sessionId}/events`);
        setSessao(res.sessao);
        setEvents(res.events || []);
        if (showToast) toast.success("Eventos da sessão atualizados!");
      } catch (err: any) {
        toast.error(err.message || "Erro ao carregar dados da timeline da sessão");
      } finally {
        setLoading(false);
      }
    },
    [sessionId],
  );

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // ─── QoL: Copiar Link da Sessão ─────────────────────────────────────────────
  function handleCopyLink() {
    if (typeof window === "undefined") return;
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    toast.success("Link da sessão copiado para partilhar!");
    setTimeout(() => setCopiedLink(false), 2500);
  }

  // ─── Processamento Temporal dos Blocos ─────────────────────────────────────
  const { blocks, totalDurationSec, stats } = React.useMemo(() => {
    if (!sessao) {
      return {
        blocks: [] as TimelineBlock[],
        totalDurationSec: 60,
        stats: {
          sweepsCount: 0,
          targetsLockedCount: 0,
          sprintDurationSec: 0,
          aimCorrectionsCount: 0,
          avgConfidence: 0,
        },
      };
    }

    const sessionStartMs = new Date(sessao.inicio_em).getTime();
    let sessionEndMs = sessao.fim_em ? new Date(sessao.fim_em).getTime() : 0;

    if (events.length > 0) {
      const lastEventMs = new Date(events[events.length - 1].ts).getTime();
      sessionEndMs = Math.max(sessionEndMs, lastEventMs);
    }
    if (sessionEndMs <= sessionStartMs) {
      sessionEndMs = sessionStartMs + Math.max(sessao.duracao_segundos * 1000, 30000);
    }

    const calculatedTotalSec = Math.max(15, (sessionEndMs - sessionStartMs) / 1000);

    const processedBlocks: TimelineBlock[] = [];
    let activeSweep: { startSec: number; meta: any; tsRaw: string } | null = null;
    let activeTracking: { startSec: number; meta: any; tsRaw: string } | null = null;
    let activeSprint: { startSec: number; meta: any; tsRaw: string } | null = null;

    let sweepsCount = 0;
    let targetsLockedCount = 0;
    let sprintDurationSec = 0;
    let aimCorrectionsCount = 0;
    let confidencesSum = 0;

    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      const evMs = new Date(ev.ts).getTime();
      const evSec = Math.max(0, (evMs - sessionStartMs) / 1000);

      const tipo = ev.tipo?.toUpperCase();
      const meta = typeof ev.meta === "string" ? JSON.parse(ev.meta || "{}") : ev.meta || {};

      // 1. SWEEPS
      if (tipo === "SWEEP_START") {
        sweepsCount++;
        activeSweep = { startSec: evSec, meta, tsRaw: ev.ts };
      } else if (tipo === "SWEEP_END") {
        if (activeSweep) {
          const duration = Math.max(0.3, evSec - activeSweep.startSec);
          processedBlocks.push({
            id: `sweep-${idx}`,
            tipo: "SWEEP",
            subtipo: `Passo ${activeSweep.meta.step || 1}: ${activeSweep.meta.angle_deg || 0}°`,
            startSec: activeSweep.startSec,
            endSec: evSec,
            duracaoSec: duration,
            meta: { ...activeSweep.meta, ...meta },
            tsRaw: activeSweep.tsRaw,
          });
          activeSweep = null;
        } else {
          // Evento de fim sem início prévio (cria bloco curto)
          const dur = meta.duration_ms ? meta.duration_ms / 1000 : 0.8;
          processedBlocks.push({
            id: `sweep-${idx}`,
            tipo: "SWEEP",
            subtipo: "Varrimento Setor",
            startSec: Math.max(0, evSec - dur),
            endSec: evSec,
            duracaoSec: dur,
            meta,
            tsRaw: ev.ts,
          });
        }
      }

      // 2. TRACKING
      if (tipo === "TARGET_LOCKED") {
        targetsLockedCount++;
        if (meta.confidence) confidencesSum += Number(meta.confidence);

        if (activeTracking) {
          // Fecha anterior se não foi fechado
          processedBlocks.push({
            id: `track-${idx}-prev`,
            tipo: "TRACKING",
            subtipo: `Alvo Bloqueado`,
            startSec: activeTracking.startSec,
            endSec: evSec,
            duracaoSec: Math.max(0.2, evSec - activeTracking.startSec),
            meta: activeTracking.meta,
            tsRaw: activeTracking.tsRaw,
          });
        }
        activeTracking = { startSec: evSec, meta, tsRaw: ev.ts };
      } else if (tipo === "TARGET_LOST") {
        if (activeTracking) {
          processedBlocks.push({
            id: `track-${idx}`,
            tipo: "TRACKING",
            subtipo: `Alvo Concluído`,
            startSec: activeTracking.startSec,
            endSec: evSec,
            duracaoSec: Math.max(0.2, evSec - activeTracking.startSec),
            meta: { ...activeTracking.meta, lostMeta: meta },
            tsRaw: activeTracking.tsRaw,
          });
          activeTracking = null;
        }
      }

      // 3. SPRINT (Corrida W + Shift)
      if (tipo === "SPRINT_START") {
        activeSprint = { startSec: evSec, meta, tsRaw: ev.ts };
      } else if (tipo === "SPRINT_END") {
        if (activeSprint) {
          const duration = Math.max(0.1, evSec - activeSprint.startSec);
          sprintDurationSec += duration;
          processedBlocks.push({
            id: `sprint-${idx}`,
            tipo: "SPRINT",
            subtipo: `Corrida W+Shift`,
            startSec: activeSprint.startSec,
            endSec: evSec,
            duracaoSec: duration,
            meta: { ...activeSprint.meta, ...meta },
            tsRaw: activeSprint.tsRaw,
          });
          activeSprint = null;
        }
      }

      // 4. AIM CORRECTION
      if (tipo === "AIM_CORRECTION") {
        aimCorrectionsCount++;
        processedBlocks.push({
          id: `aim-${idx}`,
          tipo: "AIM",
          subtipo: `Mickeys: ${meta.mickeys || 0}`,
          startSec: evSec,
          endSec: evSec + 0.25, // micro-bloco visual
          duracaoSec: 0.25,
          meta,
          tsRaw: ev.ts,
        });
      }
    }

    // Fechar blocos ainda pendentes no fim da sessão
    if (activeSweep !== null) {
      const sweep = activeSweep as { startSec: number; meta: any; tsRaw: string };
      const dur = Math.max(0.5, calculatedTotalSec - sweep.startSec);
      processedBlocks.push({
        id: "sweep-tail",
        tipo: "SWEEP",
        subtipo: "Varrimento",
        startSec: sweep.startSec,
        endSec: calculatedTotalSec,
        duracaoSec: dur,
        meta: sweep.meta,
        tsRaw: sweep.tsRaw,
      });
    }
    if (activeTracking !== null) {
      const track = activeTracking as { startSec: number; meta: any; tsRaw: string };
      const dur = Math.max(0.2, calculatedTotalSec - track.startSec);
      processedBlocks.push({
        id: "track-tail",
        tipo: "TRACKING",
        subtipo: "Alvo Bloqueado",
        startSec: track.startSec,
        endSec: calculatedTotalSec,
        duracaoSec: dur,
        meta: track.meta,
        tsRaw: track.tsRaw,
      });
    }
    if (activeSprint !== null) {
      const sprint = activeSprint as { startSec: number; meta: any; tsRaw: string };
      const dur = Math.max(0.2, calculatedTotalSec - sprint.startSec);
      sprintDurationSec += dur;
      processedBlocks.push({
        id: "sprint-tail",
        tipo: "SPRINT",
        subtipo: "Corrida W+Shift",
        startSec: sprint.startSec,
        endSec: calculatedTotalSec,
        duracaoSec: dur,
        meta: sprint.meta,
        tsRaw: sprint.tsRaw,
      });
    }

    const avgConfidence =
      targetsLockedCount > 0 ? (confidencesSum / targetsLockedCount) * 100 : 0;

    return {
      blocks: processedBlocks,
      totalDurationSec: calculatedTotalSec,
      stats: {
        sweepsCount,
        targetsLockedCount,
        sprintDurationSec,
        aimCorrectionsCount,
        avgConfidence,
      },
    };
  }, [sessao, events]);

  // ─── Ajuste de Zoom (Fit to Screen) ─────────────────────────────────────────
  const handleFitToScreen = React.useCallback(() => {
    if (!timelineContainerRef.current || totalDurationSec <= 0) return;
    const availableWidth = timelineContainerRef.current.clientWidth - 180; // desconto track header
    if (availableWidth > 200) {
      const fitPxPerSec = Math.max(2, Math.min(80, availableWidth / totalDurationSec));
      setPixelsPerSec(Math.round(fitPxPerSec * 10) / 10);
      toast.info(`Zoom ajustado à largura (${fitPxPerSec.toFixed(1)} px/s)`);
    }
  }, [totalDurationSec]);

  // ─── Interação de Hover na Timeline ─────────────────────────────────────────
  function handleTimelineMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const timeAtCursor = Math.max(0, Math.min(totalDurationSec, x / pixelsPerSec));
    setHoveredTime(timeAtCursor);
    setTooltipPos({ x: e.clientX, y: e.clientY });
  }

  function handleTimelineMouseLeave() {
    setHoveredTime(null);
    setHoveredBlock(null);
    setTooltipPos(null);
  }

  // Atalho de Zoom via Wheel (Ctrl + Roda do Rato)
  function handleTimelineWheel(e: React.WheelEvent) {
    if (e.ctrlKey) {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.25 : 0.8;
      setPixelsPerSec((prev) => Math.max(2, Math.min(100, Math.round(prev * zoomFactor * 10) / 10)));
    }
  }

  // ─── Régua Temporal (Ticks) ─────────────────────────────────────────────────
  const rulerTicks = React.useMemo(() => {
    let tickInterval = 30; // a cada 30s
    if (pixelsPerSec >= 30) tickInterval = 5;
    else if (pixelsPerSec >= 15) tickInterval = 10;
    else if (pixelsPerSec >= 8) tickInterval = 20;
    else if (pixelsPerSec < 4) tickInterval = 60;

    const ticks = [];
    for (let s = 0; s <= totalDurationSec + tickInterval; s += tickInterval) {
      ticks.push(s);
    }
    return ticks;
  }, [totalDurationSec, pixelsPerSec]);

  const timelineWidth = Math.max(700, totalDurationSec * pixelsPerSec);

  // ─── Filtragem para o Log Inspector ─────────────────────────────────────────
  const filteredEvents = React.useMemo(() => {
    if (!searchFilter.trim()) return events;
    const q = searchFilter.toLowerCase();
    return events.filter(
      (e) =>
        e.tipo.toLowerCase().includes(q) ||
        JSON.stringify(e.meta).toLowerCase().includes(q) ||
        e.ts.includes(q),
    );
  }, [events, searchFilter]);

  return (
    <div className="flex flex-1 flex-col gap-6 p-2 sm:p-4 max-w-[1600px] mx-auto w-full">
      {/* ─── 1. Header da Página ─────────────────────────────────────────── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="icon-sm"
            onPress={() => router.push("/sessoes")}
            className="rounded-xl border-border/60 hover:bg-accent"
            title="Voltar à lista de sessões"
          >
            <ArrowLeftIcon className="size-4" />
          </Button>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Timeline da Sessão
              </h1>
              {sessao && (
                <Badge
                  variant="outline"
                  className={
                    sessao.estado === "ativa"
                      ? "border-emerald-500/40 text-emerald-400 bg-emerald-500/10 font-medium"
                      : "border-border text-muted-foreground bg-muted/40 font-medium"
                  }
                >
                  {sessao.estado === "ativa" ? "Em Execução" : "Concluída"}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5 font-mono">
              <span className="flex items-center gap-1 text-foreground font-semibold">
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
            </p>
          </div>
        </div>

        {/* Botões de Ação QoL */}
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onPress={handleCopyLink}
            className="gap-1.5 text-xs rounded-xl border-border/80 hover:bg-accent"
          >
            {copiedLink ? (
              <>
                <CheckIcon className="size-3.5 text-emerald-500" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Share2Icon className="size-3.5" />
                <span>Copiar Link</span>
              </>
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onPress={() => loadData(true)}
            className="gap-1.5 text-xs rounded-xl border-border/80 hover:bg-accent"
          >
            <RotateCwIcon className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Atualizar</span>
          </Button>
        </div>
      </div>

      {/* ─── 2. Stats Cards no Topo (KPIs da Sessão) ────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Sweeps */}
        <Card className="rounded-2xl border bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Varrimentos 360°
              </div>
              <div className="text-2xl font-bold tracking-tight text-foreground mt-0.5">
                {stats.sweepsCount}
              </div>
              <div className="text-[11px] text-blue-400 font-mono mt-0.5 flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-blue-500 inline-block"></span>
                Varredura Leque 6x
              </div>
            </div>
            <div className="size-10 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <CompassIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        {/* Targets Locked */}
        <Card className="rounded-2xl border bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Alvos Detectados
              </div>
              <div className="text-2xl font-bold tracking-tight text-foreground mt-0.5">
                {stats.targetsLockedCount}
              </div>
              <div className="text-[11px] text-emerald-400 font-mono mt-0.5 flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-emerald-500 inline-block"></span>
                {stats.avgConfidence > 0
                  ? `Confiança média: ${stats.avgConfidence.toFixed(0)}%`
                  : "YOLO Inference"}
              </div>
            </div>
            <div className="size-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <CrosshairIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        {/* Sprint Duration */}
        <Card className="rounded-2xl border bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Tempo em Sprint
              </div>
              <div className="text-2xl font-bold tracking-tight text-foreground mt-0.5 font-mono">
                {formatDuration(stats.sprintDurationSec)}
              </div>
              <div className="text-[11px] text-amber-400 font-mono mt-0.5 flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-amber-500 inline-block"></span>
                {totalDurationSec > 0
                  ? `${((stats.sprintDurationSec / totalDurationSec) * 100).toFixed(0)}% do tempo ativo`
                  : "W + Shift"}
              </div>
            </div>
            <div className="size-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <ZapIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        {/* Session Duration */}
        <Card className="rounded-2xl border bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Duração da Sessão
              </div>
              <div className="text-2xl font-bold tracking-tight text-foreground mt-0.5 font-mono">
                {formatDuration(totalDurationSec)}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono mt-0.5 flex items-center gap-1">
                <span>Total de eventos:</span>
                <span className="font-semibold text-foreground">{events.length}</span>
              </div>
            </div>
            <div className="size-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <ClockIcon className="size-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ─── 3. Video Editor Style Timeline Multi-Track ──────────────────── */}
      <div className="rounded-2xl border bg-card/90 shadow-md backdrop-blur-md overflow-hidden flex flex-col">
        {/* Barra de Ferramentas Superior da Timeline */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 border-b bg-muted/20">
          {/* Legenda de Tracks / Toggle */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-muted-foreground mr-1 flex items-center gap-1">
              <LayersIcon className="size-3.5" /> Faixas:
            </span>

            <button
              type="button"
              onClick={() => setShowSweeps(!showSweeps)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors ${
                showSweeps
                  ? "bg-blue-500/15 border-blue-500/40 text-blue-300 font-medium"
                  : "opacity-40 border-border text-muted-foreground"
              }`}
            >
              <span className="size-2 rounded-full bg-blue-500"></span>
              Sweeps (360°)
            </button>

            <button
              type="button"
              onClick={() => setShowTracking(!showTracking)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors ${
                showTracking
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-medium"
                  : "opacity-40 border-border text-muted-foreground"
              }`}
            >
              <span className="size-2 rounded-full bg-emerald-500"></span>
              Alvo / Tracking
            </button>

            <button
              type="button"
              onClick={() => setShowSprint(!showSprint)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors ${
                showSprint
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-300 font-medium"
                  : "opacity-40 border-border text-muted-foreground"
              }`}
            >
              <span className="size-2 rounded-full bg-amber-500"></span>
              Sprint (Corrida)
            </button>

            <button
              type="button"
              onClick={() => setShowAim(!showAim)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors ${
                showAim
                  ? "bg-purple-500/15 border-purple-500/40 text-purple-300 font-medium"
                  : "opacity-40 border-border text-muted-foreground"
              }`}
            >
              <span className="size-2 rounded-full bg-purple-500"></span>
              Ajustes Mira ({stats.aimCorrectionsCount})
            </button>
          </div>

          {/* Controles de Zoom e Cursor Time */}
          <div className="flex items-center gap-2">
            {hoveredTime !== null && (
              <div className="font-mono text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2.5 py-1 rounded-lg font-semibold animate-in fade-in">
                Cursor: {formatDuration(hoveredTime)}
              </div>
            )}

            <div className="flex items-center bg-background/80 rounded-xl border p-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                onPress={() => setPixelsPerSec((p) => Math.max(2, p - 3))}
                title="Zoom Out (-)"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <ZoomOutIcon className="size-3.5" />
              </Button>

              <span className="font-mono text-[11px] px-2 text-muted-foreground min-w-[50px] text-center">
                {pixelsPerSec} px/s
              </span>

              <Button
                variant="ghost"
                size="icon-sm"
                onPress={() => setPixelsPerSec((p) => Math.min(80, p + 3))}
                title="Zoom In (+)"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <ZoomInIcon className="size-3.5" />
              </Button>

              <Button
                variant="ghost"
                size="icon-sm"
                onPress={handleFitToScreen}
                title="Ajustar à janela (Fit)"
                className="size-7 rounded-lg text-muted-foreground hover:text-foreground ml-1"
              >
                <Maximize2Icon className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Área de Visualização da Timeline com Scroll Horizontal */}
        <div
          ref={timelineContainerRef}
          onWheel={handleTimelineWheel}
          className="overflow-x-auto overflow-y-hidden border-b relative select-none scrollbar-thin scrollbar-thumb-muted"
          style={{ minHeight: 280 }}
        >
          <div className="flex" style={{ width: 140 + timelineWidth }}>
            {/* Coluna Fixa à Esquerda: Títulos das Tracks */}
            <div className="w-[140px] shrink-0 border-r bg-muted/30 sticky left-0 z-20 flex flex-col text-xs font-mono font-semibold">
              {/* Espaço correspondente à régua */}
              <div className="h-8 border-b bg-muted/40 px-3 flex items-center text-[11px] text-muted-foreground uppercase">
                Tracks
              </div>

              {/* Faixa 1: Sweeps */}
              {showSweeps && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-blue-400 bg-blue-950/10">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-blue-500"></span>
                    SWEEPS
                  </span>
                  <span className="text-[10px] text-muted-foreground">360° Scan</span>
                </div>
              )}

              {/* Faixa 2: Tracking */}
              {showTracking && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-emerald-400 bg-emerald-950/10">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-500"></span>
                    TRACKING
                  </span>
                  <span className="text-[10px] text-muted-foreground">Alvo Bloqueado</span>
                </div>
              )}

              {/* Faixa 3: Sprint */}
              {showSprint && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-amber-400 bg-amber-950/10">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-500"></span>
                    SPRINT
                  </span>
                  <span className="text-[10px] text-muted-foreground">W + Shift</span>
                </div>
              )}

              {/* Faixa 4: Aim */}
              {showAim && (
                <div className="h-12 px-3 flex flex-col justify-center text-purple-400 bg-purple-950/10">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-purple-500"></span>
                    AIM
                  </span>
                  <span className="text-[10px] text-muted-foreground">Mickey Steps</span>
                </div>
              )}
            </div>

            {/* Canvas / Painel de Faixas Temporais */}
            <div
              className="relative flex-1 bg-background/50 cursor-crosshair"
              style={{ width: timelineWidth }}
              onMouseMove={handleTimelineMouseMove}
              onMouseLeave={handleTimelineMouseLeave}
            >
              {/* Linha Vermelha do Cursor (Playhead) */}
              {hoveredTime !== null && (
                <div
                  className="absolute top-0 bottom-0 w-[1.5px] bg-rose-500 pointer-events-none z-30 shadow-[0_0_8px_rgba(244,63,94,0.8)]"
                  style={{ left: hoveredTime * pixelsPerSec }}
                >
                  <div className="absolute top-0 -left-1 size-2 rounded-full bg-rose-500"></div>
                </div>
              )}

              {/* 1. Régua Temporal (Ruler) */}
              <div className="h-8 border-b bg-muted/20 relative font-mono text-[10px] text-muted-foreground">
                {rulerTicks.map((sec) => (
                  <div
                    key={`ruler-${sec}`}
                    className="absolute top-0 bottom-0 border-l border-border/40 pl-1 pt-1 pointer-events-none"
                    style={{ left: sec * pixelsPerSec }}
                  >
                    <span>{formatRulerTime(sec)}</span>
                  </div>
                ))}
              </div>

              {/* 2. Trilho 1: Sweeps (Varrimento em leque) */}
              {showSweeps && (
                <div className="h-14 border-b relative bg-blue-950/5">
                  {/* Linhas de grelha de fundo */}
                  {rulerTicks.map((sec) => (
                    <div
                      key={`grid-sweep-${sec}`}
                      className="absolute top-0 bottom-0 border-l border-border/15 pointer-events-none"
                      style={{ left: sec * pixelsPerSec }}
                    />
                  ))}

                  {blocks
                    .filter((b) => b.tipo === "SWEEP")
                    .map((block) => {
                      const left = block.startSec * pixelsPerSec;
                      const width = Math.max(6, block.duracaoSec * pixelsPerSec);
                      return (
                        <div
                          key={block.id}
                          className="absolute top-2 bottom-2 rounded-md bg-blue-600/80 hover:bg-blue-500 border border-blue-400/80 shadow-xs cursor-pointer transition-colors flex items-center px-1.5 overflow-hidden text-[10px] font-mono font-semibold text-blue-50"
                          style={{ left, width }}
                          onMouseEnter={() => setHoveredBlock(block)}
                        >
                          {width > 40 && (
                            <span className="truncate drop-shadow-xs">
                              {block.subtipo}
                            </span>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {/* 3. Trilho 2: Tracking (Alvo Bloqueado / Perdido) */}
              {showTracking && (
                <div className="h-14 border-b relative bg-emerald-950/5">
                  {rulerTicks.map((sec) => (
                    <div
                      key={`grid-track-${sec}`}
                      className="absolute top-0 bottom-0 border-l border-border/15 pointer-events-none"
                      style={{ left: sec * pixelsPerSec }}
                    />
                  ))}

                  {blocks
                    .filter((b) => b.tipo === "TRACKING")
                    .map((block) => {
                      const left = block.startSec * pixelsPerSec;
                      const width = Math.max(6, block.duracaoSec * pixelsPerSec);
                      return (
                        <div
                          key={block.id}
                          className="absolute top-2 bottom-2 rounded-md bg-emerald-600/80 hover:bg-emerald-500 border border-emerald-400/80 shadow-xs cursor-pointer transition-colors flex items-center px-1.5 overflow-hidden text-[10px] font-mono font-semibold text-emerald-50"
                          style={{ left, width }}
                          onMouseEnter={() => setHoveredBlock(block)}
                        >
                          {width > 35 && (
                            <span className="truncate drop-shadow-xs">
                              {block.meta?.confidence
                                ? `${(Number(block.meta.confidence) * 100).toFixed(0)}%`
                                : "Alvo"}
                            </span>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {/* 4. Trilho 3: Sprint (Corrida) */}
              {showSprint && (
                <div className="h-14 border-b relative bg-amber-950/5">
                  {rulerTicks.map((sec) => (
                    <div
                      key={`grid-sprint-${sec}`}
                      className="absolute top-0 bottom-0 border-l border-border/15 pointer-events-none"
                      style={{ left: sec * pixelsPerSec }}
                    />
                  ))}

                  {blocks
                    .filter((b) => b.tipo === "SPRINT")
                    .map((block) => {
                      const left = block.startSec * pixelsPerSec;
                      const width = Math.max(6, block.duracaoSec * pixelsPerSec);
                      return (
                        <div
                          key={block.id}
                          className="absolute top-2.5 bottom-2.5 rounded-md bg-amber-600/80 hover:bg-amber-500 border border-amber-400/80 shadow-xs cursor-pointer transition-colors flex items-center px-1.5 overflow-hidden text-[10px] font-mono font-semibold text-amber-50"
                          style={{ left, width }}
                          onMouseEnter={() => setHoveredBlock(block)}
                        >
                          {width > 30 && (
                            <span className="truncate drop-shadow-xs">W+Shift</span>
                          )}
                        </div>
                      );
                    })}
                </div>
              )}

              {/* 5. Trilho 4: Aim Correction (Mickeys de ajuste) */}
              {showAim && (
                <div className="h-12 relative bg-purple-950/5">
                  {rulerTicks.map((sec) => (
                    <div
                      key={`grid-aim-${sec}`}
                      className="absolute top-0 bottom-0 border-l border-border/15 pointer-events-none"
                      style={{ left: sec * pixelsPerSec }}
                    />
                  ))}

                  {blocks
                    .filter((b) => b.tipo === "AIM")
                    .map((block) => {
                      const left = block.startSec * pixelsPerSec;
                      return (
                        <div
                          key={block.id}
                          className="absolute top-3 bottom-3 w-1.5 rounded-full bg-purple-400 hover:bg-purple-300 shadow-[0_0_6px_rgba(168,85,247,0.7)] cursor-pointer transition-transform hover:scale-125"
                          style={{ left: left - 1 }}
                          onMouseEnter={() => setHoveredBlock(block)}
                        />
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Rodapé Informativo da Timeline */}
        <div className="p-3 bg-muted/10 flex flex-wrap items-center justify-between text-xs text-muted-foreground gap-2 font-mono">
          <div className="flex items-center gap-2">
            <InfoIcon className="size-3.5 text-primary" />
            <span>
              Usa <strong>Ctrl + Roda do Rato</strong> para zoom fluido. Passa o cursor sobre
              qualquer bloco para detalhes do evento.
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span>
              Resolução: <strong>{pixelsPerSec} px/s</strong>
            </span>
            <span>•</span>
            <span>
              Total de Blocos: <strong>{blocks.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* ─── Tooltip Flutuante Dinâmico do Bloco ───────────────────────────── */}
      {hoveredBlock && tooltipPos && (
        <div
          className="fixed pointer-events-none z-50 rounded-xl bg-card border shadow-2xl p-3 text-xs w-72 backdrop-blur-md animate-in fade-in zoom-in-95"
          style={{
            left: Math.min(window.innerWidth - 300, tooltipPos.x + 15),
            top: Math.min(window.innerHeight - 200, tooltipPos.y + 15),
          }}
        >
          <div className="flex items-center justify-between border-b pb-1.5 mb-2">
            <span
              className={`font-mono font-bold uppercase tracking-wider text-[11px] ${
                hoveredBlock.tipo === "SWEEP"
                  ? "text-blue-400"
                  : hoveredBlock.tipo === "TRACKING"
                  ? "text-emerald-400"
                  : hoveredBlock.tipo === "SPRINT"
                  ? "text-amber-400"
                  : "text-purple-400"
              }`}
            >
              {hoveredBlock.tipo}
            </span>
            <span className="font-mono text-[10px] text-muted-foreground">
              +{formatDuration(hoveredBlock.startSec)}
            </span>
          </div>

          <div className="space-y-1 font-mono text-[11px]">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Evento:</span>
              <span className="font-semibold text-foreground">
                {hoveredBlock.subtipo}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-muted-foreground">Duração:</span>
              <span className="text-foreground">
                {hoveredBlock.duracaoSec.toFixed(2)}s
              </span>
            </div>

            {hoveredBlock.meta?.angle_deg !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ângulo de Yaw:</span>
                <span className="text-blue-400 font-semibold">
                  {hoveredBlock.meta.angle_deg > 0 ? "+" : ""}
                  {hoveredBlock.meta.angle_deg}°
                </span>
              </div>
            )}

            {hoveredBlock.meta?.confidence !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Confiança YOLO:</span>
                <span className="text-emerald-400 font-semibold">
                  {(Number(hoveredBlock.meta.confidence) * 100).toFixed(1)}%
                </span>
              </div>
            )}

            {hoveredBlock.meta?.mickeys !== undefined && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Mickeys Rato:</span>
                <span className="text-purple-400">
                  {hoveredBlock.meta.mickeys}
                </span>
              </div>
            )}

            <div className="flex justify-between pt-1 border-t text-[10px] text-muted-foreground">
              <span>Timestamp:</span>
              <span>
                {new Date(hoveredBlock.tsRaw).toLocaleTimeString("pt-PT")}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ─── 4. Tabela de Logs Brutos / Inspector Cronológico ─────────────── */}
      <div className="rounded-2xl border bg-card/60 backdrop-blur-xs p-4 flex flex-col gap-4">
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

          <div className="relative w-full sm:w-72">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Pesquisar por tipo ou metadados..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="pl-8 text-xs h-8"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border bg-background/50 max-h-96">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-muted/40 border-b text-[11px] text-muted-foreground uppercase sticky top-0 backdrop-blur-xs z-10">
              <tr>
                <th className="py-2.5 px-3">Tempo (+Relativo)</th>
                <th className="py-2.5 px-3">Tipo de Evento</th>
                <th className="py-2.5 px-3">Metadados Técnicos</th>
                <th className="py-2.5 px-3 text-right">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground text-xs">
                    {loading ? "A carregar telemetria..." : "Nenhum evento registado nesta sessão."}
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev, i) => {
                  const evMs = new Date(ev.ts).getTime();
                  const startMs = sessao ? new Date(sessao.inicio_em).getTime() : evMs;
                  const relSec = Math.max(0, (evMs - startMs) / 1000);

                  const isSweep = ev.tipo.includes("SWEEP");
                  const isTrack = ev.tipo.includes("TARGET");
                  const isSprint = ev.tipo.includes("SPRINT");
                  const isAim = ev.tipo.includes("AIM");

                  return (
                    <tr key={ev.id || i} className="hover:bg-muted/20 transition-colors">
                      <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">
                        +{formatDuration(relSec)}
                      </td>
                      <td className="py-2 px-3 font-semibold whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] border ${
                            isSweep
                              ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                              : isTrack
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                              : isSprint
                              ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
                              : isAim
                              ? "bg-purple-500/10 border-purple-500/30 text-purple-400"
                              : "bg-muted border-border text-foreground"
                          }`}
                        >
                          {ev.tipo}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-muted-foreground truncate max-w-md">
                        {typeof ev.meta === "object"
                          ? JSON.stringify(ev.meta)
                          : ev.meta || "-"}
                      </td>
                      <td className="py-2 px-3 text-right text-muted-foreground whitespace-nowrap text-[11px]">
                        {new Date(ev.ts).toLocaleTimeString("pt-PT")}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
