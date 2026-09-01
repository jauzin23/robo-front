"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  Loader2,
  Play,
  Square,
  TriangleAlert,
  ChevronsUpDown,
  Monitor,
  Sparkles,
  Info,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  clienteSessaoIniciar,
  getClientLicenseKey,
  getClientAccessToken,
  refreshClientAccessToken,
  getDesktopInstallationId,
  getModels,
  type ServerInfo,
  API_URL,
  resolveImageUrl,
} from "@/lib/api";
import { CloseOpenSessionBestEffort } from "@/wailsjs/go/auth/Service";
import { Start as StartBot, Stop as StopBot } from "@/wailsjs/go/bot/Service";
import { CheckStatus } from "@/wailsjs/go/updater/Service";
import { GetConfig, SetSelectedServer } from "@/wailsjs/go/config/Service";
import { EventsOff, EventsOn } from "@/wailsjs/runtime/runtime";

function formatElapsed(ms: number) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function StartControl() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<0 | 1>(0);

  const [botRunning, setBotRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverStatuses, setServerStatuses] = useState<Record<string, string>>({});
  const [loadingServers, setLoadingServers] = useState(true);
  const [comboOpen, setComboOpen] = useState(false);

  // Erro estruturado do bot para feedback visual enriquecido
  const [lastBotError, setLastBotError] = useState<{
    type: "screen" | "window" | "license" | "generic";
    title: string;
    message: string;
    details?: string;
  } | null>(null);

  const [botLogs, setBotLogs] = useState<
    { level: "log" | "error"; line: string }[]
  >([]);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId),
    [servers, selectedServerId]
  );

  const steps = useMemo(
    () => [
      { key: 0 as const, label: "Orientações" },
      { key: 1 as const, label: "A correr" },
    ],
    []
  );

  useEffect(() => {
    setLoadingServers(true);
    Promise.all([GetConfig(), getModels()])
      .then(async ([cfg, srvs]) => {
        setServers(srvs);

        const statuses: Record<string, string> = {};
        await Promise.all(
          srvs.map(async (s) => {
            statuses[s.id] = await CheckStatus(s.id, s.latest_bot?.version ?? "");
          })
        );
        setServerStatuses(statuses);
        setSelectedServerId(cfg.selectedServerId || null);
      })
      .catch(() => {})
      .finally(() => setLoadingServers(false));
  }, []);

  useEffect(() => {
    if (!botRunning || startedAt === null) return;
    const id = setInterval(() => {
      setElapsed(Date.now() - startedAt);
    }, 250);
    return () => clearInterval(id);
  }, [botRunning, startedAt]);

  useEffect(() => {
    if (!open) return;
    if (typeof window === "undefined" || !window.runtime) return;

    const offBotLog = EventsOn("bot:log", (payload: any) => {
      const line = typeof payload === "string" ? payload : JSON.stringify(payload);
      setBotLogs((prev) => [...prev, { level: "log", line }]);
    });

    const offBotErr = EventsOn("bot:error", (payload: any) => {
      const line = typeof payload === "string" ? payload : JSON.stringify(payload);
      setBotLogs((prev) => [...prev, { level: "error", line }]);

      // Detetar erros estruturados vindos do executável
      if (line.includes("[SCREEN_ERROR]")) {
        setLastBotError({
          type: "screen",
          title: "Configuração do FiveM Incorreta",
          message: "O jogo precisa de estar em Ecrã Inteiro Exclusivo para o anti-cheat não bloquear o rato.",
          details: "Vai a ESC -> Definições -> Gráficos -> Tipo de Ecrã -> Seleciona 'Ecrã Inteiro' (Exclusive Fullscreen).",
        });
      } else if (line.includes("[WINDOW_ERROR]")) {
        setLastBotError({
          type: "window",
          title: "Janela do FiveM Não Encontrada",
          message: "Abre o FiveM e entra no servidor antes de iniciar o agente.",
        });
      } else if (line.includes("[LICENSE_ERROR]")) {
        setLastBotError({
          type: "license",
          title: "Validação de Licença Rejeitada",
          message: line.replace(/\[.*?\]\s*/g, ""),
        });
      }
    });

    const offBotExit = EventsOn("bot:exit", async (payload: any) => {
      setBotRunning(false);
      setStartedAt(null);
      setElapsed(0);
      try {
        await CloseOpenSessionBestEffort();
      } catch (e) {
        console.error("Failed to close session:", e);
      }

      const ok = !!payload?.ok;
      const code = payload?.code;

      if (!ok) {
        if (code === 10) {
          setLastBotError({
            type: "screen",
            title: "FiveM não está em Ecrã Inteiro",
            message: "Altera o modo de ecrã para 'Ecrã Inteiro' nas definições de gráficos do FiveM.",
            details: "ESC -> Definições -> Gráficos -> Tipo de Ecrã -> 'Ecrã Inteiro'.",
          });
        } else if (code === 6) {
          setLastBotError({
            type: "window",
            title: "Janela do Jogo Não Detetada",
            message: "Certifica-te de que o FiveM está aberto e visível no ecrã.",
          });
        } else if (!lastBotError) {
          setLastBotError({
            type: "generic",
            title: "O Bot Encerrou com Erro",
            message: payload?.error || "Ocorreu um problema durante a execução.",
          });
        }
      }

      toast(ok ? "Bot terminou com sucesso" : "Bot terminou com aviso", {
        description: ok ? undefined : payload?.error,
      });
    });

    return () => {
      EventsOff("bot:log", "bot:error", "bot:exit");
      void offBotLog;
      void offBotErr;
      void offBotExit;
    };
  }, [open, lastBotError]);

  useEffect(() => {
    return () => {
      if (botRunning) {
        StopBot().catch(() => {});
        CloseOpenSessionBestEffort().catch(() => {});
      }
    };
  }, [botRunning]);

  useEffect(() => {
    if (!open) return;
    logsEndRef.current?.scrollIntoView({ block: "end" });
  }, [open, botLogs.length]);

  async function handleStartBot() {
    setBotLogs([]);
    setLastBotError(null);
    try {
      const licenseKey = await getClientLicenseKey();
      if (!licenseKey) {
        toast.error("Sem chave local. Inicia sessão novamente.");
        return;
      }
      let accessToken = getClientAccessToken();
      if (!accessToken) {
        accessToken = await refreshClientAccessToken().catch(() => "");
      }
      await StartBot(licenseKey, API_URL, accessToken);
      const hwid = await getDesktopInstallationId();
      await clienteSessaoIniciar({
        hwid: hwid,
        servidor: selectedServer?.name,
      });
      setBotRunning(true);
      setStartedAt(Date.now());
      setElapsed(0);
      setStep(1);
      toast.success("Bot iniciado", { description: "Foca a janela do FiveM." });
    } catch (e: any) {
      if (botRunning) {
        void CloseOpenSessionBestEffort();
      }
      toast.error("Não foi possível iniciar o bot", {
        description: e?.message ?? String(e),
      });
    }
  }

  async function handleStopBot() {
    try {
      await StopBot();
    } catch {
      // ignore
    } finally {
      try {
        await CloseOpenSessionBestEffort();
      } catch (e) {
        console.error("Failed to close session:", e);
      }
      setBotRunning(false);
      setStartedAt(null);
      setElapsed(0);
    }
  }

  return (
    <>
      <Card className="overflow-hidden border-border/50 bg-secondary/10 shadow-sm transition-all hover:shadow-md">
        <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-primary/10 bg-primary/5 text-primary shadow-inner">
              <Bot className="size-6" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold tracking-tight">Agente de Automação</h3>
                {botRunning ? (
                  <Badge
                    variant="default"
                    className="shrink-0 font-mono text-[10px] uppercase tracking-wider transition-colors border-transparent bg-emerald-500 text-white hover:bg-emerald-600"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="size-1.5 animate-pulse rounded-full bg-white" />
                      A Correr ({formatElapsed(elapsed)})
                    </span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="font-mono text-[10px] uppercase tracking-wider">
                    Pronto
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {botRunning
                  ? "Pressiona Q no jogo ou no botão abaixo para parar a qualquer momento."
                  : "Modo 100% nativo SendInput ativo e calibrado."}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-4">
            {!botRunning && (
              <Popover open={comboOpen} onOpenChange={setComboOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={comboOpen}
                    className="w-[240px] justify-between bg-background/50 backdrop-blur-sm transition-all hover:bg-background/80"
                  >
                    {selectedServer ? (
                      <div className="flex items-center gap-2 overflow-hidden">
                        <div className="relative size-5 shrink-0 overflow-hidden rounded-md border border-border/50">
                          {selectedServer.logo_url ? (
                            <img
                              src={resolveImageUrl(selectedServer.logo_url)}
                              alt=""
                              className="size-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                                (e.target as HTMLImageElement).parentElement!.classList.add(
                                  "bg-secondary",
                                  "flex",
                                  "items-center",
                                  "justify-center"
                                );
                                (e.target as HTMLImageElement).parentElement!.innerHTML = `<span class="text-[8px] font-bold">${selectedServer.name.substring(0, 2).toUpperCase()}</span>`;
                              }}
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center bg-secondary">
                              <span className="text-[8px] font-bold">
                                {selectedServer.name.substring(0, 2).toUpperCase()}
                              </span>
                            </div>
                          )}
                        </div>
                        <span className="truncate">{selectedServer.name}</span>
                      </div>
                    ) : (
                      "Selecionar servidor..."
                    )}
                    <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[240px] p-0" align="end">
                  <Command>
                    <CommandInput placeholder="Procurar servidor..." />
                    <CommandList>
                      <CommandEmpty>Nenhum servidor encontrado.</CommandEmpty>
                      <CommandGroup>
                        {servers.map((server) => {
                          const status = serverStatuses[server.id] || "not_installed";
                          const isReady = status === "ready";

                          return (
                            <CommandItem
                              key={server.id}
                              value={server.name}
                              disabled={!isReady}
                              onSelect={async () => {
                                if (!isReady) return;
                                setSelectedServerId(server.id);
                                await SetSelectedServer(server.id);
                                setComboOpen(false);
                                toast.success(`Servidor ${server.name} selecionado`);
                              }}
                              className={cn(
                                "flex items-center gap-2",
                                !isReady && "opacity-50 cursor-not-allowed"
                              )}
                            >
                              <div className="relative size-6 shrink-0 overflow-hidden rounded-md border border-border/50">
                                {server.logo_url ? (
                                  <img
                                    src={resolveImageUrl(server.logo_url)}
                                    alt=""
                                    className="size-full object-cover"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = "none";
                                      (e.target as HTMLImageElement).parentElement!.classList.add(
                                        "bg-secondary",
                                        "flex",
                                        "items-center",
                                        "justify-center"
                                      );
                                      (e.target as HTMLImageElement).parentElement!.innerHTML = `<span class="text-[10px] font-bold">${server.name.substring(0, 2).toUpperCase()}</span>`;
                                    }}
                                  />
                                ) : (
                                  <div className="flex size-full items-center justify-center bg-secondary">
                                    <span className="text-[10px] font-bold">
                                      {server.name.substring(0, 2).toUpperCase()}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-1 items-center justify-between">
                                <div className="flex flex-col">
                                  <span className="truncate">{server.name}</span>
                                  {!isReady && (
                                    <span className="text-[10px] text-destructive">
                                      {status === "outdated" ? "Desatualizado" : "Não Instalado"}
                                    </span>
                                  )}
                                </div>
                                <Check
                                  className={cn(
                                    "size-4",
                                    selectedServerId === server.id ? "opacity-100" : "opacity-0"
                                  )}
                                />
                              </div>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            )}

            {!botRunning ? (
              <div className="relative group">
                <Button
                  onClick={() => {
                    setLastBotError(null);
                    setOpen(true);
                  }}
                  disabled={!selectedServerId || serverStatuses[selectedServerId!] !== "ready"}
                  className="w-full gap-2 shadow-sm transition-all hover:shadow sm:w-auto"
                >
                  <Play className="size-4 fill-current" />
                  Iniciar Agente
                </Button>
                {(!selectedServerId || serverStatuses[selectedServerId!] !== "ready") && (
                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block w-48 p-2 bg-popover text-popover-foreground text-[10px] rounded border shadow-lg text-center z-50">
                    {!selectedServerId
                      ? "Selecione um servidor primeiro"
                      : "Descarregue o bot na aba Servidores primeiro"}
                  </div>
                )}
              </div>
            ) : (
              <Button
                variant="destructive"
                onClick={handleStopBot}
                className="w-full gap-2 shadow-sm transition-all hover:shadow sm:w-auto"
              >
                <Square className="size-4 fill-current" />
                Parar Agente
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Dialog
        open={open}
        onOpenChange={async (next) => {
          if (!next) {
            await handleStopBot();
            setStep(0);
            setBotLogs([]);
            setLastBotError(null);
          }
          setOpen(next);
        }}
      >
        <DialogContent className="w-[min(96vw,56rem)] max-h-[90vh] overflow-hidden p-0">
          <Tabs
            value={String(step)}
            className="flex h-full max-h-[90vh] min-w-0 flex-col overflow-x-hidden"
          >
            <div className="flex min-w-0 items-start justify-between gap-4 border-b border-border px-6 py-5">
              <DialogHeader className="min-w-0 flex flex-col gap-2 text-left">
                <DialogTitle className="text-base font-semibold">
                  Iniciar Agente de Automação
                </DialogTitle>
                <DialogDescription className="max-w-2xl text-sm text-muted-foreground">
                  Confirma os detalhes do jogo antes de iniciar.
                </DialogDescription>
                <TabsList className="mt-1 h-auto w-full flex-wrap justify-start gap-2 bg-transparent p-0">
                  {steps.map((s) => (
                    <TabsTrigger
                      key={s.key}
                      value={String(s.key)}
                      className="h-9 flex-none rounded-full border border-border bg-background px-3 text-xs uppercase tracking-wider data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={
                            step > s.key
                              ? "flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground"
                              : step === s.key
                                ? "flex size-4 items-center justify-center rounded-full border border-current text-[10px]"
                                : "flex size-4 items-center justify-center rounded-full border border-border text-[10px] text-muted-foreground"
                          }
                        >
                          {step > s.key ? <Check className="size-3" /> : s.key + 1}
                        </span>
                        <span>{s.label}</span>
                      </span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </DialogHeader>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
              {/* PASSO 0: ORIENTAÇÕES & PRÉ-REQUISITOS */}
              <TabsContent value="0" className="m-0 h-full min-w-0 overflow-y-auto px-6 py-6">
                <div className="flex min-w-0 flex-col gap-6">
                  {lastBotError && (
                    <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
                      <TriangleAlert className="size-5" />
                      <AlertTitle className="text-sm font-semibold">{lastBotError.title}</AlertTitle>
                      <AlertDescription className="mt-1 flex flex-col gap-1 text-xs">
                        <span>{lastBotError.message}</span>
                        {lastBotError.details && (
                          <span className="font-mono font-medium text-destructive-foreground/90 mt-1 rounded bg-destructive/15 p-2">
                            {lastBotError.details}
                          </span>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Card className="border-border/60 bg-secondary/5">
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                          <Monitor className="size-4 text-primary" />
                          Ecrã Inteiro Exclusivo
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Obrigatório para funcionamento indetetável.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="text-xs text-muted-foreground">
                        No FiveM, vai a <span className="font-medium text-foreground">ESC &rarr; Definições &rarr; Gráficos</span> e certifica-te de que o Tipo de Ecrã está em <span className="font-medium text-foreground">Ecrã Inteiro</span>.
                      </CardContent>
                    </Card>

                    <Card className="border-border/60 bg-secondary/5">
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                          <Sparkles className="size-4 text-primary" />
                          Modo Plug & Play
                        </CardTitle>
                        <CardDescription className="text-xs">
                          Sem drivers adicionais nem reinícios.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="text-xs text-muted-foreground">
                        Utiliza a injeção nativa de baixo nível Win32 SendInput com modelo neural carregado diretamente em RAM.
                      </CardContent>
                    </Card>
                  </div>

                  <div className="flex flex-col gap-2 rounded-lg border border-border/50 bg-background/60 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Instruções Rápidas:
                    </p>
                    <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground pl-4 list-disc">
                      <li>Mantém a janela do FiveM aberta e visível.</li>
                      <li>Posiciona o personagem no local de início do trabalho de varredor.</li>
                      <li>Logo que o agente iniciar, foca a janela do jogo.</li>
                      <li>Para parar imediatamente com segurança, pressiona a tecla <span className="font-mono font-bold text-foreground">Q</span> no jogo.</li>
                    </ul>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <Button variant="ghost" onClick={() => setOpen(false)}>
                      Cancelar
                    </Button>
                    <Button className="gap-2 cursor-pointer" onClick={handleStartBot}>
                      <Play className="size-4 fill-current" />
                      Começar Agora
                    </Button>
                  </div>
                </div>
              </TabsContent>

              {/* PASSO 1: A CORRER & CONSOLA EM TEMPO REAL */}
              <TabsContent value="1" className="m-0 h-full min-w-0 overflow-y-auto px-6 py-6">
                <div className="flex min-w-0 flex-col gap-6">
                  {lastBotError && !botRunning && (
                    <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
                      <TriangleAlert className="size-5" />
                      <AlertTitle className="text-sm font-semibold">{lastBotError.title}</AlertTitle>
                      <AlertDescription className="mt-1 flex flex-col gap-1 text-xs">
                        <span>{lastBotError.message}</span>
                        {lastBotError.details && (
                          <span className="font-mono font-medium text-destructive-foreground/90 mt-1 rounded bg-destructive/15 p-2">
                            {lastBotError.details}
                          </span>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium">Consola de Monitorização</p>
                      <p className="text-xs text-muted-foreground">
                        {botRunning
                          ? "Agente ativo e a analisar frames em tempo real."
                          : "Agente inativo."}
                      </p>
                    </div>
                    <Badge
                      variant={botRunning ? "default" : "secondary"}
                      className={cn(
                        "font-mono text-[10px] uppercase tracking-wider",
                        botRunning && "bg-emerald-500 hover:bg-emerald-600 text-white"
                      )}
                    >
                      {botRunning ? "a correr" : "parado"}
                    </Badge>
                  </div>

                  <div className="overflow-hidden rounded-lg border border-border bg-black/40 shadow-inner">
                    <ScrollArea className="h-72">
                      <div className="flex flex-col gap-1 p-4 font-mono text-xs">
                        {botLogs.length === 0 ? (
                          <p className="text-muted-foreground">[A aguardar mensagens do agente...]</p>
                        ) : (
                          botLogs.map((l, i) => {
                            const isErr =
                              l.level === "error" ||
                              l.line.includes("[ERRO]") ||
                              l.line.includes("[ERROR]") ||
                              l.line.includes("ERROR");
                            const isSuccess =
                              l.line.includes("[SUCESSO]") || l.line.includes("[OK]");
                            const isInfo = l.line.includes("[INFO]");

                            return (
                              <div
                                key={i}
                                className={cn(
                                  "whitespace-pre-wrap break-all transition-colors",
                                  isErr && "text-rose-400 font-medium",
                                  isSuccess && "text-emerald-400",
                                  isInfo && "text-sky-300",
                                  !isErr && !isSuccess && !isInfo && "text-zinc-300"
                                )}
                              >
                                {l.line}
                              </div>
                            );
                          })
                        )}
                        <div ref={logsEndRef} />
                      </div>
                    </ScrollArea>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-4">
                    <div className="text-xs text-muted-foreground">
                      {botRunning && (
                        <span>Pressiona <span className="font-mono font-bold text-foreground">Q</span> para parar</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {!botRunning ? (
                        <>
                          <Button
                            variant="outline"
                            onClick={() => {
                              setStep(0);
                            }}
                          >
                            Voltar
                          </Button>
                          <Button className="gap-2" onClick={handleStartBot}>
                            <Play className="size-4 fill-current" />
                            Tentar Novamente
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="destructive"
                          className="gap-2 shadow"
                          onClick={handleStopBot}
                        >
                          <Square className="size-4 fill-current" />
                          Parar Agente
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </DialogContent>
      </Dialog>
    </>
  );
}
