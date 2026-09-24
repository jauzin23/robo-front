"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Monitor, Pause, RotateCcw, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { AnimatedCircularProgressBar } from "@/components/ui/animated-circular-progress-bar";
import { NumberTicker } from "@/components/ui/number-ticker";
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
  StartWithWindow,
  StartWithSessionAndWindow,
  Stop as StopBot,
  IsRunning,
} from "@/bindings/vaivarrer-desktop/backend/bot/service";
import {
  FocusWindow,
  PreflightCheck,
} from "@/bindings/vaivarrer-desktop/backend/app/service";
import { GetConfig } from "@/bindings/vaivarrer-desktop/backend/config/service";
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
  | "preflight"
  | "countdown"
  | "launching"
  | "running"
  | "stopped"
  | "error";

interface ErrorStep {
  text: string;
  kbd?: string;
  strong?: string;
  text2?: string;
  strong2?: string;
}

interface StructuredError {
  code?: number;
  category: "screen" | "window" | "license" | "model" | "generic";
  badge: string;
  title: string;
  message: string;
  steps: ErrorStep[];
  hint: string;
  rawError?: string;
  stderrTail?: string;
}

export default function SessionPage() {
  const router = useRouter();

  const [sessionState, setSessionState] =
    useState<SessionState>("initializing");
  const [selectedServer, setSelectedServer] = useState<ServerInfo | null>(null);
  const [targetHwnd, setTargetHwnd] = useState<number>(0);
  const [targetWindowTitle, setTargetWindowTitle] = useState<string>("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [finalDuration, setFinalDuration] = useState<string>("00:00:00");
  const [countdown, setCountdown] = useState(5);
  const [startupMessage, setStartupMessage] = useState<string>(
    "A preparar motor de automação...",
  );
  const [errorInfo, setErrorInfo] = useState<StructuredError | null>(null);
  const [remainingActions, setRemainingActions] = useState<number | null>(null);
  const [initialActions, setInitialActions] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [emergencyKey, setEmergencyKey] = useState("Q");
  const [goalReachedMsg, setGoalReachedMsg] = useState<string | null>(null);

  // Timeout tolerante de inicialização (90s para acomodar PyTorch/CUDA, HWID e extração)
  const STARTUP_TIMEOUT_SECONDS = 90;
  const STARTUP_TIMEOUT_MS = STARTUP_TIMEOUT_SECONDS * 1000;

  // Refs para prevenir stale closures e garantir limpeza de recursos
  const botRunningRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const isFailedRef = useRef(false);
  const elapsedRef = useRef(0);
  const consecutiveNotRunningRef = useRef(0);
  const startedAtRef = useRef<number | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentSessionIdRef = useRef<string>("");
  const isStoppingRef = useRef(false);

  const executePreflight = useCallback(
    async (hwnd: number): Promise<boolean> => {
      setSessionState("preflight");
      try {
        const preflight = await PreflightCheck(hwnd);
        if (preflight && !preflight.ok) {
          const isScreen = preflight.code === 10;
          const isWindow = preflight.code === 6;
          setErrorInfo({
            code: preflight.code,
            category: isScreen ? "screen" : isWindow ? "window" : "generic",
            badge: isScreen
              ? "Modo de Ecrã • Verificação"
              : isWindow
                ? "Janela do Jogo • Verificação"
                : "Pré-Verificação",
            title: isScreen
              ? "Modo de Ecrã Incompatível no FiveM"
              : isWindow
                ? "Janela do Jogo Não Encontrada"
                : "Falha na Verificação Prévia",
            message: preflight.message,
            steps: isScreen
              ? [
                  {
                    kbd: "ESC",
                    text: "No FiveM, prime a tecla ",
                    strong: "ESC para abrir o menu do jogo.",
                  },
                  {
                    text: "Navega até ",
                    strong: "Definições (Settings) → Gráficos (Graphics).",
                  },
                  {
                    text: "No campo ",
                    strong: "Tipo de Ecrã (Screen Type)",
                    text2: ", seleciona ",
                    strong2: "Ecrã Inteiro (Exclusive Fullscreen).",
                  },
                ]
              : isWindow
                ? [
                    {
                      text: "Inicia o ",
                      strong: "FiveM / GTA V",
                      text2: " antes de arrancar a automação.",
                    },
                    {
                      text: "Aguarda que o jogo carregue e clica em ",
                      strong: "Tentar Novamente",
                      text2: ".",
                    },
                  ]
                : [{ text: preflight.message }],
            hint: preflight.message,
          });
          setSessionState("error");
          return false;
        }
      } catch (err) {
        console.warn("PreflightCheck ignorado ou erro IPC:", err);
      }
      return true;
    },
    [],
  );

  // 1. Carregar servidor selecionado, HWND alvo e iniciar fluxo
  useEffect(() => {
    let isMounted = true;

    async function loadAndPrepare() {
      try {
        let parsedHwnd = 0;
        if (typeof window !== "undefined") {
          const storedHwnd = sessionStorage.getItem("target_hwnd");
          const storedTitle =
            sessionStorage.getItem("target_window_title") || "";
          parsedHwnd = storedHwnd ? parseInt(storedHwnd, 10) : 0;
          setTargetHwnd(parsedHwnd);
          setTargetWindowTitle(storedTitle);

          if (parsedHwnd > 0) {
            void FocusWindow(parsedHwnd);
          }
        }

        const [cfg, srvs] = await Promise.all([GetConfig(), getModels()]);
        if (cfg?.settings?.emergencyKey) {
          setEmergencyKey(cfg.settings.emergencyKey);
        }
        const current =
          srvs.find((s) => s.id === cfg.selectedServerId) || srvs[0] || null;

        if (!isMounted) return;

        if (!current) {
          setErrorInfo({
            category: "generic",
            badge: "Configuração de Servidor",
            title: "Nenhum Servidor Selecionado",
            message:
              "Precisas de selecionar um servidor antes de iniciar a automação.",
            steps: [
              {
                text: "Clica abaixo para voltar ao ",
                strong: "Centro de Controlo.",
              },
              { text: "Escolhe o teu servidor da lista e clica em Iniciar." },
            ],
            hint: "Volta ao Centro de Controlo e escolhe o teu servidor.",
          });
          setSessionState("error");
          return;
        }

        setSelectedServer(current);

        const ok = await executePreflight(parsedHwnd);
        if (!isMounted) return;
        if (ok) {
          setSessionState("countdown");
        }
      } catch (err: any) {
        if (!isMounted) return;
        setErrorInfo({
          category: "generic",
          badge: "Conexão",
          title: "Erro de Configuração",
          message: "Não foi possível carregar os dados de conexão do servidor.",
          steps: [
            { text: "Verifica se estás conectado à Internet." },
            {
              text: "Clica em ",
              strong: "Tentar Novamente",
              text2: " para recarregar as definições.",
            },
          ],
          hint: "Verifica a tua ligação à internet e tenta novamente.",
        });
        setSessionState("error");
      }
    }

    void loadAndPrepare();

    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Countdown de 5 segundos para dar tempo ao utilizador de dar Alt-Tab
  useEffect(() => {
    if (sessionState !== "countdown") return;

    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown((c) => c - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }

    // Quando o countdown atinge 0, inicia o bot
    void launchBotProcess();
  }, [sessionState, countdown]);

  // 3. Atualizador de cronómetro enquanto ativo
  useEffect(() => {
    if (sessionState !== "running" || startedAt === null) return;
    const interval = setInterval(() => {
      const nowElapsed = Date.now() - startedAt;
      elapsedRef.current = nowElapsed;
      setElapsed(nowElapsed);
    }, 250);
    return () => clearInterval(interval);
  }, [sessionState, startedAt]);

  // 4. Lançar o processo do bot com a janela alvo
  async function launchBotProcess() {
    try {
      setSessionState("launching");
      setErrorInfo(null);
      setStartupMessage("A contactar servidor e autenticar sessão...");
      const licenseKey = await getClientLicenseKey();
      if (!licenseKey) {
        setErrorInfo({
          category: "license",
          badge: "Autenticação",
          title: "Sessão Expirada",
          message: "Não foi encontrada uma licença válida no teu dispositivo.",
          steps: [
            { text: "Termina sessão na aplicação." },
            { text: "Inicia sessão novamente para atualizar a tua licença." },
          ],
          hint: "Termina sessão e volta a entrar na tua conta.",
        });
        setSessionState("error");
        return;
      }

      let accessToken = getClientAccessToken();
      if (!accessToken) {
        accessToken = await refreshClientAccessToken().catch(() => "");
      }

      // Foca a janela antes de iniciar se disponível
      if (targetHwnd > 0) {
        void FocusWindow(targetHwnd);
      }

      const hwid = await getDesktopInstallationId();
      let sessionId = "";
      try {
        const windowTitleToReport =
          targetWindowTitle ||
          (typeof window !== "undefined"
            ? sessionStorage.getItem("target_window_title") || ""
            : "") ||
          "FiveM";

        const sessaoResp = await clienteSessaoIniciar({
          hwid: hwid,
          servidor: selectedServer?.name,
          janela_processo: windowTitleToReport,
        });
        if (sessaoResp?.id) {
          sessionId = sessaoResp.id;
          currentSessionIdRef.current = sessaoResp.id;
          if (startedAtRef.current === null) {
            const now = Date.now();
            startedAtRef.current = now;
            setStartedAt(now);
          }
          void clienteSessaoEnviarEvento(sessaoResp.id, "SESSION_START", {
            server: selectedServer?.name,
            window: windowTitleToReport,
            target_hwnd: targetHwnd,
            stage: "launching",
            timestamp: new Date().toISOString(),
          });
        }
      } catch (sessErr) {
        console.warn("Aviso ao registar sessão na API:", sessErr);
      }

      if (startedAtRef.current === null) {
        const now = Date.now();
        startedAtRef.current = now;
        setStartedAt(now);
      }

      await StartWithSessionAndWindow(
        licenseKey,
        API_URL,
        accessToken,
        sessionId,
        targetHwnd,
      );

      isFailedRef.current = false;
      botRunningRef.current = true;
      sessionActiveRef.current = true;

      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
      }
      watchdogRef.current = setTimeout(() => {
        void handleExitFailure(
          `Timeout: o agente não respondeu em ${STARTUP_TIMEOUT_SECONDS} segundos`,
        );
      }, STARTUP_TIMEOUT_MS);
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      void handleExitFailure(errMsg);
    }
  }

  // 5. Parar o bot de forma segura
  async function handleStopBot() {
    if (isStoppingRef.current) return;
    isStoppingRef.current = true;
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    const currentElapsed = startedAtRef.current
      ? Date.now() - startedAtRef.current
      : elapsedRef.current;
    const activeSessionId = currentSessionIdRef.current;
    const actionsDone =
      initialActions !== null && remainingActions !== null && initialActions >= remainingActions
        ? Math.max(0, initialActions - remainingActions)
        : 0;
    if (activeSessionId) {
      void clienteSessaoEnviarEvento(activeSessionId, "BOT_STOP", {
        reason: "USER_STOP_BUTTON",
        duration_ms: currentElapsed,
        actions_done: actionsDone,
        timestamp: new Date().toISOString(),
      });
      void clienteSessaoTerminar(activeSessionId);
    }
    try {
      botRunningRef.current = false;
      await StopBot();
    } catch (e) {
      // ignore
    } finally {
      setFinalDuration(formatElapsed(currentElapsed));
      setSessionState("stopped");
      sessionActiveRef.current = false;
      isStoppingRef.current = false;
    }
  }

  // 6. Conversor de erros técnicos para mensagens humanas e acionáveis
  async function handleExitFailure(
    rawError: string,
    exitCode?: number,
    stderrTail?: string,
  ) {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    isFailedRef.current = true;
    botRunningRef.current = false;
    sessionActiveRef.current = false;
    const currentElapsed = startedAtRef.current
      ? Date.now() - startedAtRef.current
      : elapsedRef.current;
    setFinalDuration(formatElapsed(currentElapsed));

    // CRITICAL: Garantir fecho forçado e imediato do processo do bot no SO (evita processos órfãos)
    try {
      await StopBot();
    } catch (stopErr) {
      console.error("Erro ao forçar encerramento do processo do bot:", stopErr);
    }

    const activeSessionId = currentSessionIdRef.current;
    if (activeSessionId) {
      // 1. Enviar evento de crash com diagnóstico detalhado para a timeline do admin
      await clienteSessaoEnviarEvento(activeSessionId, "BOT_CRASH", {
        error: rawError,
        exit_code: exitCode,
        stderr_tail: stderrTail,
        stage: sessionState,
        detected_by: "desktop_ui",
        timestamp: new Date().toISOString(),
      });
      // 2. Terminar a sessão na API para não ficar 'ativa' no painel
      await clienteSessaoTerminar(activeSessionId);
    }

    // Garantir fecho imediato da sessão aberta no backend e na API
    void CloseOpenSessionBestEffort();
    if (activeSessionId) {
      await clienteSessaoFecharAberta(activeSessionId).catch(() => {});
    } else {
      await clienteSessaoFecharAberta().catch(() => {});
    }

    const combinedError = `${rawError || ""} ${stderrTail || ""}`;
    const lowerError = combinedError.toLowerCase();

    if (
      exitCode === 10 ||
      combinedError.includes("[SCREEN_ERROR]") ||
      combinedError.includes("Windowed=1") ||
      combinedError.includes("Windowed=2") ||
      combinedError.toLowerCase().includes("modo 'janela'")
    ) {
      setErrorInfo({
        code: 10,
        category: "screen",
        badge: "Modo de Ecrã",
        title: "Modo de Ecrã Incompatível",
        message:
          "O FiveM precisa de estar configurado para Ecrã Inteiro Exclusivo.",
        steps: [
          {
            kbd: "ESC",
            text: "No FiveM, prime a tecla ",
            strong: "ESC para abrir o menu do jogo.",
          },
          {
            text: "Navega até ",
            strong: "Definições (Settings) → Gráficos (Graphics).",
          },
          {
            text: "No campo ",
            strong: "Tipo de Ecrã (Screen Type)",
            text2: ", seleciona ",
            strong2: "Ecrã Inteiro (Exclusive Fullscreen).",
          },
          {
            text: "Aplica as definições no jogo e clica em ",
            strong: "Tentar Novamente.",
          },
        ],
        hint: "ESC → Definições → Gráficos → Tipo de Ecrã → 'Ecrã Inteiro'",
        rawError,
        stderrTail,
      });
    } else if (
      exitCode === 6 ||
      combinedError.includes("[WINDOW_ERROR]") ||
      combinedError.toLowerCase().includes("nenhuma janela") ||
      combinedError.toLowerCase().includes("janela do fivem não encontrada")
    ) {
      setErrorInfo({
        code: 6,
        category: "window",
        badge: "Janela do Jogo",
        title: "Janela do Jogo Não Encontrada",
        message:
          "Não foi encontrada nenhuma janela ativa do FiveM no teu sistema.",
        steps: [
          {
            text: "Abre o cliente do ",
            strong: "FiveM",
            text2: " e entra no servidor.",
          },
          {
            text: "Certifica-te de que a janela do jogo ",
            strong: "está aberta e visível no teu ecrã.",
          },
          {
            text: "Clica em ",
            strong: "Tentar Novamente",
            text2: " para associar o agente ao jogo.",
          },
        ],
        hint: "O FiveM tem de estar aberto e visível antes de iniciar a automação.",
        rawError,
        stderrTail,
      });
    } else if (
      lowerError.includes("timeout") ||
      lowerError.includes("não respondeu em")
    ) {
      setErrorInfo({
        code: exitCode || 1,
        category: "generic",
        badge: "Inicialização • Timeout",
        title: "Tempo de Resposta Esgotado",
        message: `O motor de automação não respondeu dentro do limite de ${STARTUP_TIMEOUT_SECONDS} segundos durante o arranque. O processo foi terminado com segurança.`,
        steps: [
          {
            text: "Verifica se o computador está sob carga pesada de CPU ou disco.",
          },
          {
            text: "Clica em ",
            strong: "Tentar Novamente",
            text2: " para reiniciar o agente.",
          },
        ],
        hint: "Verifica a carga do sistema e tenta novamente.",
        rawError,
        stderrTail,
      });
    } else if (
      (sessionState === "launching" || !sessionActiveRef.current) &&
      (lowerError.includes("componentes essenciais") ||
        lowerError.includes("instalação está incompleta") ||
        lowerError.includes("missing_binary") ||
        lowerError.includes("dummy") ||
        lowerError.includes("placeholder"))
    ) {
      setErrorInfo({
        code: exitCode || 1,
        category: "generic",
        badge: "Instalação • Ficheiros em Falta",
        title: "Componentes do Agente em Falta",
        message:
          "Os componentes essenciais de automação não foram encontrados no teu sistema ou a instalação está incompleta.",
        steps: [
          {
            text: "Reinstala a aplicação utilizando o ",
            strong: "instalador oficial mais recente.",
          },
          {
            text: "Verifica se o ",
            strong: "Antivírus / Windows Defender",
            text2: " não bloqueou ficheiros da aplicação.",
          },
          {
            text: "Se o problema persistir após reinstalação, contacta o suporte.",
          },
        ],
        hint: "Reinstala a aplicação para repor os ficheiros em falta.",
        rawError,
        stderrTail,
      });
    } else if (
      exitCode === 3 ||
      combinedError.includes("[MODEL_ERROR]") ||
      combinedError.toLowerCase().includes("modelo")
    ) {
      setErrorInfo({
        code: 3,
        category: "model",
        badge: "Inicialização",
        title: "Falha na Inicialização",
        message:
          "Não foi possível carregar as definições do servidor selecionado.",
        steps: [
          { text: "Verifica se a tua ligação à Internet está estável." },
          {
            text: "Clica em ",
            strong: "Tentar Novamente",
            text2: " para recarregar as definições.",
          },
        ],
        hint: "Verifica a tua ligação ou tenta reiniciar o agente.",
        rawError,
        stderrTail,
      });
    } else if (
      combinedError.includes("ModuleNotFoundError") ||
      combinedError.includes("ImportError") ||
      combinedError.includes("Failed to execute script")
    ) {
      setErrorInfo({
        code: exitCode || 1,
        category: "generic",
        badge: "Componentes",
        title: "Componente em Falta",
        message:
          "Ocorreu um problema ao carregar os componentes da aplicação. Por favor atualiza a aplicação ou contacta o suporte.",
        steps: [
          {
            text: "Certifica-te de que estás a utilizar a versão mais recente da aplicação.",
          },
          {
            text: "Se o problema persistir, reinstala o programa através do instalador oficial.",
          },
        ],
        hint: "Atualiza a aplicação para a versão mais recente.",
        rawError,
        stderrTail,
      });
    } else if (
      exitCode === 2 ||
      combinedError.includes("[LICENSE_ERROR]") ||
      combinedError.toLowerCase().includes("licença") ||
      combinedError.toLowerCase().includes("hwid")
    ) {
      setErrorInfo({
        code: 2,
        category: "license",
        badge: "Licença",
        title: "Licença Não Autorizada",
        message:
          "A tua chave de acesso não foi autorizada pelo servidor ou este computador não corresponde ao registado.",
        steps: [
          {
            text: "Confirma se a tua licença se encontra ativa no ",
            strong: "portal web.",
          },
          {
            text: "Se trocaste de computador ou componentes, solicita a atualização ao suporte.",
          },
          {
            text: "Termina sessão na aplicação e volta a autenticar-te com a tua conta.",
          },
        ],
        hint: "Verifica a tua licença ou contacta o suporte.",
        rawError,
        stderrTail,
      });
      emitLicenseExpired({
        message: "A tua licença expirou ou não foi autorizada pelo servidor.",
        reason: "LICENSE_EXPIRED",
      });
    } else {
      setErrorInfo({
        code: exitCode,
        category: "generic",
        badge: "Aviso",
        title: "O Agente Encontrou uma Falha",
        message:
          "Ocorreu uma falha inesperada durante a execução da automação. Tenta reiniciar a sessão.",
        steps: [
          {
            text: "Verifica se o FiveM ainda está ativo e a funcionar normalmente.",
          },
          {
            text: "Clica em ",
            strong: "Tentar Novamente",
            text2: " para reiniciar a sessão.",
          },
        ],
        hint: "Reinicia o agente ou verifica se o FiveM está ativo.",
        rawError,
        stderrTail,
      });
    }

    setSessionState("error");
  }

  // 7. Eventos do Wails (escuta persistente de erros e saída)
  useEffect(() => {
    if (typeof window === "undefined") return;

    let lastError = "";
    let lastStderr = "";
    let userStoppedByQ = false;
    let isTerminatingWithError = false;

    const unbox = (ev: any) => {
      const raw = ev?.data !== undefined ? ev.data : ev;
      return Array.isArray(raw) ? raw[0] : raw;
    };

    try {
      const offBotLog = Events.On("bot:log", (ev: any) => {
        const payload = unbox(ev);
        const line = typeof payload === "string" ? payload : "";
        if (line.includes("Tecla Q premida")) {
          userStoppedByQ = true;
        }

        // Leitura em tempo real do número de ações restantes via OCR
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

        // Deteção de meta atingida
        if (line.includes("[GOAL] Meta atingida:")) {
          const match = line.match(/\[GOAL\] Meta atingida:\s*(.+)/);
          if (match) {
            setGoalReachedMsg(match[1].trim());
          }
        }

        // Se for mensagem de progresso/carregamento, atualizar na interface
        if (line.startsWith("[LOADING]")) {
          const cleanMsg = line.replace(/^\[LOADING\]\s*/, "").trim();
          if (cleanMsg) {
            setStartupMessage(cleanMsg);
          }
          return;
        }

        if (line.includes("[STATUS] PAUSED")) {
          setIsPaused(true);
        } else if (line.includes("[STATUS] RESUMED")) {
          setIsPaused(false);
        }

        // Transição definitiva para running APENAS quando o motor reportar prontidão
        if (
          line.includes("[READY]") ||
          line.includes("[SUCESSO] Agente ativo")
        ) {
          if (watchdogRef.current) {
            clearTimeout(watchdogRef.current);
            watchdogRef.current = null;
          }
          if (startedAtRef.current === null) {
            const now = Date.now();
            startedAtRef.current = now;
            setStartedAt(now);
          }
          setSessionState("running");
        }
      });

      const offBotPause = Events.On("bot:pause", (ev: any) => {
        const payload = unbox(ev);
        setIsPaused(!!payload?.paused);
      });

      const offBotOcr = Events.On("bot:ocr", (ev: any) => {
        const payload = unbox(ev);
        const remaining =
          typeof payload?.remaining === "number"
            ? payload.remaining
            : parseInt(payload?.remaining, 10);
        if (!isNaN(remaining)) {
          setRemainingActions(remaining);
          setInitialActions((prev) => (prev === null ? remaining : prev));
        }
      });

      const offBotErr = Events.On("bot:error", (ev: any) => {
        const payload = unbox(ev);
        const line =
          typeof payload === "string" ? payload : JSON.stringify(payload);
        lastError = line;
        lastStderr += (lastStderr ? "\n" : "") + line;
        if (
          line.includes("[SCREEN_ERROR]") ||
          line.includes("[WINDOW_ERROR]") ||
          line.includes("[LICENSE_ERROR]") ||
          line.includes("[MODEL_ERROR]") ||
          line.includes("ModuleNotFoundError") ||
          line.includes("ImportError")
        ) {
          isTerminatingWithError = true;
          handleExitFailure(line, undefined, lastStderr);
        }
      });

      const offBotExit = Events.On("bot:exit", (ev: any) => {
        setIsPaused(false);
        if (isFailedRef.current) {
          // Se já está em estado de falha/timeout, manter ecrã de erro e não sobrepor com 'stopped'
          return;
        }
        const payload = unbox(ev);
        const ok = !!payload?.ok;
        const code = payload?.code;
        const error = payload?.error || lastError || "";
        const stderrTail = payload?.stderr_tail || lastStderr || "";
        const stoppedByUser = !!payload?.stopped_by_user;
        const isQExit =
          userStoppedByQ ||
          code === 0xc000041d ||
          code === -1073740771 ||
          (typeof error === "string" && error.includes("0xc000041d"));

        const isNormalCleanExit =
          (ok && (code === 0 || code === undefined)) ||
          stoppedByUser ||
          isQExit;

        if (isNormalCleanExit && !isTerminatingWithError) {
          // Encerramento limpo normal (ex: utilizador carregou Q no jogo ou clicou em Parar)
          botRunningRef.current = false;
          sessionActiveRef.current = false;
          const currentElapsed = startedAtRef.current
            ? Date.now() - startedAtRef.current
            : elapsedRef.current;
          setFinalDuration(formatElapsed(currentElapsed));
          setSessionState("stopped");
          void CloseOpenSessionBestEffort();
          void clienteSessaoFecharAberta().catch(() => {});
        } else {
          isTerminatingWithError = true;
          handleExitFailure(error, code, stderrTail);
        }
      });

      return () => {
        offBotLog();
        offBotPause();
        offBotOcr();
        offBotErr();
        offBotExit();
      };
    } catch {
      // Modo preview no browser
    }
  }, []);

  // 8. Watchdog ativo de processo: tolera 3 segundos para recepção do evento nativo bot:exit
  useEffect(() => {
    if (sessionState !== "running") {
      consecutiveNotRunningRef.current = 0;
      return;
    }

    const watchdog = setInterval(async () => {
      try {
        const running = await IsRunning();
        if (!running && botRunningRef.current) {
          consecutiveNotRunningRef.current++;
          if (consecutiveNotRunningRef.current >= 3) {
            // O processo encerrou no backend Go e bot:exit não foi recebido após 3s
            botRunningRef.current = false;
            sessionActiveRef.current = false;
            setFinalDuration(formatElapsed(elapsedRef.current));
            handleExitFailure(
              "O motor de automação encerrou inesperadamente.",
              1,
              "O supervisor do sistema detetou interrupção do processo do agente.",
            );
          }
        } else {
          consecutiveNotRunningRef.current = 0;
        }
      } catch {
        // Modo browser dev
      }
    }, 1000);

    return () => clearInterval(watchdog);
  }, [sessionState]);

  // 8. GARANTIA ABSOLUTA DE PARAGEM: Cleanup ao desmontar a página e ao fechar a janela
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      void StopBot();
      void CloseOpenSessionBestEffort();
      void clienteSessaoFecharAberta().catch(() => {});
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      void StopBot();
      void CloseOpenSessionBestEffort();
      void clienteSessaoFecharAberta().catch(() => {});
    };
  }, []);

  const handleGoBack = async () => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    isFailedRef.current = false;
    try {
      await StopBot();
    } catch (_) {}
    if (botRunningRef.current) {
      await handleStopBot();
    } else {
      void CloseOpenSessionBestEffort();
      void clienteSessaoFecharAberta().catch(() => {});
    }
    router.push("/");
  };

  const handleRestart = async () => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    isFailedRef.current = false;
    try {
      await StopBot();
    } catch (_) {}
    void CloseOpenSessionBestEffort();
    void clienteSessaoFecharAberta().catch(() => {});
    setCountdown(5);
    setStartupMessage("A preparar motor de automação...");
    setErrorInfo(null);
    setGoalReachedMsg(null);
    setRemainingActions(null);
    setInitialActions(null);
    setElapsed(0);
    setStartedAt(null);
    startedAtRef.current = null;
    elapsedRef.current = 0;
    if (targetHwnd > 0) {
      void FocusWindow(targetHwnd);
    }
    const ok = await executePreflight(targetHwnd);
    if (ok) {
      setSessionState("countdown");
    }
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center p-6 min-h-full">
      {/* Barra de Topo: Voltar e Badge normal shadcn com Avatar do Servidor */}
      <div className="w-full max-w-lg flex items-center justify-between mb-8">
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
              <AvatarImage
                src={resolveImageUrl(selectedServer.logo_url)}
                alt={selectedServer.name}
                className="object-cover"
              />
              <AvatarFallback className="bg-secondary text-[7px] font-bold text-foreground">
                {selectedServer.name.substring(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <span className="truncate max-w-[150px] text-foreground">
              {selectedServer.name}
            </span>
          </Badge>
        )}
      </div>

      <div className="w-full max-w-lg">
        {/* ESTADO 1: INICIALIZAÇÃO E PRÉ-VERIFICAÇÃO */}
        {(sessionState === "initializing" || sessionState === "preflight") && (
          <Card className="rounded-2xl border border-border bg-card p-12 text-center shadow-xs flex flex-col items-center justify-center gap-4">
            <Loader2 className="size-8 animate-spin text-primary opacity-80" />
            <div className="flex flex-col gap-1">
              <h3 className="text-base font-semibold text-foreground">
                {sessionState === "preflight"
                  ? "A verificar requisitos..."
                  : "A preparar agente..."}
              </h3>
              <p className="text-xs text-muted-foreground">
                {sessionState === "preflight"
                  ? "A verificar janela do jogo e modo de ecrã."
                  : "A carregar configurações de sessão."}
              </p>
            </div>
          </Card>
        )}

        {/* ESTADO 2: CONTAGEM DECRESCENTE (5 segundos para Alt-Tab) */}
        {sessionState === "countdown" && (
          <Card className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs flex flex-col items-center justify-center gap-6">
            <div className="flex items-center justify-center">
              <AnimatedCircularProgressBar
                max={5}
                min={0}
                value={countdown}
                gaugePrimaryColor="hsl(var(--primary))"
                gaugeSecondaryColor="hsl(var(--muted))"
                className="size-24 text-3xl font-bold font-mono text-primary"
              >
                <span>{countdown}</span>
              </AnimatedCircularProgressBar>
            </div>

            <div className="flex flex-col gap-1.5 max-w-sm">
              <h3 className="text-lg font-semibold tracking-tight text-foreground">
                Dá Alt+Tab para o FiveM agora
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Muda para a janela do jogo.
              </p>
              {targetWindowTitle && (
                <div className="flex items-center justify-center gap-1.5 mt-1 text-[11px] text-muted-foreground">
                  <Monitor className="size-3" />
                  <span className="truncate max-w-[250px]">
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
          <Card className="rounded-2xl border border-border bg-card p-12 text-center shadow-xs flex flex-col items-center justify-center gap-4">
            <Loader2 className="size-8 animate-spin text-primary opacity-80" />
            <div className="flex flex-col gap-1.5 max-w-sm">
              <h3 className="text-base font-semibold text-foreground">
                A iniciar agente...
              </h3>
              <p className="text-xs text-muted-foreground animate-pulse leading-relaxed">
                {startupMessage}
              </p>
            </div>
          </Card>
        )}

        {/* ESTADO 3: ATIVO E A CORRER (Design limpo, calmo e direto) */}
        {sessionState === "running" && (
          <Card className="rounded-2xl border border-border bg-card p-8 sm:p-10 shadow-xs">
            <div className="flex flex-col items-center text-center gap-6">
              {/* Título de Estado Humano */}
              <div className="flex flex-col gap-1">
                <h3 className="text-xxl font-bold tracking-tight text-foreground mt-0.5">
                  Agente Ativo
                </h3>
              </div>

              {/* Contador de Tempo e OCR */}
              <div className="flex items-center justify-center gap-6 sm:gap-8 my-1">
                <div className="flex flex-col items-center">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground transition-colors">
                    {isPaused ? "Em Pausa" : "Tempo Decorrido"}
                  </span>
                  <div className="relative flex items-center justify-center mt-1">
                    <span
                      className={cn(
                        "font-mono text-4xl sm:text-5xl font-bold tracking-tight text-foreground tabular-nums transition-opacity duration-200",
                        isPaused && "opacity-30",
                      )}
                    >
                      {formatElapsed(elapsed)}
                    </span>
                    {isPaused && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="p-2.5 sm:p-3 rounded-full bg-background/95 backdrop-blur-sm border border-border shadow-md transition-all duration-200">
                          <Pause className="size-7 sm:size-8 text-foreground fill-foreground" />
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

              {remainingActions !== null && initialActions !== null && initialActions > remainingActions && (
                <span className="text-[11px] font-mono text-muted-foreground -mt-3">
                  {initialActions - remainingActions} ação(ões) recolhida(s)
                </span>
              )}

              {/* Instrução Simples */}
              <p className="text-xs text-muted-foreground">
                {isPaused ? (
                  <span>Jogo em segundo plano • Clica no FiveM para continuar</span>
                ) : (
                  <>
                    Pressiona{" "}
                    <kbd className="font-mono font-bold text-foreground bg-muted px-1.5 py-0.5 rounded border border-border text-[10px]">
                      {emergencyKey}
                    </kbd>{" "}
                    no FiveM para parar a qualquer momento.
                  </>
                )}
              </p>

              {/* Botão de Paragem Proeminente */}
              <Button
                variant="destructive"
                size="lg"
                onClick={handleStopBot}
                className="w-full sm:w-auto h-10 px-7 gap-2 text-xs font-semibold cursor-pointer"
              >
                <Square className="size-3.5 fill-current" />
                <span>Parar Agente</span>
              </Button>
            </div>
          </Card>
        )}

        {/* ESTADO 4: SESSÃO TERMINADA NORMALMENTE */}
        {sessionState === "stopped" && (
          <Card className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs flex flex-col items-center justify-center gap-6">
            <div className="flex flex-col gap-1.5 items-center">
              <h3 className="text-xl font-bold text-foreground">
                Sessão Concluída
              </h3>
              {goalReachedMsg ? (
                <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 font-mono text-[11px] px-2.5 py-0.5">
                  Meta: {goalReachedMsg}
                </Badge>
              ) : (
                <p className="text-xs text-muted-foreground">
                  O trabalho foi interrompido com sucesso.
                </p>
              )}
            </div>

            {/* Duração e Ações Concluídas */}
            <div className="flex items-center justify-center gap-6 sm:gap-8">
              <div className="flex flex-col items-center justify-center">
                <span className="text-[11px] uppercase font-medium text-muted-foreground">
                  Duração Total
                </span>
                <span className="font-mono text-3xl sm:text-4xl font-bold text-foreground tabular-nums mt-1">
                  {finalDuration}
                </span>
              </div>

              {remainingActions !== null && initialActions !== null && initialActions > remainingActions && (
                <>
                  <div className="h-8 w-px bg-border/60" />
                  <div className="flex flex-col items-center justify-center">
                    <span className="text-[11px] uppercase font-medium text-muted-foreground">
                      Ações Realizadas
                    </span>
                    <span className="font-mono text-3xl sm:text-4xl font-bold text-foreground tabular-nums mt-1">
                      {initialActions - remainingActions}
                    </span>
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto mt-2">
              <Button
                size="default"
                onClick={handleRestart}
                className="w-full sm:w-auto text-xs h-10 px-5 gap-2 font-semibold"
              >
                <RotateCcw className="size-3.5" />
                <span>Reiniciar</span>
              </Button>
            </div>
          </Card>
        )}

        {/* ESTADO 5: CARTÃO DE ERRO */}
        {sessionState === "error" && errorInfo && (
          <Card className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-xs flex flex-col items-center text-center gap-6 animate-in fade-in zoom-in-95 duration-200">
            {/* Título & Explicação */}
            <div className="flex flex-col gap-1.5 max-w-md">
              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                {errorInfo.title}
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {errorInfo.message}
              </p>
            </div>

            {/* Caixa de Passos Práticos para Resolução */}
            {errorInfo.steps && errorInfo.steps.length > 0 && (
              <div className="w-full rounded-xl border border-border/70 bg-muted/40 p-4 text-left space-y-2.5 shadow-2xs">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-foreground/80">
                  Como Resolver
                </div>
                <ol className="space-y-2 text-xs text-muted-foreground">
                  {errorInfo.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted border border-border text-[11px] font-semibold text-foreground leading-none text-center tabular-nums select-none mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">
                        {step.kbd && (
                          <kbd className="inline-block font-mono font-bold text-foreground bg-background px-1.5 py-0.5 rounded border border-border text-[10px] mr-1.5 shadow-2xs">
                            {step.kbd}
                          </kbd>
                        )}
                        {step.text}
                        {step.strong && (
                          <strong className="font-semibold text-foreground">
                            {step.strong}
                          </strong>
                        )}
                        {step.text2}
                        {step.strong2 && (
                          <strong className="font-semibold text-foreground">
                            {step.strong2}
                          </strong>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {/* Botões de Ação */}
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto mt-1">
              <Button
                variant="outline"
                size="default"
                onClick={handleGoBack}
                className="w-full sm:w-auto text-xs h-10 px-5 gap-2 cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                <span>Voltar</span>
              </Button>

              <Button
                size="default"
                onClick={handleRestart}
                className="w-full sm:w-auto text-xs h-10 px-6 font-semibold gap-2 cursor-pointer"
              >
                <RotateCcw className="size-3.5" />
                <span>Tentar Novamente</span>
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
