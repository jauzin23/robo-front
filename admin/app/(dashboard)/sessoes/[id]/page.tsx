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
  Minimize2Icon,
  SlidersHorizontalIcon,
  LayersIcon,
  InfoIcon,
  TerminalIcon,
  SearchIcon,
  CalendarIcon,
  SparklesIcon,
  AlertTriangleIcon,
  ShieldAlertIcon,
  FileTextIcon,
  BugIcon,
  CodeIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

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
  tipo: "SWEEP" | "TRACKING" | "SPRINT" | "AIM" | "CRASH" | "ERROR" | "OTHER";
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

// ─── Função Auxiliar de Tradução de Erros / Crashes ───────────────────────────

function formatCrashOrError(errorRaw: string, meta?: any): string {
  const exitCode = meta?.exit_code;
  const stderrTail = meta?.stderr_tail || "";
  const combined = `${errorRaw || ""} ${stderrTail}`.toLowerCase();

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
  if (errorRaw === "unexpected_process_exit") {
    return "O processo do bot encerrou inesperadamente (terminado pelo utilizador ou SO).";
  }
  return errorRaw || "Falha crítica no executável";
}

// ─── Componente de Metadados com Textbox Expansível (Stretch Vertical) ────────

interface TelemetryMetadataCellProps {
  meta: any;
  isCrash?: boolean;
  isError?: boolean;
  onOpenDiagnostics?: () => void;
}

