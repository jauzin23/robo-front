"use client";

import { useEffect, useState } from "react";
import { RefreshCw, AlertCircle } from "lucide-react";
import { API_URL, getClientAccessToken } from "@/lib/api";
import {
  CheckForAppUpdate,
  DownloadAppUpdate,
  GetAppVersion,
  InstallAppUpdate,
} from "@/wailsjs/go/updater/Service";
import { EventsOn, EventsOff } from "@/wailsjs/runtime/runtime";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function UpdaterGuard({ children }: { children: React.ReactNode }) {
  const [updating, setUpdating] = useState(false);
  const [currentVersion, setCurrentVersion] = useState("v1.0.0");
  const [latestVersion, setLatestVersion] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    if (
      typeof window === "undefined" ||
      !(window as any).runtime ||
      !(window as any).go?.updater?.Service
    ) {
      return;
    }

    async function checkForUpdates() {
      try {
        const localVersion = await GetAppVersion().catch(() => "v1.0.0");
        if (!isMounted) return;
        setCurrentVersion(localVersion || "v1.0.0");

        const token = getClientAccessToken();
        const info = await CheckForAppUpdate(API_URL, token, localVersion || "v1.0.0");

        if (!isMounted) return;

        // Verificar se info tem versão e é diferente da atual
        if (info && info.version && info.version !== localVersion) {
          const hasExe = (info.assets ?? []).some(
            (a) => a.name && a.name.toLowerCase().endsWith(".exe")
          );

          if (hasExe) {
            setUpdating(true);
            setLatestVersion(info.version);

            // Escutar progresso de download
            if ((window as any).runtime?.EventsOn) {
              EventsOn("app:update:progress", (data: any) => {
                if (!isMounted) return;
                if (data && typeof data.progress === "number") {
                  setProgress(data.progress);
                }
              });
            }

            // Descarregar
            const destPath = await DownloadAppUpdate(API_URL, token, info);

            // Instalar e reiniciar
            if (destPath) {
              await InstallAppUpdate(destPath);
            }
            return;
          }
        }
      } catch (err: any) {
        console.warn("Verificação de atualizações ignorada:", err);
      }
    }

    void checkForUpdates();

    return () => {
      isMounted = false;
      if (typeof window !== "undefined" && (window as any).runtime?.EventsOff) {
        EventsOff("app:update:progress");
      }
    };
  }, []);

  if (updating) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background p-4 select-none">
        <Card className="w-full max-w-md border-border bg-card shadow-lg">
          <CardHeader className="text-center pb-4">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 border border-primary/20">
              <RefreshCw className="h-6 w-6 text-primary animate-spin" />
            </div>
            <div className="flex items-center justify-center gap-2 mb-1">
              <CardTitle className="text-lg font-bold tracking-tight">
                A Atualizar o VaiVarrer
              </CardTitle>
              <Badge variant="secondary" className="font-mono text-xs">
                {latestVersion}
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Uma nova versão foi detetada. A descarregar e a aplicar automaticamente...
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-mono text-muted-foreground">
                <span>Transferência</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} className="h-2" />
            </div>

            <p className="text-center text-[11px] text-muted-foreground font-mono">
              A aplicação será reiniciada assim que a transferência for concluída.
            </p>

            {error && (
              <div className="flex items-center gap-2 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setUpdating(false)}
              >
                Ignorar e continuar para a app
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
