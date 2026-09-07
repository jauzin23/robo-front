"use client";

import { useEffect, useState } from "react";
import { Download, AlertCircle } from "lucide-react";
import { EventsOn, EventsOff } from "@/wailsjs/runtime/runtime";
import { Progress } from "@/components/ui/progress";

export function UpdaterGuard({ children }: { children: React.ReactNode }) {
  const [downloading, setDownloading] = useState(false);
  const [version, setVersion] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !(window as any).runtime?.EventsOn) {
      return;
    }

    EventsOn("app:update:started", (data: any) => {
      setDownloading(true);
      setError(null);
      if (data?.version) setVersion(data.version);
    });

    EventsOn("app:update:progress", (data: any) => {
      if (data && typeof data.progress === "number") {
        setDownloading(true);
        setProgress(data.progress);
        if (data.version) setVersion(data.version);
      }
    });

    EventsOn("app:update:error", (msg: any) => {
      setError(typeof msg === "string" ? msg : "Erro ao descarregar atualização");
      setTimeout(() => {
        setDownloading(false);
        setError(null);
      }, 6000);
    });

    return () => {
      if (typeof window !== "undefined" && (window as any).runtime?.EventsOff) {
        EventsOff("app:update:started");
        EventsOff("app:update:progress");
        EventsOff("app:update:error");
      }
    };
  }, []);

  return (
    <>
      {children}
      {downloading && (
        <div className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2 rounded-xl border border-border bg-card/95 p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-foreground">
              <Download className="size-3.5 text-primary animate-pulse" />
              A descarregar {version || "atualização"}...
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
              A reiniciar automaticamente após conclusão...
            </p>
          )}
        </div>
      )}
    </>
  );
}
