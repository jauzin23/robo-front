"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  Download,
  Loader2,
  Play,
  Square,
  TriangleAlert,
  ChevronsUpDown,
  Search,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import {
  clienteSessaoIniciar,
  getClientLicenseKey,
  getDesktopInstallationId,
  getModels,
  type ServerInfo,
  API_URL,
} from "@/lib/api";
import { CloseOpenSessionBestEffort } from "@/wailsjs/go/auth/Service";
import { Start as StartBot, Stop as StopBot } from "@/wailsjs/go/bot/Service";
import { GetStatus, InstallInterception } from "@/wailsjs/go/deps/Service";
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
  const [step, setStep] = useState<0 | 1 | 2>(0);

  const [botRunning, setBotRunning] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverStatuses, setServerStatuses] = useState<Record<string, string>>({});
  const [loadingServers, setLoadingServers] = useState(true);
  const [comboOpen, setComboOpen] = useState(false);

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId),
    [servers, selectedServerId]
  );

  useEffect(() => {
    setLoadingServers(true);
    Promise.all([GetConfig(), getModels()])
      .then(async ([cfg, srvs]) => {
        setServers(srvs);
        
        // Fetch initial statuses
        const statuses: Record<string, string> = {};
        await Promise.all(srvs.map(async (s) => {
          statuses[s.id] = await CheckStatus(s.id, s.latest_bot?.version ?? "");
        }));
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

  const [depsStatus, setDepsStatus] = useState<null | {
    bundleFound: boolean;
    installerPath: string;
    installerExists: boolean;
    interceptionInstalled: "yes" | "no" | "unknown";
  }>(null);
  const [depsInstalling, setDepsInstalling] = useState(false);
  const [depsLogs, setDepsLogs] = useState<string[]>([]);

  const [botLogs, setBotLogs] = useState<
    { level: "log" | "error"; line: string }[]
  >([]);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  const interceptionInstalled = depsStatus?.interceptionInstalled === "yes";
  const canStartFromOrient = true;

  const steps = useMemo(
    () => [
      { key: 0 as const, label: "Dependências" },
      { key: 1 as const, label: "Orientações" },
      { key: 2 as const, label: "A correr" },
    ],
    [],
  );

  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        let status = await GetStatus();
        
        // Auto download checker if missing
        if (!status.checkerReady) {
          await DownloadDependency("check-interception.exe");
          status = await GetStatus();
        }

        setDepsStatus(status);
        setStep(status.interceptionInstalled === "yes" ? 1 : 0);
      } catch {
        setDepsStatus(null);
        setStep(0);
      }
    })();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (typeof window === "undefined" || !window.runtime) return;

    const offDepsLog = EventsOn("deps:log", (payload: any) => {
      const line =
        typeof payload === "string" ? payload : JSON.stringify(payload);
      setDepsLogs((prev) => [...prev, line.trimEnd()]);
    });
    const offDepsDone = EventsOn("deps:done", (payload: any) => {
      setDepsInstalling(false);
      const ok = !!payload?.ok;
      toast(ok ? "Dependências instaladas" : "Instalação terminada", {
        description: ok
          ? "Reinicia o computador antes de continuar."
          : "Se falhou, executa novamente com permissões de administrador.",
      });
      void GetStatus()
        .then((status) => {
          setDepsStatus(status);
          setStep(status.interceptionInstalled === "yes" ? 1 : 0);
        })
        .catch(() => {});
    });

    const offBotLog = EventsOn("bot:log", (payload: any) => {
      const line =
        typeof payload === "string" ? payload : JSON.stringify(payload);
      setBotLogs((prev) => [...prev, { level: "log", line }]);
    });
    const offBotErr = EventsOn("bot:error", (payload: any) => {
      const line =
        typeof payload === "string" ? payload : JSON.stringify(payload);
      setBotLogs((prev) => [...prev, { level: "error", line }]);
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
      toast(ok ? "Bot terminou" : "Bot terminou com erro", {
        description: ok ? undefined : payload?.error,
      });
    });

    return () => {
      EventsOff("deps:log", "deps:done", "bot:log", "bot:error", "bot:exit");
      void offDepsLog;
      void offDepsDone;
      void offBotLog;
      void offBotErr;
      void offBotExit;
    };
  }, [open]);

  // Ensure bot is stopped and session closed if component unmounts while running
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
  }, [open, depsLogs.length, botLogs.length]);

  async function handleInstallDeps() {
    setDepsLogs((prev) => (prev.length ? prev : ["[LOGS]"]));
    setDepsInstalling(true);
    try {
      await InstallInterception();
    } catch (e: any) {
      setDepsInstalling(false);
      toast("Falha ao iniciar instalador", {
        description: e?.message ?? String(e),
      });
    }
  }

  async function handleStartBot() {
    setBotLogs([]);
    try {
      const licenseKey = getClientLicenseKey();
      if (!licenseKey) {
        toast.error("Sem chave local. Inicia sessão novamente.");
        return;
      }
      await StartBot(licenseKey, API_URL);
      const hwid = await getDesktopInstallationId();
      await clienteSessaoIniciar({
        hwid: hwid,
        servidor: selectedServer?.name,
      });
      setBotRunning(true);
      setStartedAt(Date.now());
      setElapsed(0);
      setStep(2);
      toast.success("Bot iniciado", { description: "Foca a janela do jogo." });
    } catch (e: any) {
      if (botRunning) {
        void CloseOpenSessionBestEffort();
      }
      toast("Não foi possível iniciar o bot", {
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
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-primary/10 bg-primary/5 text-primary shadow-inner">
              <Bot className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold tracking-tight">Agente de Automação</h3>
                {botRunning && (
                  <Badge
                    variant="default"
                    className="shrink-0 font-mono text-[10px] uppercase tracking-wider transition-colors border-transparent bg-emerald-500 text-white hover:bg-emerald-600"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                      A Correr
                    </span>
                  </Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                {botRunning
                  ? "Pressione Q no jogo para parar a qualquer momento."
                  : "Pronto para apanhar uns quantos."}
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
                        <div className="relative h-5 w-5 shrink-0 overflow-hidden rounded-md border border-border/50">
                          {selectedServer.logo_url ? (
                            <img 
                              src={selectedServer.logo_url} 
                              alt="" 
                              className="h-full w-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = 'none';
                                (e.target as HTMLImageElement).parentElement!.classList.add('bg-secondary', 'flex', 'items-center', 'justify-center');
                                (e.target as HTMLImageElement).parentElement!.innerHTML = `<span class="text-[8px] font-bold">${selectedServer.name.substring(0, 2).toUpperCase()}</span>`;
                              }}
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-secondary">
                              <span className="text-[8px] font-bold">{selectedServer.name.substring(0, 2).toUpperCase()}</span>
                            </div>
                          )}
                        </div>
                        <span className="truncate">{selectedServer.name}</span>
                      </div>
                    ) : (
                      "Selecionar servidor..."
                    )}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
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
                              <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-md border border-border/50">
                                {server.logo_url ? (
                                  <img 
                                    src={server.logo_url} 
                                    alt="" 
                                    className="h-full w-full object-cover"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = 'none';
                                      (e.target as HTMLImageElement).parentElement!.classList.add('bg-secondary', 'flex', 'items-center', 'justify-center');
                                      (e.target as HTMLImageElement).parentElement!.innerHTML = `<span class="text-[10px] font-bold">${server.name.substring(0, 2).toUpperCase()}</span>`;
                                    }}
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center bg-secondary">
                                    <span className="text-[10px] font-bold">{server.name.substring(0, 2).toUpperCase()}</span>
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
                                    "h-4 w-4",
                                    selectedServerId === server.id
                                      ? "opacity-100"
                                      : "opacity-0"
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
                  onClick={() => setOpen(true)} 
                  disabled={!selectedServerId || serverStatuses[selectedServerId!] !== "ready"}
                  className="w-full gap-2 shadow-sm transition-all hover:shadow sm:w-auto"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Iniciar Agente
                </Button>
                {(!selectedServerId || serverStatuses[selectedServerId!] !== "ready") && (
                  <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block w-48 p-2 bg-popover text-popover-foreground text-[10px] rounded border shadow-lg text-center z-50">
                    {!selectedServerId ? "Selecione um servidor primeiro" : "Descarregue o bot na aba Servidores primeiro"}
                  </div>
                )}
              </div>
            ) : (
              <Button
                variant="destructive"
                onClick={handleStopBot}
                className="w-full gap-2 shadow-sm transition-all hover:shadow sm:w-auto"
              >
                <Square className="h-4 w-4 fill-current" />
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
            setDepsInstalling(false);
            setDepsLogs([]);
            setBotLogs([]);
          }
          setOpen(next);
        }}
      >
        <DialogContent className="w-[min(98vw,88rem)] max-h-[92vh] overflow-hidden p-0">
          <Tabs
            value={String(step)}
            className="flex h-full max-h-[92vh] min-w-0 flex-col overflow-x-hidden"
          >
            <div className="flex min-w-0 items-start justify-between gap-4 border-b border-border px-6 py-5">
              <DialogHeader className="min-w-0 space-y-2 text-left">
                <DialogTitle className="text-base font-semibold">
                  Iniciar sessão do bot
                </DialogTitle>
                <DialogDescription className="max-w-2xl text-sm text-muted-foreground">
                  Siga os passos abaixo para configurar o ambiente.
                </DialogDescription>
                <TabsList className="mt-1 h-auto w-full flex-wrap justify-start gap-2 bg-transparent p-0">
                  {steps.map((s) => (
                    <TabsTrigger
                      key={s.key}
                      value={String(s.key)}
                      disabled={
                        (s.key === 1 && !interceptionInstalled) ||
                        (s.key === 2 &&
                          (!interceptionInstalled || !canStartFromOrient))
                      }
                      className="h-9 flex-none rounded-full border border-border bg-background px-3 text-xs uppercase tracking-wider data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={
                            step > s.key
                              ? "flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground"
                              : step === s.key
                                ? "flex h-4 w-4 items-center justify-center rounded-full border border-current text-[10px]"
                                : "flex h-4 w-4 items-center justify-center rounded-full border border-border text-[10px] text-muted-foreground"
                          }
                        >
                          {step > s.key ? (
                            <Check className="h-3 w-3" />
                          ) : (
                            s.key + 1
                          )}
                        </span>
                        <span>{s.label}</span>
                      </span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </DialogHeader>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-hidden">
              <TabsContent
                value="0"
                className="m-0 h-full min-w-0 overflow-y-auto px-6 py-6"
              >
                <div className="flex min-w-0 flex-col gap-6">
                  {depsStatus === null ? (
                    <div className="flex flex-col items-center justify-center gap-4 py-12 text-center">
                      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">A verificar Driver Interception...</p>
                    </div>
                  ) : interceptionInstalled ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
                        <Check className="h-6 w-6" />
                      </div>
                      <p className="text-lg font-medium tracking-tight">Tudo pronto</p>
                      <p className="text-sm text-muted-foreground">
                        O Driver Interception está instalado e a funcionar corretamente.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
                        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/10 text-amber-500">
                          <TriangleAlert className="h-6 w-6" />
                        </div>
                        <p className="text-lg font-medium tracking-tight">Falta o Driver Interception</p>
                        <p className="text-sm text-muted-foreground max-w-sm">
                          O driver necessário para o bot controlar o jogo não foi detetado.
                        </p>
                      </div>

                      {depsLogs.length > 0 && (
                        <div className="overflow-hidden rounded-md border border-border">
                          <ScrollArea className="h-48">
                            <div className="space-y-1 p-4 font-mono text-xs text-muted-foreground">
                              {depsLogs.map((l, i) => (
                                <div key={i} className="whitespace-pre-wrap wrap-break-word">
                                  {l}
                                </div>
                              ))}
                              <div ref={logsEndRef} />
                            </div>
                          </ScrollArea>
                        </div>
                      )}

                      <div className="flex justify-center">
                        <Button
                          size="lg"
                          className="gap-2 w-full sm:w-auto"
                          onClick={handleInstallDeps}
                          disabled={depsInstalling}
                        >
                          {depsInstalling ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          Instalar Driver Interception
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </TabsContent>

              <TabsContent
                value="1"
                className="m-0 h-full min-w-0 overflow-y-auto px-6 py-6"
              >
                <div className="flex min-w-0 flex-col gap-6">
                  <div className="flex flex-col gap-2">
                    <p className="text-sm font-medium">
                      ORIENTAÇÕES IMPORTANTES PARA O BOT
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                      <li>
                        Certifique-se de que a janela do jogo está aberta e
                        visível.
                      </li>
                      <li>
                        O bot será iniciado automaticamente após um intervalo de
                        5 segundos.
                      </li>
                      <li>
                        Durante esse tempo, posicione-se perto do máximo número
                        de marcadores no jogo, e o rato deve estar a uma altura
                        em que os marcadores estão todos visíveis.
                      </li>
                      <li>
                        O bot irá interagir automaticamente com o jogo.
                      </li>
                      <li>
                        Para interromper o bot, pressione a tecla “Q” várias vezes a qualquer
                        momento.
                      </li>
                      <li>Por favor, não mexa no rato.</li>
                      <li>
                        Não desligue/ligue nenhum dispositivo ao computador
                        durante o uso do bot.
                      </li>
                    </ul>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      className="gap-2 cursor-pointer"
                      onClick={handleStartBot}
                      disabled={!canStartFromOrient}
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Começar
                    </Button>
                  </div>
                </div>
              </TabsContent>

              <TabsContent
                value="2"
                className="m-0 h-full min-w-0 overflow-y-auto px-6 py-6"
              >
                <div className="flex min-w-0 flex-col gap-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium">BOT</p>
                      <p className="text-sm text-muted-foreground">
                        O bot será iniciado dentro de alguns segundos… foca a
                        janela do jogo.
                      </p>
                    </div>
                    <Badge
                      variant={botRunning ? "default" : "secondary"}
                      className="font-mono text-[10px] uppercase tracking-wider"
                    >
                      {botRunning ? "a correr" : "parado"}
                    </Badge>
                  </div>

                  <div className="overflow-hidden rounded-md border border-border">
                    <ScrollArea className="h-72">
                      <div className="space-y-1 p-4 font-mono text-xs">
                        {botLogs.length === 0 ? (
                          <p className="text-muted-foreground">[LOGS]</p>
                        ) : (
                          botLogs.map((l, i) => (
                            <div
                              key={i}
                              className={
                                l.level === "error"
                                  ? "whitespace-pre-wrap wrap-break-word text-destructive"
                                  : "whitespace-pre-wrap wrap-break-word text-muted-foreground"
                              }
                            >
                              {l.line}
                            </div>
                          ))
                        )}
                        <div ref={logsEndRef} />
                      </div>
                    </ScrollArea>
                  </div>

                  <div className="flex justify-end gap-3">
                    {!botRunning && (
                      <Button
                        variant="outline"
                        onClick={async () => {
                          await handleStopBot();
                          setOpen(false);
                        }}
                        className="transition-all"
                      >
                        Sair
                      </Button>
                    )}
                    <Button
                      variant="destructive"
                      className="gap-2 transition-all"
                      onClick={handleStopBot}
                      disabled={!botRunning}
                    >
                      <Square className="h-4 w-4 fill-current" />
                      Parar Agente
                    </Button>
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