const TelemetryMetadataCell = React.memo(function TelemetryMetadataCell({
  meta,
  isCrash,
  isError,
  onOpenDiagnostics,
}: TelemetryMetadataCellProps) {
  const [isPretty, setIsPretty] = React.useState(true);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  // Normaliza o conteúdo dos metadados para visualização
  const { displayText, isJson, parsedObj } = React.useMemo(() => {
    if (meta === null || meta === undefined) {
      return { displayText: "-", isJson: false, parsedObj: null };
    }
    let obj = meta;
    if (typeof meta === "string") {
      try {
        obj = JSON.parse(meta);
      } catch {
        return { displayText: meta, isJson: false, parsedObj: null };
      }
    }
    if (typeof obj === "object") {
      try {
        const text = isPretty ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
        return { displayText: text, isJson: true, parsedObj: obj };
      } catch {
        return { displayText: String(meta), isJson: false, parsedObj: null };
      }
    }
    return { displayText: String(meta), isJson: false, parsedObj: null };
  }, [meta, isPretty]);

  const handleCopy = React.useCallback(() => {
    if (!displayText || displayText === "-") return;
    navigator.clipboard.writeText(displayText);
    setCopied(true);
    toast.success("Metadados copiados!");
    setTimeout(() => setCopied(false), 2000);
  }, [displayText]);

  const handleToggleExpand = React.useCallback(() => {
    if (!textareaRef.current) return;
    if (isExpanded) {
      textareaRef.current.style.height = "52px";
      setIsExpanded(false);
    } else {
      const targetHeight = Math.min(380, Math.max(120, textareaRef.current.scrollHeight + 12));
      textareaRef.current.style.height = `${targetHeight}px`;
      setIsExpanded(true);
    }
  }, [isExpanded]);

  if (!meta || displayText === "-") {
    return <span className="text-muted-foreground/50 italic text-[11px]">-</span>;
  }

  const rawErrorSummary =
    parsedObj?.error ||
    parsedObj?.message ||
    parsedObj?.reason ||
    (typeof meta === "string" ? meta : null);

  const errorSummary =
    isCrash || isError
      ? formatCrashOrError(rawErrorSummary, parsedObj)
      : rawErrorSummary;

  return (
    <div className="flex flex-col gap-1.5 py-1 min-w-[340px] max-w-2xl w-full">
      {/* Barra superior de ações e identificação */}
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 overflow-hidden">
          {isCrash ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-red-600 dark:text-red-400">
              <AlertTriangleIcon className="size-3.5 shrink-0 text-red-600 dark:text-red-400" />
              <span className="truncate max-w-[240px] font-mono text-[10px] font-bold">
                {errorSummary || "Falha do Bot"}
              </span>
            </span>
          ) : isError ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-600 dark:text-amber-400">
              <AlertTriangleIcon className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="truncate max-w-[240px] font-mono text-[10px] font-bold">
                {errorSummary || "Aviso / Erro"}
              </span>
            </span>
          ) : (
            <span className="text-muted-foreground font-mono text-[10px]">
              {isJson ? "JSON" : "Texto"} ({displayText.length} carateres)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(isCrash || isError) && onOpenDiagnostics && (
            <Button
              variant="outline"
              size="sm"
              onPress={onOpenDiagnostics}
              className="h-5 px-1.5 text-[10px] gap-1 rounded border-red-500/30 hover:bg-red-500/10 text-red-600 dark:text-red-400 font-semibold"
              title="Abrir diagnóstico completo com traceback e logs de erro"
            >
              <TerminalIcon className="size-2.5" />
              <span>Diagnóstico</span>
            </Button>
          )}

          {isJson && (
            <button
              type="button"
              onClick={() => setIsPretty((p) => !p)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border/50 bg-muted/40 hover:bg-muted text-[10px] font-mono text-muted-foreground hover:text-foreground transition-colors"
              title={isPretty ? "Mudar para formato compacto (linha única)" : "Formatar com indentação legível"}
            >
              <CodeIcon className="size-2.5" />
              <span>{isPretty ? "Compactar" : "Formatar"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleExpand}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border/50 bg-muted/40 hover:bg-muted text-[10px] font-mono text-muted-foreground hover:text-foreground transition-colors"
            title={isExpanded ? "Recolher caixa de texto" : "Expandir para visualizar tudo"}
          >
            {isExpanded ? (
              <>
                <Minimize2Icon className="size-2.5" />
                <span>Recolher</span>
              </>
            ) : (
              <>
                <Maximize2Icon className="size-2.5" />
                <span>Expandir</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-border/50 bg-muted/40 hover:bg-muted text-[10px] font-mono text-muted-foreground hover:text-foreground transition-colors"
            title="Copiar metadados"
          >
            {copied ? (
              <>
                <CheckIcon className="size-2.5 text-emerald-600 dark:text-emerald-400" />
                <span className="text-emerald-600 dark:text-emerald-400">Copiado</span>
              </>
            ) : (
              <>
                <CopyIcon className="size-2.5" />
                <span>Copiar</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Caixa de Texto com Redimensionamento Vertical Nativo (Stretch para baixo) */}
      <div className="relative group">
        <textarea
          ref={textareaRef}
          readOnly
          value={displayText}
          spellCheck={false}
          className={`w-full resize-y rounded-lg border font-mono text-[11px] leading-relaxed p-2 select-text cursor-text focus:outline-none focus:ring-1 transition-colors scrollbar-thin h-14 ${
            isCrash
              ? "border-red-500/30 bg-muted/40 text-foreground focus:ring-red-500/30"
              : isError
              ? "border-amber-500/30 bg-muted/40 text-foreground focus:ring-amber-500/30"
              : "border-border/60 bg-muted/30 hover:bg-muted/40 focus:bg-background/80 text-foreground/90 focus:ring-primary/40"
          }`}
          style={{ minHeight: "56px" }}
          placeholder="Metadados do evento..."
        />
        <div className="absolute right-2 bottom-1 pointer-events-none opacity-30 group-hover:opacity-80 transition-opacity text-[9px] text-muted-foreground font-sans">
          Arraste ↘ para esticar
        </div>
      </div>
    </div>
  );
});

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
  const [showErrors, setShowErrors] = React.useState(true);

  // Diagnóstico de Erros / Crashes
  const [selectedErrorEvent, setSelectedErrorEvent] = React.useState<SessionEvent | null>(null);
  const [eventTypeFilter, setEventTypeFilter] = React.useState<"todos" | "erros" | "acoes">("todos");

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
          crashesCount: 0,
          errorsCount: 0,
          lastCrashOrError: null as any,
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
    let crashesCount = 0;
    let errorsCount = 0;
    let lastCrashOrError: any = null;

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

      // 5. CRASH & ERROS
      if (tipo.includes("CRASH")) {
        crashesCount++;
        const rawDesc = meta.error || meta.error_message || meta.reason || "Falha crítica no executável";
        const errorDesc = formatCrashOrError(rawDesc, meta);
        lastCrashOrError = { tipo: ev.tipo, message: errorDesc, meta, ts: ev.ts, id: ev.id, session_id: ev.session_id };
        processedBlocks.push({
          id: `crash-${idx}`,
          tipo: "CRASH",
          subtipo: `CRASH: ${errorDesc}`,
          startSec: evSec,
          endSec: evSec + Math.max(1.5, 30 / pixelsPerSec),
          duracaoSec: 1.5,
          meta,
          tsRaw: ev.ts,
        });
      } else if (tipo.includes("ERROR") || (tipo.includes("WARNING") && (meta.level === "ERROR" || meta.level === "WARNING"))) {
        errorsCount++;
        const rawDesc = meta.message || meta.error || meta.reason || "Erro operacional";
        const errorDesc = formatCrashOrError(rawDesc, meta);
        if (!lastCrashOrError) {
          lastCrashOrError = { tipo: ev.tipo, message: errorDesc, meta, ts: ev.ts, id: ev.id, session_id: ev.session_id };
        }
        processedBlocks.push({
          id: `error-${idx}`,
          tipo: "ERROR",
          subtipo: `ERRO: ${errorDesc}`,
          startSec: evSec,
          endSec: evSec + Math.max(1.0, 20 / pixelsPerSec),
          duracaoSec: 1.0,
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
        crashesCount,
        errorsCount,
        lastCrashOrError,
      },
    };
  }, [sessao, events, pixelsPerSec]);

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
    let result = events;
    if (eventTypeFilter === "erros") {
      result = result.filter(
        (e) =>
          e.tipo.includes("CRASH") ||
          e.tipo.includes("ERROR") ||
          e.tipo.includes("WARNING"),
      );
    } else if (eventTypeFilter === "acoes") {
      result = result.filter(
        (e) =>
          !e.tipo.includes("CRASH") &&
          !e.tipo.includes("ERROR") &&
          !e.tipo.includes("WARNING"),
      );
    }

    if (!searchFilter.trim()) return result;
    const q = searchFilter.toLowerCase();
    return result.filter(
      (e) =>
        e.tipo.toLowerCase().includes(q) ||
        JSON.stringify(e.meta).toLowerCase().includes(q) ||
        e.ts.includes(q),
    );
  }, [events, searchFilter, eventTypeFilter]);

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
              <span>•</span>
              <span className="flex items-center gap-1" title="Janela de Jogo">
                <LaptopIcon className="size-3" />
                {sessao?.janela_processo && sessao.janela_processo !== "Desconhecida"
                  ? sessao.janela_processo
                  : "FiveM"}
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

      {/* ─── AVISO DE DIAGNÓSTICO DE CRASH / ERROS (Se houver falhas) ─── */}
      {(stats.crashesCount > 0 || stats.errorsCount > 0) && (
        <div className="rounded-2xl border border-red-500/30 bg-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs border-l-4 border-l-red-500 animate-in fade-in">
          <div className="flex items-start gap-3.5">
            <div className="size-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0 mt-0.5">
              <AlertTriangleIcon className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-foreground">
                  {stats.crashesCount > 0
                    ? `${stats.crashesCount} Encerramento Anormal / Crash do .exe Detetado`
                    : `${stats.errorsCount} Erro(s) de Execução Registado(s)`}
                </h3>
                <Badge variant="destructive" className="text-[10px] font-mono uppercase font-bold bg-red-600 text-white">
                  Diagnóstico Disponível
                </Badge>
              </div>
              <p className="text-xs text-red-700 dark:text-red-300 mt-1 font-mono font-medium leading-relaxed line-clamp-2">
                {stats.lastCrashOrError?.message || "Ocorreu uma falha no motor do executável ou erro de conexão."}
              </p>
              <div className="text-[11px] text-muted-foreground font-mono mt-1 flex items-center gap-2">
                <span>Registado às: {new Date(stats.lastCrashOrError?.ts || "").toLocaleTimeString("pt-PT")}</span>
                {stats.lastCrashOrError?.meta?.exit_code !== undefined && (
                  <span>• Código de Saída: {stats.lastCrashOrError.meta.exit_code}</span>
                )}
                {stats.lastCrashOrError?.meta?.detected_by && (
                  <span>• Detetado por: {stats.lastCrashOrError.meta.detected_by}</span>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="destructive"
              size="sm"
              onPress={() => {
                const target = events.find(e => e.tipo.includes("CRASH")) || events.find(e => e.tipo.includes("ERROR")) || null;
                setSelectedErrorEvent(target);
              }}
              className="gap-1.5 text-xs font-semibold shadow-xs bg-red-600 hover:bg-red-700 text-white"
            >
              <TerminalIcon className="size-3.5" />
              <span>Ver Diagnóstico do Erro / Logs</span>
            </Button>
          </div>
        </div>
      )}

      {/* ─── 2. Stats Cards no Topo (KPIs da Sessão) ────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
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
                <span>Total eventos:</span>
                <span className="font-semibold text-foreground">{events.length}</span>
              </div>
            </div>
            <div className="size-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <ClockIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        {/* Erros & Crashes Card */}
        <Card className="rounded-2xl border bg-card/60 backdrop-blur-xs shadow-xs border-border">
          <CardContent className="p-4 flex items-center justify-between">
            <div>
              <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                Erros & Falhas
              </div>
              <div className={`text-2xl font-bold tracking-tight mt-0.5 font-mono ${
                stats.crashesCount > 0 ? "text-red-600 dark:text-red-400 font-bold" : stats.errorsCount > 0 ? "text-amber-600 dark:text-amber-400 font-bold" : "text-foreground"
              }`}>
                {stats.crashesCount + stats.errorsCount}
              </div>
              <div className="text-[11px] font-mono mt-0.5 flex items-center gap-1">
                {stats.crashesCount > 0 ? (
                  <span className="text-red-600 dark:text-red-400 font-semibold">{stats.crashesCount} crash crítico</span>
                ) : stats.errorsCount > 0 ? (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">{stats.errorsCount} alerta(s) de erro</span>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Execução limpa</span>
                )}
              </div>
            </div>
            <div className={`size-10 rounded-xl border flex items-center justify-center ${
              stats.crashesCount > 0
                ? "bg-red-500/10 border-red-500/20 text-red-600 dark:text-red-400"
                : stats.errorsCount > 0
                ? "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
                : "bg-muted/40 border-border text-muted-foreground"
            }`}>
              <AlertTriangleIcon className="size-5" />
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

            {(stats.crashesCount > 0 || stats.errorsCount > 0) && (
              <button
                type="button"
                onClick={() => setShowErrors(!showErrors)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-mono text-xs border transition-colors ${
                  showErrors
                    ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300 font-semibold"
                    : "opacity-40 border-border text-muted-foreground"
                }`}
              >
                <span className="size-2 rounded-full bg-red-600"></span>
                Erros / Crash ({stats.crashesCount + stats.errorsCount})
              </button>
            )}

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
              <div className="font-mono text-xs text-foreground bg-muted/60 border border-border px-2.5 py-1 rounded-lg font-semibold animate-in fade-in">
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

              {/* Faixa 0: Erros & Crash */}
              {showErrors && (stats.crashesCount > 0 || stats.errorsCount > 0) && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-red-600 dark:text-red-400 bg-muted/20">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-red-600"></span>
                    ERROS / CRASH
                  </span>
                  <span className="text-[10px] text-muted-foreground font-mono">
                    {stats.crashesCount > 0 ? `${stats.crashesCount} crash crítico` : `${stats.errorsCount} erros`}
                  </span>
                </div>
              )}

              {/* Faixa 1: Sweeps */}
              {showSweeps && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-blue-600 dark:text-blue-400 bg-blue-500/5">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-blue-500"></span>
                    SWEEPS
                  </span>
                  <span className="text-[10px] text-muted-foreground">360° Scan</span>
                </div>
              )}

              {/* Faixa 2: Tracking */}
              {showTracking && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-emerald-600 dark:text-emerald-400 bg-emerald-500/5">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-emerald-500"></span>
                    TRACKING
                  </span>
                  <span className="text-[10px] text-muted-foreground">Alvo Bloqueado</span>
                </div>
              )}

              {/* Faixa 3: Sprint */}
              {showSprint && (
                <div className="h-14 border-b px-3 flex flex-col justify-center text-amber-600 dark:text-amber-400 bg-amber-500/5">
                  <span className="font-bold text-xs flex items-center gap-1.5">
                    <span className="size-2 rounded-full bg-amber-500"></span>
                    SPRINT
                  </span>
                  <span className="text-[10px] text-muted-foreground">W + Shift</span>
                </div>
              )}

              {/* Faixa 4: Aim */}
              {showAim && (
                <div className="h-12 px-3 flex flex-col justify-center text-purple-600 dark:text-purple-400 bg-purple-500/5">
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
                  className="absolute top-0 bottom-0 w-[1.5px] bg-red-600 pointer-events-none z-30"
                  style={{ left: hoveredTime * pixelsPerSec }}
                >
                  <div className="absolute top-0 -left-1 size-2 rounded-full bg-red-600"></div>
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

              {/* Trilho 0: Erros & Crash */}
              {showErrors && (stats.crashesCount > 0 || stats.errorsCount > 0) && (
                <div className="h-14 border-b relative bg-muted/10 hover:bg-muted/20 transition-colors">
                  {rulerTicks.map((sec) => (
                    <div
                      key={`grid-err-${sec}`}
                      className="absolute top-0 bottom-0 border-l border-border/20 pointer-events-none"
                      style={{ left: sec * pixelsPerSec }}
                    />
                  ))}

                  {blocks
                    .filter((b) => b.tipo === "CRASH" || b.tipo === "ERROR")
                    .map((block) => {
                      const left = block.startSec * pixelsPerSec;
                      const width = Math.max(16, block.duracaoSec * pixelsPerSec);
                      const isCrash = block.tipo === "CRASH";
                      return (
                        <div
                          key={block.id}
                          className={`absolute top-2.5 bottom-2.5 rounded-md border shadow-xs cursor-pointer transition-all hover:scale-105 flex items-center px-2 overflow-hidden text-[10px] font-mono font-bold ${
                            isCrash
                              ? "bg-red-600 hover:bg-red-700 border-red-700 text-white"
                              : "bg-amber-600 hover:bg-amber-700 border-amber-700 text-white"
                          }`}
                          style={{ left, width }}
                          onMouseEnter={() => setHoveredBlock(block)}
                          onClick={() => {
                            const ev = events.find(e => e.id === block.id.replace("crash-", "").replace("error-", "") || e.ts === block.tsRaw) || {
                              id: block.id,
                              session_id: sessionId || "",
                              tipo: isCrash ? "BOT_CRASH" : "BOT_ERROR",
                              ts: block.tsRaw,
                              meta: block.meta,
                            };
                            setSelectedErrorEvent(ev as SessionEvent);
                          }}
                        >
                          <div className="flex items-center gap-1 truncate drop-shadow-xs">
                            <AlertTriangleIcon className="size-3 shrink-0" />
                            {width > 45 && <span className="truncate">{block.subtipo}</span>}
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}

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

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-muted/40 p-0.5 rounded-xl border border-border/50 text-xs">
              <button
                type="button"
                onClick={() => setEventTypeFilter("todos")}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  eventTypeFilter === "todos"
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Todos ({events.length})
              </button>
              {(stats.crashesCount > 0 || stats.errorsCount > 0) && (
                <button
                  type="button"
                  onClick={() => setEventTypeFilter("erros")}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                    eventTypeFilter === "erros"
                      ? "bg-red-600 text-white shadow-xs"
                      : "text-red-600 hover:bg-red-500/10 dark:text-red-400"
                  }`}
                >
                  <AlertTriangleIcon className="size-3" />
                  Erros ({stats.crashesCount + stats.errorsCount})
                </button>
              )}
              <button
                type="button"
                onClick={() => setEventTypeFilter("acoes")}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition-all ${
                  eventTypeFilter === "acoes"
                    ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Apenas Ações
              </button>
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
        </div>

        <div className="overflow-x-auto rounded-xl border bg-background/50 max-h-[680px]">
          <table className="w-full text-left font-mono text-xs">
            <thead className="bg-muted/40 border-b text-[11px] text-muted-foreground uppercase sticky top-0 backdrop-blur-xs z-10">
              <tr>
                <th className="py-2.5 px-3 w-28 whitespace-nowrap">Tempo (+Relativo)</th>
                <th className="py-2.5 px-3 w-40 whitespace-nowrap">Tipo de Evento</th>
                <th className="py-2.5 px-3">Metadados Técnicos</th>
                <th className="py-2.5 px-3 text-right w-24 whitespace-nowrap">Data/Hora</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-muted-foreground text-xs">
                    {loading ? "A carregar telemetria..." : "Nenhum evento registado nesta sessão com os filtros aplicados."}
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev, i) => {
                  const evMs = new Date(ev.ts).getTime();
                  const startMs = sessao ? new Date(sessao.inicio_em).getTime() : evMs;
                  const relSec = Math.max(0, (evMs - startMs) / 1000);

                  const isCrash = ev.tipo.includes("CRASH");
                  const isError = ev.tipo.includes("ERROR") || (ev.tipo.includes("WARNING") && ev.meta?.level === "ERROR");
                  const isWarning = ev.tipo.includes("WARNING");
                  const isSweep = ev.tipo.includes("SWEEP");
                  const isTrack = ev.tipo.includes("TARGET");
                  const isSprint = ev.tipo.includes("SPRINT");
                  const isAim = ev.tipo.includes("AIM");

                  return (
                    <tr
                      key={ev.id || i}
                      className={`transition-colors ${
                        isCrash
                          ? "bg-red-500/[0.04] hover:bg-red-500/[0.08] border-l-4 border-l-red-500"
                          : isError
                          ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.08] border-l-4 border-l-amber-500"
                          : "hover:bg-muted/30 border-l-4 border-l-transparent"
                      }`}
                    >
                      <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap align-top pt-3 font-medium">
                        +{formatDuration(relSec)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold whitespace-nowrap align-top pt-2.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] border font-mono ${
                            isCrash
                              ? "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-400 font-bold"
                              : isError
                              ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400 font-semibold"
                              : isWarning
                              ? "bg-yellow-500/10 border-yellow-500/30 text-yellow-700 dark:text-yellow-400 font-medium"
                              : isSweep
                              ? "bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-400"
                              : isTrack
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-400"
                              : isSprint
                              ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400"
                              : isAim
                              ? "bg-purple-500/10 border-purple-500/30 text-purple-700 dark:text-purple-400"
                              : "bg-muted border-border text-foreground"
                          }`}
                        >
                          {isCrash && <AlertTriangleIcon className="size-3 text-red-600 dark:text-red-400" />}
                          {ev.tipo}
                        </span>
                      </td>
                      <td className="py-2 px-3 align-top">
                        <TelemetryMetadataCell
                          meta={ev.meta}
                          isCrash={isCrash}
                          isError={isError}
                          onOpenDiagnostics={() => setSelectedErrorEvent(ev)}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right text-muted-foreground whitespace-nowrap text-[11px] align-top pt-3">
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

      {/* ─── MODAL DE DIAGNÓSTICO DE ERRO / CRASH (Admin) ─────────────── */}
      <Dialog
        isOpen={!!selectedErrorEvent}
        onOpenChange={(open) => !open && setSelectedErrorEvent(null)}
        className="max-w-3xl border-border bg-card/95 backdrop-blur-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-foreground text-lg font-bold">
            <BugIcon className="size-5 text-red-600 dark:text-red-400" />
            <span>Diagnóstico Técnico: {selectedErrorEvent?.tipo}</span>
          </DialogTitle>
          <DialogDescription>
            Registado em{" "}
            {selectedErrorEvent?.ts
              ? new Date(selectedErrorEvent.ts).toLocaleString("pt-PT")
              : "data desconhecida"}
            {selectedErrorEvent?.meta?.detected_by &&
              ` • Detetado por: ${selectedErrorEvent.meta.detected_by}`}
          </DialogDescription>
        </DialogHeader>

        {selectedErrorEvent && (
          <div className="flex flex-col gap-4 max-h-[70vh] overflow-y-auto pr-1 text-xs font-mono">
            {/* Mensagem Principal de Falha */}
            <div className="rounded-xl border border-red-500/30 bg-red-500/[0.04] p-3.5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-red-700 dark:text-red-400 uppercase tracking-wider text-[11px]">
                  Falha Registada:
                </span>
                {selectedErrorEvent.meta?.exit_code !== undefined && (
                  <Badge variant="destructive" className="font-mono text-[10px] font-bold bg-red-600 text-white">
                    Exit Code: {selectedErrorEvent.meta.exit_code}
                  </Badge>
                )}
              </div>
              <div className="text-sm font-bold text-foreground break-words">
                {selectedErrorEvent.meta?.error ||
                  selectedErrorEvent.meta?.message ||
                  selectedErrorEvent.meta?.reason ||
                  selectedErrorEvent.tipo}
              </div>
            </div>

            {/* Traceback Python */}
            {selectedErrorEvent.meta?.traceback && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground flex items-center gap-1.5 text-[11px]">
                    <TerminalIcon className="size-3 text-red-600 dark:text-red-400" />
                    Traceback da Exceção (Python):
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                    onPress={() => {
                      navigator.clipboard.writeText(selectedErrorEvent.meta.traceback);
                      toast.success("Traceback copiado para a área de transferência!");
                    }}
                  >
                    <CopyIcon className="size-3" />
                    <span>Copiar</span>
                  </Button>
                </div>
                <pre className="rounded-xl border border-border bg-zinc-950 p-3 text-[11px] text-zinc-200 overflow-x-auto whitespace-pre leading-relaxed max-h-60 scrollbar-thin">
                  {selectedErrorEvent.meta.traceback}
                </pre>
              </div>
            )}

            {/* Stderr Tail */}
            {selectedErrorEvent.meta?.stderr_tail && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-400 flex items-center gap-1.5 text-[11px]">
                    <TerminalIcon className="size-3 text-amber-400" />
                    Últimas Linhas de Stderr (.exe):
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                    onPress={() => {
                      navigator.clipboard.writeText(selectedErrorEvent.meta.stderr_tail);
                      toast.success("Stderr copiado para a área de transferência!");
                    }}
                  >
                    <CopyIcon className="size-3" />
                    <span>Copiar</span>
                  </Button>
                </div>
                <pre className="rounded-xl border border-amber-500/30 bg-black/90 p-3 text-[11px] text-amber-300 overflow-x-auto whitespace-pre leading-relaxed max-h-60 scrollbar-thin">
                  {selectedErrorEvent.meta.stderr_tail}
                </pre>
              </div>
            )}

            {/* Contexto de Logs Recentes */}
            {selectedErrorEvent.meta?.logs_tail && (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-primary flex items-center gap-1.5 text-[11px]">
                    <FileTextIcon className="size-3 text-primary" />
                    Contexto de Execução Recente (Stdout + Stderr):
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                    onPress={() => {
                      navigator.clipboard.writeText(selectedErrorEvent.meta.logs_tail);
                      toast.success("Logs copiados para a área de transferência!");
                    }}
                  >
                    <CopyIcon className="size-3" />
                    <span>Copiar</span>
                  </Button>
                </div>
                <pre className="rounded-xl border border-border bg-black/90 p-3 text-[11px] text-zinc-300 overflow-x-auto whitespace-pre leading-relaxed max-h-60 scrollbar-thin">
                  {selectedErrorEvent.meta.logs_tail}
                </pre>
              </div>
            )}

            {/* Metadados JSON */}
            <div className="flex flex-col gap-1.5">
              <span className="font-semibold text-muted-foreground text-[11px]">
                Metadados Completos (JSON):
              </span>
              <pre className="rounded-xl border border-border bg-muted/30 p-3 text-[10px] text-muted-foreground overflow-x-auto whitespace-pre max-h-40 scrollbar-thin">
                {JSON.stringify(selectedErrorEvent.meta, null, 2)}
              </pre>
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between w-full pt-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onPress={() => {
              if (!selectedErrorEvent) return;
              const textToCopy = `=== RELATÓRIO DE DIAGNÓSTICO ===
Sessão: ${selectedErrorEvent.session_id}
Evento: ${selectedErrorEvent.tipo}
Data/Hora: ${selectedErrorEvent.ts}
Exit Code: ${selectedErrorEvent.meta?.exit_code ?? "N/A"}
Falha: ${selectedErrorEvent.meta?.error || selectedErrorEvent.meta?.message || selectedErrorEvent.meta?.reason || "N/A"}

--- TRACEBACK ---
${selectedErrorEvent.meta?.traceback || "N/A"}

--- STDERR TAIL ---
${selectedErrorEvent.meta?.stderr_tail || "N/A"}

--- CONTEXT LOGS ---
${selectedErrorEvent.meta?.logs_tail || "N/A"}`;
              navigator.clipboard.writeText(textToCopy);
              toast.success("Relatório de diagnóstico copiado com sucesso!");
            }}
          >
            <CopyIcon className="size-3.5" />
            <span>Copiar Tudo para Diagnóstico</span>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onPress={() => setSelectedErrorEvent(null)}
            className="text-xs font-semibold"
          >
            Fechar
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
