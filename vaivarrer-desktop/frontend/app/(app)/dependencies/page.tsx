"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  Loader2,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

import { InstallInterception, DownloadDependency } from "@/wailsjs/go/deps/Service";
import { EventsOff, EventsOn } from "@/wailsjs/runtime/runtime";
import { GetStatus } from "@/wailsjs/go/deps/Service";

export default function DependenciesPage() {
  const [status, setStatus] = useState<null | {
    interceptionInstalled: "yes" | "no" | "unknown";
    checkerReady: bool;
    installerReady: bool;
  }>(null);

  const [loading, setLoading] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const endRef = useRef<HTMLDivElement | null>(null);

  const readiness = useMemo(() => {
    const checkerOk = !!status?.checkerReady;
    const installerOk = !!status?.installerReady;
    const interceptionOk = status?.interceptionInstalled === "yes";
    const score = [checkerOk, installerOk, interceptionOk].filter(
      Boolean,
    ).length;
    return { checkerOk, installerOk, interceptionOk, score, total: 3 };
  }, [status]);

  async function refresh() {
    setLoading(true);
    try {
      let s = await GetStatus();
      
      // Auto download checker if missing
      if (!s.checkerReady) {
        await DownloadDependency("check-interception.exe");
        s = await GetStatus();
      }

      setStatus(s);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [logs.length]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.runtime) return;

    const offLog = EventsOn("deps:log", (payload: any) => {
      const line =
        typeof payload === "string" ? payload : JSON.stringify(payload);
      setLogs((prev) => [...prev, line.trimEnd()]);
    });
    const offDone = EventsOn("deps:done", (payload: any) => {
      setInstalling(false);
      toast(payload?.ok ? "Instalação concluída" : "Instalação terminada", {
        description: payload?.ok
          ? "Reinicia o computador antes de iniciar o bot."
          : "Se falhou, executa novamente como administrador.",
      });
      void refresh();
    });
    return () => {
      EventsOff("deps:log", "deps:done");
      void offLog;
      void offDone;
    };
  }, []);

  async function installInterception() {
    setLogs((prev) => (prev.length ? prev : ["[LOGS]"]));
    setInstalling(true);
    try {
      await InstallInterception();
    } catch (e: any) {
      setInstalling(false);
      toast("Falha ao iniciar instalador", {
        description: e?.message ?? String(e),
      });
    }
  }

  return (
    <div className="flex flex-col gap-8 px-6 py-8">
      <PageHeader
        title="Dependências"
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 bg-transparent"
              onClick={refresh}
            >
              <RefreshCw className="h-4 w-4" />
              Verificar
            </Button>
            {!readiness.interceptionOk && (
              <Button
                size="sm"
                className="gap-2"
                onClick={installInterception}
                disabled={installing}
              >
                {installing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Instalar Interception
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-6">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-4 py-20 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            <p className="text-sm text-muted-foreground">A carregar estado das dependências...</p>
          </div>
        ) : readiness.interceptionOk ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="text-lg font-medium tracking-tight">Tudo pronto</p>
            <p className="text-sm text-muted-foreground">
              O Driver Interception está instalado e a funcionar corretamente.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
                <TriangleAlert className="h-6 w-6" />
              </div>
              <p className="text-lg font-medium tracking-tight">Falta o Driver Interception</p>
              <p className="text-sm text-muted-foreground max-w-sm">
                O driver necessário para o bot controlar o jogo não foi detetado no seu sistema.
              </p>
            </div>

            {logs.length > 0 && (
              <div className="overflow-hidden rounded-md border border-border bg-secondary/20">
                <ScrollArea className="h-64">
                  <div className="space-y-1 p-4 font-mono text-xs text-muted-foreground">
                    {logs.map((l, i) => (
                      <div key={i} className="whitespace-pre-wrap wrap-break-word">
                        {l}
                      </div>
                    ))}
                    <div ref={endRef} />
                  </div>
                </ScrollArea>
              </div>
            )}

            <div className="flex justify-center">
              <Button
                size="lg"
                className="gap-2 w-full sm:w-auto"
                onClick={installInterception}
                disabled={installing}
              >
                {installing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Instalar Driver Interception
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SummaryStat({
  label,
  value,
  hint,
  ok,
}: {
  label: string;
  value: string;
  hint: string;
  ok?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 bg-card p-5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={
          ok
            ? "text-2xl font-semibold tracking-tight tabular-nums text-foreground"
            : "text-2xl font-semibold tracking-tight tabular-nums text-destructive"
        }
      >
        {value}
      </span>
      <span className="font-mono text-[11px] text-muted-foreground">
        {hint}
      </span>
    </div>
  );
}

function SummaryStatSkeleton({
  label,
  hint,
}: {
  label: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col gap-3 bg-card p-5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Skeleton className="h-8 w-20 rounded-md" />
      <Skeleton className="h-3 w-36 rounded-md" />
      <span className="font-mono text-[11px] text-muted-foreground">
        {hint}
      </span>
    </div>
  );
}
