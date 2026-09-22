"use client";

import { useEffect, useState } from "react";
import { Events, Application, Window } from "@wailsio/runtime";
import { useUpdaterContext } from "@/components/updater-context";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

let hasInitiallyChecked = false;

function checkInitialReady(): boolean {
  if (hasInitiallyChecked) return true;
  if (typeof window !== "undefined") {
    try {
      if (sessionStorage.getItem("vaivarrer_updater_ready") === "true") {
        hasInitiallyChecked = true;
        return true;
      }
    } catch {}
  }
  return false;
}

export function UpdaterGuard({ children }: { children: React.ReactNode }) {
  const [isReady, setIsReady] = useState(checkInitialReady);
  const [statusText, setStatusText] = useState("A procurar atualizações...");
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [downloaded, setDownloaded] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showSkip, setShowSkip] = useState(false);
  
  const { setReady } = useUpdaterContext();

  useEffect(() => {
    if (isReady) {
      setReady();
      return;
    }

    const markReady = () => {
      hasInitiallyChecked = true;
      try {
        sessionStorage.setItem("vaivarrer_updater_ready", "true");
      } catch {}
      setIsReady(true);
      setReady();
    };

    // Se não estiver dentro do runtime do Wails (ex: desenvolvimento web puro), avança de imediato
    const isWails = typeof window !== "undefined" && !!((window as any).wails || (window as any)._wails);
    if (!isWails) {
      markReady();
      return;
    }

    // Watchdog de segurança: se após 4 segundos não começou nenhum download, mostra opção de skip;
    // se após 8 segundos continuar sem download, avança automaticamente
    const skipTimer = setTimeout(() => {
      setShowSkip(true);
    }, 4000);

    const autoProceedTimer = setTimeout(() => {
      markReady();
    }, 8000);

    try {
      // Quando a verificação/atualização termina, o Go backend emite "app:updater:ready"
      const unsubReady = Events.On("app:updater:ready", () => {
        clearTimeout(skipTimer);
        clearTimeout(autoProceedTimer);
        markReady();
      });

      // Handshake: notificar Go que o frontend montou o listener
      Events.Emit("app:frontend:ready");

      // Atualização iniciada
      const unsubStarted = Events.On("app:update:started", (ev: any) => {
        clearTimeout(skipTimer);
        clearTimeout(autoProceedTimer);
        setShowSkip(false);
        const data = ev?.data ?? ev;
        setIsDownloading(true);
        setStatusText(
          data?.version
            ? `A transferir atualização (${data.version})...`
            : "A transferir atualização..."
        );
      });

      // Progresso do download
      const unsubProgress = Events.On("app:update:progress", (ev: any) => {
        clearTimeout(skipTimer);
        clearTimeout(autoProceedTimer);
        setShowSkip(false);
        const data = ev?.data ?? ev;
        if (data && typeof data.progress === "number") {
          setIsDownloading(true);
          setProgress(data.progress);
          if (typeof data.downloaded === "number") setDownloaded(data.downloaded);
          if (typeof data.total === "number") setTotal(data.total);
          setStatusText(`A transferir atualização (${data.progress}%)...`);
        }
      });

      // A instalar
      const unsubInstalling = Events.On("app:update:installing", () => {
        setIsDownloading(false);
        setStatusText("A reiniciar aplicação...");
      });

      // Erro
      const unsubError = Events.On("app:update:error", (ev: any) => {
        const msg = ev?.data ?? ev;
        setError(typeof msg === "string" ? msg : "Erro ao atualizar");
      });

      return () => {
        clearTimeout(skipTimer);
        clearTimeout(autoProceedTimer);
        unsubReady();
        unsubStarted();
        unsubProgress();
        unsubInstalling();
        unsubError();
      };
    } catch {
      // Browser preview mode
      markReady();
    }
  }, [isReady, setReady]);

  // Se a aplicação está pronta, renderiza o layout principal
  if (isReady) {
    return <>{children}</>;
  }

  // Splash de arranque limpo, minimalista (estilo Discord) — sem elementos pesados nem IA slop
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center bg-[#111214] text-zinc-200 select-none overflow-hidden">
      {/* Conteúdo central */}
      <div className="flex flex-col items-center gap-4 px-6 text-center max-w-[280px]">
        <img
          src="/app-logo.png"
          alt="VaiVarrer"
          className="size-16 object-contain pointer-events-none drop-shadow-sm"
        />

        <div className="flex flex-col items-center gap-1">
          <h1 className="text-sm font-semibold tracking-tight text-zinc-100">
            VaiVarrer
          </h1>
          <p className="text-xs text-zinc-400">{statusText}</p>
        </div>

        {/* Barra de progresso visível apenas durante transferência */}
        {isDownloading && (
          <div className="w-full flex flex-col gap-1.5 pt-1">
            <div className="w-full h-1 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-200 rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono">
              <span>
                {total > 0
                  ? `${formatBytes(downloaded)} / ${formatBytes(total)}`
                  : "A transferir..."}
              </span>
              <span>{progress}%</span>
            </div>
          </div>
        )}

        {error && <p className="text-[11px] text-red-400 mt-1">{error}</p>}

        {showSkip && !isDownloading && (
          <button
            type="button"
            onClick={() => {
              hasInitiallyChecked = true;
              try {
                sessionStorage.setItem("vaivarrer_updater_ready", "true");
              } catch {}
              setIsReady(true);
              setReady();
            }}
            className="mt-2 text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors underline underline-offset-4 cursor-pointer"
          >
            Continuar para a aplicação
          </button>
        )}
      </div>
    </div>
  );
}

