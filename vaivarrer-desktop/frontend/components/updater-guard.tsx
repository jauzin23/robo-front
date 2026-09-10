"use client";

import { useEffect, useState } from "react";
import { Events, Application } from "@wailsio/runtime";
import { X } from "lucide-react";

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

  useEffect(() => {
    if (isReady) return;

    const markReady = () => {
      hasInitiallyChecked = true;
      try {
        sessionStorage.setItem("vaivarrer_updater_ready", "true");
      } catch {}
      setIsReady(true);
    };

    // Fallback: se em 2.5s não houver evento (ex: dev no browser), entra na app
    const fallbackTimer = setTimeout(() => {
      markReady();
    }, 2500);

    try {
      // Quando a verificação/atualização termina, o Go backend emite "app:updater:ready"
      const unsubReady = Events.On("app:updater:ready", () => {
        clearTimeout(fallbackTimer);
        markReady();
      });

      // Atualização iniciada
      const unsubStarted = Events.On("app:update:started", (ev: any) => {
        clearTimeout(fallbackTimer);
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
        clearTimeout(fallbackTimer);
        unsubReady();
        unsubStarted();
        unsubProgress();
        unsubInstalling();
        unsubError();
      };
    } catch {
      // Browser preview mode
    }
  }, []);

  const handleClose = () => {
    try {
      Application.Quit();
    } catch {
      // Browser preview
    }
  };

  // Se a aplicação está pronta, renderiza o layout principal
  if (isReady) {
    return <>{children}</>;
  }

  // Splash de arranque limpo, minimalista (estilo Discord) — sem elementos pesados nem IA slop
  return (
    <div
      className="relative flex h-screen w-screen flex-col items-center justify-center bg-[#111214] text-zinc-200 select-none overflow-hidden"
      style={{ "--wails-draggable": "drag" } as any}
    >
      {/* Botão fechar discreto no canto */}
      <div
        className="absolute top-2 right-2"
        style={{ "--wails-draggable": "no-drag" } as any}
      >
        <button
          type="button"
          onClick={handleClose}
          className="inline-flex size-6 items-center justify-center rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/10 transition-colors"
          title="Fechar"
        >
          <X className="size-3.5" />
        </button>
      </div>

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
      </div>
    </div>
  );
}


