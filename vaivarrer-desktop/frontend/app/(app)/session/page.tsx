"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Loader2,
  Monitor,
  Pause,
  Square,
  AlertTriangle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import {
  clienteSessaoIniciar,
  clienteSessaoFecharAberta,
  clienteSessaoEnviarEvento,
  clienteSessaoTerminar,
  getClientLicenseKey,
  getClientAccessToken,
  refreshClientAccessToken,
  getDesktopInstallationId,
  getModels,
  type ServerInfo,
  API_URL,
  resolveImageUrl,
  emitLicenseExpired,
} from "@/lib/api";
import { CloseOpenSessionBestEffort } from "@/bindings/vaivarrer-desktop/backend/auth/service";
import {
  StartWithSessionAndWindow,
  Stop as StopBot,
  IsRunning,
} from "@/bindings/vaivarrer-desktop/backend/bot/service";
import {
  FocusWindow,
  PreflightCheck,
} from "@/bindings/vaivarrer-desktop/backend/app/service";
import { GetConfig } from "@/bindings/vaivarrer-desktop/backend/config/service";
import { UserSettings } from "@/bindings/vaivarrer-desktop/backend/config/models";
import { Events } from "@wailsio/runtime";

function formatElapsed(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

type SessionState =
  | "initializing"
  | "countdown"
  | "launching"
  | "running"
  | "stopping"
  | "stopped"
  | "error";

interface ErrorInfo {
  title: string;
  message: string;
  solution?: string;
}

export default function SessionPage() {
  const router = useRouter();

  const [sessionState, setSessionState] =
    useState<SessionState>("initializing");
  const [selectedServer, setSelectedServer] = useState<ServerInfo | null>(null);
  const [targetHwnd, setTargetHwnd] = useState<number>(0);
  const [targetWindowTitle, setTargetWindowTitle] = useState<string>("");
  const [elapsed, setElapsed] = useState(0);
  const [finalDuration, setFinalDuration] = useState<string>("00:00:00");
  const [countdown, setCountdown] = useState(5);
  const [startupMessage, setStartupMessage] = useState<string>(
    "A preparar motor de automação...",
  );
  const [errorInfo, setErrorInfo] = useState<ErrorInfo | null>(null);
  const [remainingActions, setRemainingActions] = useState<number | null>(null);
  const [initialActions, setInitialActions] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [emergencyKey, setEmergencyKey] = useState("Q");
  const [activeSettings, setActiveSettings] = useState<UserSettings | null>(null);
  const [goalReachedMsg, setGoalReachedMsg] = useState<string | null>(null);

  const botRunningRef = useRef(false);
  const isStoppingRef = useRef(false);
  const accumulatedElapsedRef = useRef(0);
  const activeStartRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const currentSessionIdRef = useRef<string>("");
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Manipulador de transição de estado de pausa com congelamento exato de tempo
  const handlePauseState = useCallback((paused: boolean) => {
    setIsPaused((wasPaused) => {
      if (paused && !wasPaused) {
        if (activeStartRef.current !== null) {
          accumulatedElapsedRef.current += Date.now() - activeStartRef.current;
          activeStartRef.current = null;
          elapsedRef.current = accumulatedElapsedRef.current;
          setElapsed(accumulatedElapsedRef.current);
        }
        return true;
      } else if (!paused && wasPaused) {
        activeStartRef.current = Date.now();
        return false;
      }
      return wasPaused;
    });
  }, []);

  // Executar pré-verificação do modo de ecrã e janela
  const executePreflight = useCallback(
    async (hwnd: number): Promise<boolean> => {
      try {
        const preflight = await PreflightCheck(hwnd);
        if (preflight && !preflight.ok) {
          if (preflight.code === 10) {
            setErrorInfo({
              title: "Modo de Ecrã Incompatível",
              message:
                "O FiveM precisa de estar em Ecrã Inteiro Exclusivo para o agente capturar corretamente.",
              solution:
                "No FiveM: ESC → Definições → Gráficos → Tipo de Ecrã: Ecrã Inteiro (Exclusive Fullscreen).",
            });
          } else if (preflight.code === 6) {
            setErrorInfo({
              title: "Janela do FiveM Não Encontrada",
              message: "Não foi possível detetar a janela do jogo ativa.",
              solution:
                "Inicia o FiveM e certifica-te de que está aberto antes de arrancar.",
            });
          } else {
            setErrorInfo({
              title: "Falha de Verificação",
              message:
                preflight.message ||
                "Não foi possível validar o ambiente de jogo.",
            });
          }
          setSessionState("error");
          return false;
        }
      } catch (e) {
        console.warn("PreflightCheck ignorado:", e);
      }
      return true;
    },
    [],
  );

  // 1. Inicialização e recuperação se o bot já estiver ativo
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        // Verificar se o bot já está em execução (recuperação de refresh)
        const alreadyRunning = await IsRunning().catch(() => false);
        if (alreadyRunning) {
          botRunningRef.current = true;
          accumulatedElapsedRef.current = 0;
          activeStartRef.current = Date.now();
          setSessionState("running");
          return;
        }

        let parsedHwnd = 0;
        let storedTitle = "FiveM";
        if (typeof window !== "undefined") {
          const storedHwnd = sessionStorage.getItem("target_hwnd");
          storedTitle =
            sessionStorage.getItem("target_window_title") || "FiveM";
          parsedHwnd = storedHwnd ? parseInt(storedHwnd, 10) : 0;
          setTargetHwnd(parsedHwnd);
          setTargetWindowTitle(storedTitle);
        }

        const [cfg, srvs] = await Promise.all([GetConfig(), getModels()]);
        if (!active) return;

        if (cfg?.settings) {
          setActiveSettings(cfg.settings);
          if (cfg.settings.emergencyKey) {
            setEmergencyKey(cfg.settings.emergencyKey);
          }
        }

        const server =
          srvs.find((s) => s.id === cfg.selectedServerId) || srvs[0] || null;
        if (!server) {
          setErrorInfo({
            title: "Nenhum Servidor Selecionado",
            message:
              "Seleciona um servidor no Centro de Controlo antes de iniciar.",
          });
          setSessionState("error");
          return;
        }
        setSelectedServer(server);

        if (parsedHwnd > 0) {
          void FocusWindow(parsedHwnd);
        }

        const ok = await executePreflight(parsedHwnd);
        if (!active) return;
        if (ok) {
          setCountdown(5);
          setSessionState("countdown");
        }
      } catch (err: any) {
        if (!active) return;
        setErrorInfo({
          title: "Erro ao Iniciar",
          message:
            err?.message || "Não foi possível preparar os dados da sessão.",
        });
        setSessionState("error");
      }
    }

    void init();

    return () => {
      active = false;
    };
  }, [executePreflight]);

  // 2. Countdown de 5 segundos para Alt-Tab
  useEffect(() => {
    if (sessionState !== "countdown") return;

    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown((c) => c - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }

    void launchBotProcess();
  }, [sessionState, countdown]);

  // 3. Atualizador de cronómetro com congelamento absoluto durante a pausa
  useEffect(() => {
    if (sessionState !== "running" || isPaused) return;

    const interval = setInterval(() => {
      if (activeStartRef.current !== null) {
        const current =
          accumulatedElapsedRef.current + (Date.now() - activeStartRef.current);
        setElapsed(current);
        elapsedRef.current = current;
      }
    }, 200);

    return () => clearInterval(interval);
  }, [sessionState, isPaused]);

  // 4. Lançar o processo do bot
  async function launchBotProcess() {
    try {
      setSessionState("launching");
      setErrorInfo(null);
      setStartupMessage("A autenticar e descarregar motor...");

      const licenseKey = await getClientLicenseKey();
      if (!licenseKey) {
        setErrorInfo({
          title: "Licença Indisponível",
          message: "Autentica-te novamente para atualizar a tua licença.",
        });
        setSessionState("error");
        return;
      }

      let accessToken = getClientAccessToken();
      if (!accessToken) {
        accessToken = await refreshClientAccessToken().catch(() => "");
      }

      if (targetHwnd > 0) {
        void FocusWindow(targetHwnd);
      }

      const hwid = await getDesktopInstallationId();
      let sessionId = "";
      try {
        const configuracao = activeSettings
          ? {
              goalType: activeSettings.goalType,
              goalValue: activeSettings.goalValue,
              goalTime: activeSettings.goalTime,
              goalAction: activeSettings.goalAction,
              emergencyKey: activeSettings.emergencyKey,
              notifyDiscord: activeSettings.notifyDiscord,
              cameraSensitivity: activeSettings.cameraSensitivity,
            }
          : null;

        const sessaoResp = await clienteSessaoIniciar({
          hwid,
          servidor: selectedServer?.name,
          janela_processo: targetWindowTitle || "FiveM",
          configuracao,
        });
        if (sessaoResp?.id) {
          sessionId = sessaoResp.id;
          currentSessionIdRef.current = sessaoResp.id;
          void clienteSessaoEnviarEvento(sessaoResp.id, "SESSION_START", {
            server: selectedServer?.name,
            target_hwnd: targetHwnd,
            stage: "launching",
            timestamp: new Date().toISOString(),
            settings: activeSettings
              ? {
                  goalType: activeSettings.goalType,
                  goalValue: activeSettings.goalValue,
                  goalTime: activeSettings.goalTime,
                  goalAction: activeSettings.goalAction,
                  emergencyKey: activeSettings.emergencyKey,
                  notifyDiscord: activeSettings.notifyDiscord,
                }
              : undefined,
          });
        }
      } catch (sessErr) {
        console.warn("Aviso ao registar sessão:", sessErr);
      }

      accumulatedElapsedRef.current = 0;
      activeStartRef.current = Date.now();
      elapsedRef.current = 0;
      setElapsed(0);
      setIsPaused(false);

      await StartWithSessionAndWindow(
        licenseKey,
        API_URL,
        accessToken,
        sessionId,
        targetHwnd,
      );

      botRunningRef.current = true;

      // Timeout de segurança (90s)
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(() => {
        void handleBotFailure(
          "O motor de automação demorou demasiado a responder.",
        );
      }, 90000);
    } catch (err: any) {
      void handleBotFailure(err?.message || String(err));
    }
  }

  function playStopChime() {
    try {
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Nota 1: 659.25 Hz (E5)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(659.25, now);
      gain1.gain.setValueAtTime(0.25, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.12);

      // Nota 2: 440.0 Hz (A4) com início aos 0.05s
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(440.0, now + 0.05);
      gain2.gain.setValueAtTime(0.25, now + 0.05);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(now + 0.05);
      osc2.stop(now + 0.19);
    } catch (_) {}
  }

  async function handleStopBot() {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    setSessionState("stopping");
    playStopChime();

    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }

    let currentElapsed = accumulatedElapsedRef.current;
    if (!isPaused && activeStartRef.current !== null) {
      currentElapsed += Date.now() - activeStartRef.current;
    }
    elapsedRef.current = currentElapsed;

    const activeSessionId = currentSessionIdRef.current;
    if (activeSessionId) {
      void clienteSessaoEnviarEvento(activeSessionId, "BOT_STOP", {
        reason: "USER_STOP_BUTTON",
        duration_ms: currentElapsed,
        timestamp: new Date().toISOString(),
      });
      void clienteSessaoTerminar(activeSessionId);
    }

    try {
      botRunningRef.current = false;
      await StopBot();
    } catch (_) {
    } finally {
      setFinalDuration(formatElapsed(currentElapsed));
      setSessionState("stopped");
      isStoppingRef.current = false;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("vaivarrer:session_finished"));
      }
    }
  }


  // 6. Tratamento de erros do bot
  async function handleBotFailure(errorMessage: string) {
    isStoppingRef.current = false;
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    botRunningRef.current = false;

    try {
      await StopBot();
    } catch (_) {}

    const activeSessionId = currentSessionIdRef.current;
    if (activeSessionId) {
      void clienteSessaoTerminar(activeSessionId);
      void CloseOpenSessionBestEffort();
      void clienteSessaoFecharAberta(activeSessionId).catch(() => {});
    }

    const lower = errorMessage.toLowerCase();
    if (
      lower.includes("screen") ||
      lower.includes("ecrã") ||
      lower.includes("windowed")
    ) {
      setErrorInfo({
        title: "Modo de Ecrã Incompatível",
        message: "O FiveM precisa de estar em Ecrã Inteiro Exclusivo.",
        solution: "ESC → Definições → Gráficos → Tipo de Ecrã: 'Ecrã Inteiro'.",
      });
    } else if (lower.includes("licença") || lower.includes("license")) {
      setErrorInfo({
        title: "Licença Expirada ou Não Autorizada",
        message: "A tua chave de acesso não foi autorizada pelo servidor.",
        solution: "Verifica a tua licença no painel web ou contacta o suporte.",
      });
      emitLicenseExpired({
        message: "Licença não autorizada",
        reason: "LICENSE_EXPIRED",
      });
    } else {
      setErrorInfo({
        title: "Interrupção Inesperada",
        message:
          errorMessage || "O agente encerrou a execução de forma imprevista.",
        solution: "Verifica se o FiveM ainda está ativo e tenta novamente.",
      });
    }

    setSessionState("error");
  }


  // 7. Eventos do Wails
  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const offLog = Events.On("bot:log", (ev: any) => {
        const raw = ev?.data !== undefined ? ev.data : ev;
        const line =
          typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : "";

        if (line.includes("[OCR] Ações restantes:")) {
          const match = line.match(/Ações restantes:\s*(\d+)/);
          if (match) {
            const val = parseInt(match[1], 10);
            if (!isNaN(val)) {
              setRemainingActions(val);
              setInitialActions((prev) => (prev === null ? val : prev));
            }
          }
        }

        if (line.includes("[GOAL] Meta atingida:")) {
          const match = line.match(/\[GOAL\] Meta atingida:\s*(.+)/);
          if (match) setGoalReachedMsg(match[1].trim());
        }

        if (line.startsWith("[LOADING]")) {
          setStartupMessage(line.replace(/^\[LOADING\]\s*/, "").trim());
        }

        if (line.includes("[STATUS] PAUSED")) handlePauseState(true);
        if (line.includes("[STATUS] RESUMED")) handlePauseState(false);

        if (
          line.includes("[READY]") ||
          line.includes("[SUCESSO] Agente ativo")
        ) {
          if (watchdogRef.current) {
            clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          setSessionState("running");
        }
      });

      const offPause = Events.On("bot:pause", (ev: any) => {
        const payload = ev?.data !== undefined ? ev.data : ev;
        handlePauseState(!!payload?.paused);
      });

      const offExit = Events.On("bot:exit", (ev: any) => {
        isStoppingRef.current = false;
        setIsPaused(false);
        const payload = ev?.data !== undefined ? ev.data : ev;
        const code = payload?.code;
        const isStoppedByAdmin =
          !!payload?.stopped_by_admin ||
          String(payload?.reason || payload?.error || "").includes("Administrador");
        const isClean =
          !isStoppedByAdmin &&
          (payload?.ok ||
            payload?.stopped_by_user ||
            code === 0 ||
            String(payload?.reason || "").includes("USER_KEY") ||
            String(payload?.reason || "").includes("STOPPED_BY_USER_KEY") ||
            String(payload?.error || "").includes("USER_KEY") ||
            String(payload?.error || "").includes("utilizador"));

        botRunningRef.current = false;
        let currentElapsed = accumulatedElapsedRef.current;
        if (activeStartRef.current !== null) {
          currentElapsed += Date.now() - activeStartRef.current;
          activeStartRef.current = null;
        }
        elapsedRef.current = currentElapsed;
        setFinalDuration(formatElapsed(currentElapsed));

        if (isStoppedByAdmin) {
          playStopChime();
          setErrorInfo({
            title: "Sessão Interrompida pelo Administrador",
            message:
              payload?.reason ||
              "Esta sessão foi interrompida remotamente pelo painel de administração.",
            solution:
              "Podes iniciar uma nova sessão a qualquer momento a partir do Centro de Controlo.",
          });
          setSessionState("error");
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("vaivarrer:session_finished"));
          }
        } else if (payload?.reason === "TIMEOUT_MAX_RELOCATIONS") {
          playStopChime();
          setErrorInfo({
            title: "Sessão interrompida sem alvos",
            message: "O motor completou 30 rotações consecutivas sem detetar um alvo.",
            solution: "Verifica a janela e a posição no jogo. Podes abrir os registos no Perfil.",
          });
          setSessionState("error");
          window.dispatchEvent(new CustomEvent("vaivarrer:session_finished"));
        } else if (isClean) {
          playStopChime();
          setSessionState("stopped");
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("vaivarrer:session_finished"));
          }
        } else {
          void handleBotFailure(
            payload?.error || "Encerramento com código de erro.",
          );
        }
      });


      return () => {
        offLog();
        offPause();
        offExit();
      };
    } catch (_) {}
  }, [handlePauseState]);

  const handleGoBack = async () => {
    if (sessionState === "running" || sessionState === "launching") {
      await handleStopBot();
    } else {
      try {
        await StopBot();
      } catch (_) {}
    }
    router.push("/");
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6 min-h-full">
      {/* Topo: Voltar e Servidor Ativo */}
      <div className="w-full max-w-md flex items-center justify-between mb-6">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleGoBack}
          className="gap-2 text-xs text-muted-foreground hover:text-foreground -ml-2"
        >
          <ArrowLeft className="size-3.5" />
          <span>Voltar</span>
        </Button>

        {selectedServer && (
          <Badge
            variant="outline"
            className="gap-2 py-1 px-2.5 text-xs font-medium border-border"
          >
            <Avatar className="size-4 shrink-0 border border-border">
              {selectedServer.logo_url && (
                <AvatarImage
                  src={resolveImageUrl(selectedServer.logo_url)}
                  alt={selectedServer.name}
                  className="object-cover"
                />
              )}
              <AvatarFallback className="text-[8px] font-bold">
                {selectedServer.name.substring(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="truncate max-w-[140px] text-foreground">
              {selectedServer.name}
            </span>
          </Badge>
        )}
      </div>

      <div className="w-full max-w-md">
        {/* ESTADO 1: INICIALIZAÇÃO */}
        {sessionState === "initializing" && (
          <Card className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs flex flex-col items-center justify-center gap-3">
            <Loader2 className="size-7 animate-spin text-primary" />
            <h3 className="text-sm font-semibold text-foreground">
              A preparar ambiente...
            </h3>
            <p className="text-xs text-muted-foreground">
              A verificar janela do jogo e permissões.
            </p>
          </Card>
        )}

        {/* ESTADO 2: CONTAGEM DECRESCENTE (Alt-Tab) */}
        {sessionState === "countdown" && (
          <Card className="rounded-2xl border border-border bg-card p-8 text-center shadow-xs flex flex-col items-center justify-center gap-5">
            <div className="size-20 rounded-full border-2 border-primary/30 flex items-center justify-center">
              <span className="text-4xl font-extrabold font-mono text-primary animate-pulse">
                {countdown}
              </span>
            </div>

            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">
                Muda para a janela do FiveM agora
              </h3>
              <p className="text-xs text-muted-foreground">
                Prime{" "}
                <kbd className="font-mono font-bold bg-muted px-1.5 py-0.5 rounded border border-border text-[10px]">
                  Alt + Tab
                </kbd>{" "}
                para focar o jogo.
              </p>
              {targetWindowTitle && (
                <div className="flex items-center justify-center gap-1.5 mt-2 text-[11px] text-muted-foreground">
                  <Monitor className="size-3" />
                  <span className="truncate max-w-[200px]">
                    {targetWindowTitle}
                  </span>
                </div>
              )}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleGoBack}
              className="text-xs h-8 px-4 text-muted-foreground"
            >
              Cancelar
            </Button>
          </Card>
        )}


        {sessionState === "launching" && (
          <Card className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs flex flex-col items-center justify-center gap-4">
            <Loader2 className="size-7 animate-spin text-primary" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                A iniciar automação...
              </h3>
              <p className="text-xs text-muted-foreground animate-pulse">
                {startupMessage}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleGoBack}
              className="text-xs h-8 px-4 text-muted-foreground mt-1"
            >
              Cancelar
            </Button>
          </Card>
        )}

        {sessionState === "stopping" && (
          <Card className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs flex flex-col items-center justify-center gap-3">
            <Loader2 className="size-7 animate-spin text-muted-foreground" />
            <h3 className="text-sm font-semibold text-foreground">
              A parar automação...
            </h3>
            <p className="text-xs text-muted-foreground">
              A aguardar que o processo encerre.
            </p>
          </Card>
        )}

        {/* ESTADO 4: ATIVO / EM EXECUÇÃO */}
        {sessionState === "running" && (
          <Card className="rounded-2xl border border-border bg-card p-8 sm:p-10 shadow-xs">
            <div className="flex flex-col items-center text-center gap-6">
              {/* Título de Estado Humano e Limpo */}
              <div className="flex flex-col items-center justify-center gap-1">
                <h3 className="text-xl font-bold tracking-tight text-foreground">
                  {isPaused ? "Sessão em Pausa" : "Agente Ativo"}
                </h3>
                {activeSettings && activeSettings.goalType !== "none" && (
                  <span className="text-xs text-muted-foreground font-medium">
                    {activeSettings.goalType === "time" && `Meta: Parar às ${activeSettings.goalTime}`}
                    {activeSettings.goalType === "count" && `Meta: ${activeSettings.goalValue} tarefa(s)`}
                    {activeSettings.goalType === "remaining" && `Meta: Parar com ${activeSettings.goalValue} restante(s)`}
                    {activeSettings.goalType === "stop_at_one" && "Meta: Parar em 1 restante"}
                    {activeSettings.goalType === "complete" && "Meta: Concluir tudo"}
                  </span>
                )}
              </div>

              {/* Contador de Tempo e OCR */}
              <div className="flex items-center justify-center gap-6 sm:gap-8 my-1">
                <div className="flex flex-col items-center">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground transition-colors duration-200">
                    {isPaused ? "Em Pausa" : "Tempo Decorrido"}
                  </span>
                  <div className="relative flex items-center justify-center mt-1">
                    <span
                      className={cn(
                        "font-mono text-4xl sm:text-5xl font-bold tracking-tight text-foreground tabular-nums transition-opacity duration-300",
                        isPaused && "opacity-25",
                      )}
                    >
                      {formatElapsed(elapsed)}
                    </span>
                    {isPaused && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none animate-in fade-in zoom-in-95 duration-200">
                        <div className="p-2.5 sm:p-3 rounded-full bg-background/90 backdrop-blur-md border border-border shadow-lg transition-all">
                          <Pause className="size-6 sm:size-7 text-foreground fill-foreground" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {remainingActions !== null && (
                  <div className="h-10 w-px bg-border/60" />
                )}

                {remainingActions !== null && (
                  <div className="flex flex-col items-center">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Ações Restantes
                    </span>
                    <span className="font-mono text-4xl sm:text-5xl font-bold tracking-tight text-foreground tabular-nums mt-1">
                      {remainingActions}
                    </span>
                  </div>
                )}
              </div>

              {/* Ações concluídas */}
              {remainingActions !== null &&
                initialActions !== null &&
                initialActions > remainingActions && (
                  <span className="text-[11px] font-mono text-muted-foreground -mt-3">
                    {initialActions - remainingActions} tarefa(s) recolhida(s)
                  </span>
                )}

              {/* Instrução Dinâmica Sem Saltos de Layout */}
              <p className="text-xs text-muted-foreground h-5 flex items-center justify-center transition-colors">
                {isPaused ? (
                  <span>Clica no Jogo para continuar</span>
                ) : (
                  <>
                    Pressiona{" "}
                    <kbd className="font-mono font-bold text-foreground bg-muted px-1.5 py-0.5 rounded border border-border text-[10px] mx-1">
                      {emergencyKey}
                    </kbd>{" "}
                    no FiveM para parar a qualquer momento.
                  </>
                )}
              </p>

              <Button
                variant="destructive"
                size="default"
                onClick={handleStopBot}
                className="w-full sm:w-auto h-10 px-8 gap-2 text-xs font-semibold cursor-pointer shadow-xs"
              >
                <Square className="size-3.5 fill-current" />
                <span>Parar Automação</span>
              </Button>
            </div>
          </Card>
        )}

        {/* ESTADO 5: CONCLUÍDO / PARADO */}
        {sessionState === "stopped" && (
          <Card className="rounded-2xl border border-border bg-card p-8 text-center shadow-xs flex flex-col items-center justify-center gap-6">
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-foreground">
                Sessão Concluída
              </h3>
              <p className="text-xs text-muted-foreground">
                {goalReachedMsg || "Automação finalizada com sucesso."}
              </p>
            </div>

            <div className="flex items-center justify-center gap-8">
              <div className="flex flex-col items-center">
                <span className="text-xs font-medium text-muted-foreground">
                  Tempo Total
                </span>
                <span className="font-mono text-3xl font-bold text-foreground tabular-nums mt-1">
                  {finalDuration}
                </span>
              </div>

              {remainingActions !== null &&
                initialActions !== null &&
                initialActions > remainingActions && (
                  <>
                    <div className="h-8 w-px bg-border/60" />
                    <div className="flex flex-col items-center">
                      <span className="text-xs font-medium text-muted-foreground">
                        Concluídas
                      </span>
                      <span className="font-mono text-3xl font-bold text-foreground tabular-nums mt-1">
                        {initialActions - remainingActions}
                      </span>
                    </div>
                  </>
                )}
            </div>

            <div className="flex items-center gap-2 w-full">
              <Button
                variant="outline"
                size="sm"
                onClick={handleGoBack}
                className="w-full h-9 text-xs font-medium cursor-pointer"
              >
                Voltar ao Centro de Controlo
              </Button>
            </div>
          </Card>
        )}

        {/* ESTADO 6: ERRO */}
        {sessionState === "error" && errorInfo && (
          <Card className="rounded-2xl border border-border bg-card p-6 text-center shadow-xs flex flex-col items-center gap-5">
            <div className="p-3 rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="size-6" />
            </div>

            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-foreground">
                {errorInfo.title}
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {errorInfo.message}
              </p>
            </div>

            {errorInfo.solution && (
              <div className="w-full p-3 rounded-xl bg-muted/40 border border-border/60 text-left text-xs space-y-1">
                <span className="text-xs font-semibold text-foreground/80">
                  Como resolver:
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  {errorInfo.solution}
                </p>
              </div>
            )}

            <div className="flex items-center gap-2 w-full">
              <Button
                variant="outline"
                size="sm"
                onClick={handleGoBack}
                className="w-full h-9 text-xs font-medium cursor-pointer"
              >
                Voltar ao Centro de Controlo
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
