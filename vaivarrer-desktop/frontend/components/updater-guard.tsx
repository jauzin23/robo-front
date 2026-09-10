"use client";

import { useEffect, useState } from "react";
import { Download, AlertCircle, Sparkles, RefreshCw, X } from "lucide-react";
import { Events } from "@wailsio/runtime";
import { Progress } from "@/components/ui/progress";
import { Button } from "@/components/ui/button";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type UpdaterState =
  | "idle"        // nada ainda
  | "checking"    // a verificar se há update
  | "no-update"   // sem update — janela vai fechar
  | "available"   // update disponível — mostrar botões
  | "downloading" // a descarregar
  | "installing"  // a instalar
  | "error";      // erro

export function UpdaterGuard({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<UpdaterState>("idle");
  const [version, setVersion] = useState("");
  const [currentVersion, setCurrentVersion] = useState("");
  const [progress, setProgress] = useState(0);
  const [downloaded, setDownloaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [isUpdaterWindow, setIsUpdaterWindow] = useState(false);

  useEffect(() => {
    // Detectar se estamos na janela do updater
    try {
      const params = new URLSearchParams(
        typeof window !== "undefined" ? window.location.search : ""
      );
      setIsUpdaterWindow(params.has("updater"));
    } catch {
      setIsUpdaterWindow(false);
    }

    try {
      const unsubChecking = Events.On("app:updater:checking", () => {
        setState("checking");
        setError(null);
      });

      const unsubNoUpdate = Events.On("app:updater:no-update", () => {
        setState("no-update");
      });

      const unsubAvailable = Events.On("app:updater:available", (ev: any) => {
        const data = ev?.data ?? ev;
        setState("available");
        setError(null);
        if (data?.version) setVersion(data.version);
        if (data?.current) setCurrentVersion(data.current);
      });

      const unsubStarted = Events.On("app:update:started", (ev: any) => {
        const data = ev?.data ?? ev;
        setState("downloading");
        setError(null);
        if (data?.version) setVersion(data.version);
      });

      const unsubProgress = Events.On("app:update:progress", (ev: any) => {
        const data = ev?.data ?? ev;
        if (data && typeof data.progress === "number") {
          setState("downloading");
          setProgress(data.progress);
          if (typeof data.downloaded === "number") setDownloaded(data.downloaded);
          if (typeof data.total === "number") setTotal(data.total);
          if (data.version) setVersion(data.version);
        }
      });

      const unsubInstalling = Events.On("app:update:installing", (ev: any) => {
        const data = ev?.data ?? ev;
        setState("installing");
        setProgress(100);
        if (data?.version) setVersion(data.version);
      });

      const unsubError = Events.On("app:update:error", (ev: any) => {
        const msg = ev?.data ?? ev;
        setState("error");
        setError(typeof msg === "string" ? msg : "Erro ao descarregar atualização");
        setTimeout(() => {
          setState("idle");
          setError(null);
        }, 6000);
      });

      return () => {
        unsubChecking();
        unsubNoUpdate();
        unsubAvailable();
        unsubStarted();
        unsubProgress();
        unsubInstalling();
        unsubError();
      };
    } catch {
      // Browser preview mode
    }
  }, []);

  const handleAccept = () => {
    setState("downloading");
    try {
      Events.Emit("user:accept-update");
    } catch {
      // Browser preview
    }
  };

  const handleReject = () => {
    setState("no-update");
    try {
      Events.Emit("user:reject-update");
    } catch {
      // Browser preview
    }
  };

  // Janela principal: renderizar normalmente + toast de progresso se necessário
  if (!isUpdaterWindow) {
    return (
      <>
        {children}
        {(state === "downloading" || state === "installing") && (
          <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2 rounded-xl border border-border bg-card/95 p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 duration-200">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <Download className="size-3.5 text-primary animate-pulse" />
                {state === "installing" ? "A instalar..." : `A descarregar ${version || "atualização"}...`}
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">{progress}%</span>
            </div>
            <Progress value={progress} className="h-1.5" />
            {error ? (
              <p className="flex items-center gap-1 text-[11px] text-destructive">
                <AlertCircle className="size-3 shrink-0" /> {error}
              </p>
            ) : (
              <p className="text-[10px] text-muted-foreground">
                {state === "installing"
                  ? "A reiniciar automaticamente..."
                  : total > 0
                    ? `${formatBytes(downloaded)} / ${formatBytes(total)}`
                    : "A transferir..."}
              </p>
            )}
          </div>
        )}
      </>
    );
  }

  // Janela dedicada do updater — UI tipo Discord, compacta
  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground select-none"
      style={{ "--wails-draggable": "drag" } as any}
    >
      {/* Glow sutil de fundo */}
      <div className="pointer-events-none absolute -top-8 -right-8 size-32 rounded-full bg-primary/12 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-8 -left-8 size-32 rounded-full bg-primary/8 blur-3xl" />

      <div className="relative flex h-full flex-col justify-between p-5">
        {/* Topo: logo + nome + estado */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/app-logo.png"
              alt="VaiVarrer"
              className="size-6 object-contain"
            />
            <span className="text-sm font-bold tracking-tight">VaiVarrer</span>
            {version && (
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                {version}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            {state === "checking" && (
              <>
                <RefreshCw className="size-3 animate-spin" />
                <span>A verificar...</span>
              </>
            )}
            {state === "no-update" && (
              <span className="text-emerald-500">Atualizado</span>
            )}
            {(state === "downloading" || state === "installing") && (
              <>
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-primary" />
                </span>
                <span>A atualizar</span>
              </>
            )}
            {state === "available" && (
              <span className="text-amber-500 font-semibold">Nova versão</span>
            )}
          </div>
        </div>

        {/* Centro: conteúdo dinâmico */}
        <div className="flex flex-col gap-3 my-auto">
          {state === "checking" && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <RefreshCw className="size-4 animate-spin shrink-0 text-primary" />
              <span>A verificar atualizações...</span>
            </div>
          )}

          {state === "available" && (
            <>
              <div className="flex flex-col gap-0.5">
                <p className="text-sm font-semibold text-foreground">
                  Nova versão disponível
                </p>
                {currentVersion && (
                  <p className="text-[11px] text-muted-foreground">
                    {currentVersion}{" "}
                    <span className="mx-0.5 opacity-40">→</span>{" "}
                    <span className="text-primary font-medium">{version}</span>
                  </p>
                )}
              </div>
              <div
                className="flex items-center gap-2"
                style={{ "--wails-draggable": "no-drag" } as any}
              >
                <Button
                  size="sm"
                  className="h-8 gap-1.5 text-xs font-semibold flex-1 cursor-pointer"
                  onClick={handleAccept}
                >
                  <Download className="size-3.5" />
                  Atualizar agora
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-8 gap-1.5 text-xs text-muted-foreground cursor-pointer"
                  onClick={handleReject}
                >
                  <X className="size-3.5" />
                  Ignorar
                </Button>
              </div>
            </>
          )}

          {(state === "downloading" || state === "installing") && (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  {state === "installing" ? (
                    <Sparkles className="size-3.5 text-primary animate-pulse" />
                  ) : (
                    <Download className="size-3.5 text-primary animate-bounce" />
                  )}
                  {state === "installing"
                    ? "A aplicar atualização..."
                    : `A descarregar ${version || "atualização"}...`}
                </span>
                <span className="font-mono text-xs font-semibold text-primary">
                  {progress}%
                </span>
              </div>
              <Progress value={progress} className="h-1.5 rounded-full bg-secondary" />
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>
                  {state === "installing"
                    ? "A reiniciar automaticamente..."
                    : total > 0
                      ? `${formatBytes(downloaded)} de ${formatBytes(total)}`
                      : "A transferir..."}
                </span>
                <span>{state === "installing" ? "Concluído" : `${progress}%`}</span>
              </div>
            </>
          )}

          {state === "error" && error && (
            <p className="flex items-center gap-1.5 text-[11px] text-destructive">
              <AlertCircle className="size-3.5 shrink-0" /> {error}
            </p>
          )}
        </div>

        {/* Rodapé */}
        <div className="text-center text-[10px] text-muted-foreground/60 border-t border-border/30 pt-2">
          {state === "downloading" || state === "installing"
            ? "Não feches esta janela durante a atualização."
            : "VaiVarrer irá arrancar automaticamente."}
        </div>
      </div>
    </div>
  );
}


