"use client";

import { useEffect, useState } from "react";
import { Download, AlertCircle, Sparkles } from "lucide-react";
import { Events } from "@wailsio/runtime";
import { Progress } from "@/components/ui/progress";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdaterGuard({ children }: { children: React.ReactNode }) {
  const [isPreLaunch, setIsPreLaunch] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [version, setVersion] = useState("");
  const [progress, setProgress] = useState(0);
  const [downloaded, setDownloaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const unsubActive = Events.On("app:updater:active", (ev: any) => {
        const data = ev?.data ?? ev;
        setIsPreLaunch(true);
        setDownloading(true);
        setError(null);
        if (data?.version) setVersion(data.version);
      });

      const unsubStarted = Events.On("app:update:started", (ev: any) => {
        const data = ev?.data ?? ev;
        setDownloading(true);
        setError(null);
        if (data?.version) setVersion(data.version);
      });

      const unsubProgress = Events.On("app:update:progress", (ev: any) => {
        const data = ev?.data ?? ev;
        if (data && typeof data.progress === "number") {
          setDownloading(true);
          setProgress(data.progress);
          if (typeof data.downloaded === "number") setDownloaded(data.downloaded);
          if (typeof data.total === "number") setTotal(data.total);
          if (data.version) setVersion(data.version);
        }
      });

      const unsubInstalling = Events.On("app:update:installing", (ev: any) => {
        const data = ev?.data ?? ev;
        setInstalling(true);
        setProgress(100);
        if (data?.version) setVersion(data.version);
      });

      const unsubError = Events.On("app:update:error", (ev: any) => {
        const msg = ev?.data ?? ev;
        setError(typeof msg === "string" ? msg : "Erro ao descarregar atualização");
        setTimeout(() => {
          if (!isPreLaunch) {
            setDownloading(false);
          }
          setError(null);
        }, 6000);
      });

      return () => {
        unsubActive();
        unsubStarted();
        unsubProgress();
        unsubInstalling();
        unsubError();
      };
    } catch {
      // Browser preview mode
    }
  }, [isPreLaunch]);

  // Se o utilizador aceitou atualizar antes do arranque, renderizar a mini-janela dedicada
  if (isPreLaunch) {
    return (
      <div
        className="relative flex h-screen w-screen flex-col justify-between overflow-hidden bg-background p-5 text-foreground select-none border border-border/60"
        style={{ "--wails-draggable": "drag" } as any}
      >
        {/* Glow de fundo */}
        <div className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-primary/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-10 size-36 rounded-full bg-primary/10 blur-3xl" />

        {/* Topo: Marca e Versão */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/app-logo.png"
              alt="VaiVarrer"
              className="size-7 object-contain drop-shadow-md"
            />
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-foreground">
                VaiVarrer
              </span>
              {version && (
                <span className="rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                  {version}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground font-medium">
            <span className="relative flex size-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-75"></span>
              <span className="relative inline-flex size-2 rounded-full bg-primary"></span>
            </span>
            <span>Atualizador</span>
          </div>
        </div>

        {/* Centro: Progresso */}
        <div className="flex flex-col gap-2.5 my-auto">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-foreground">
              {installing ? (
                <Sparkles className="size-3.5 text-primary animate-pulse" />
              ) : (
                <Download className="size-3.5 text-primary animate-bounce" />
              )}
              {installing
                ? "A aplicar atualização..."
                : `A descarregar ${version || "atualização"}...`}
            </span>
            <span className="font-mono text-xs font-semibold text-primary">
              {progress}%
            </span>
          </div>

          <Progress value={progress} className="h-2 rounded-full bg-secondary" />

          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {installing
                ? "A reiniciar automaticamente..."
                : total > 0
                  ? `${formatBytes(downloaded)} de ${formatBytes(total)}`
                  : "A transferir ficheiros..."}
            </span>
            <span>{installing ? "Concluído" : `${progress}%`}</span>
          </div>

          {error && (
            <p className="flex items-center gap-1.5 text-[11px] text-destructive mt-1">
              <AlertCircle className="size-3.5 shrink-0" /> {error}
            </p>
          )}
        </div>

        {/* Rodapé informativo */}
        <div className="text-center text-[10px] text-muted-foreground border-t border-border/40 pt-2">
          A atualização será aplicada instantaneamente e a aplicação reiniciará.
        </div>
      </div>
    );
  }

  // Modo normal: renderiza o conteúdo principal e floating toast caso uma atualização seja disparada internamente
  return (
    <>
      {children}
      {downloading && (
        <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2 rounded-xl border border-border bg-card/95 p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-foreground">
              <Download className="size-3.5 text-primary animate-pulse" />
              {installing ? "A instalar..." : `A descarregar ${version || "atualização"}...`}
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
              {installing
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
