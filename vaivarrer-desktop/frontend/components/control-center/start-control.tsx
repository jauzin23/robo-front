"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Monitor, Play, RefreshCw, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PreferencesPopover } from "@/components/settings/preferences-popover";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { getModels, type ServerInfo, resolveImageUrl } from "@/lib/api";
import { CheckStatus } from "@/bindings/vaivarrer-desktop/backend/updater/service";
import {
  GetConfig,
  SetSelectedServer,
} from "@/bindings/vaivarrer-desktop/backend/config/service";
import { GetOpenWindows } from "@/bindings/vaivarrer-desktop/backend/app/service";
import type { WindowEntry } from "@/bindings/vaivarrer-desktop/backend/app";

export function StartControl() {
  const router = useRouter();

  // Estados dos Servidores
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverStatuses, setServerStatuses] = useState<Record<string, string>>(
    {},
  );
  const [loadingServers, setLoadingServers] = useState(true);
  const [serverComboOpen, setServerComboOpen] = useState(false);

  // Estados das Janelas
  const [windows, setWindows] = useState<WindowEntry[]>([]);
  const [selectedHwnd, setSelectedHwnd] = useState<number | null>(null);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [windowComboOpen, setWindowComboOpen] = useState(false);

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId),
    [servers, selectedServerId],
  );

  const selectedWindow = useMemo(
    () => windows.find((w) => w.hwnd === selectedHwnd),
    [windows, selectedHwnd],
  );

  // 1. Carregar servidores e definições
  useEffect(() => {
    let active = true;
    setLoadingServers(true);

    Promise.all([
      GetConfig().catch(() => ({ selectedServerId: "" })),
      getModels(),
    ])
      .then(async ([cfg, srvs]) => {
        if (!active) return;
        setServers(srvs);

        const statuses: Record<string, string> = {};
        await Promise.all(
          srvs.map(async (s) => {
            statuses[s.id] = await CheckStatus(s.id, s.latest_bot?.version ?? "").catch(
              () => "ready",
            );
          }),
        );
        if (!active) return;
        setServerStatuses(statuses);

        if (
          cfg?.selectedServerId &&
          srvs.some((s) => s.id === cfg.selectedServerId)
        ) {
          setSelectedServerId(cfg.selectedServerId);
        } else {
          const firstReady = srvs.find((s) => statuses[s.id] === "ready");
          if (firstReady) {
            setSelectedServerId(firstReady.id);
            await SetSelectedServer(firstReady.id).catch(() => {});
          }
        }
      })
      .catch((err) => {
        console.error("Erro ao carregar configurações de servidores:", err);
      })
      .finally(() => {
        if (active) setLoadingServers(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // 2. Carregar janelas ativas
  const loadWindows = async () => {
    try {
      setLoadingWindows(true);
      const list = await GetOpenWindows();
      setWindows(list || []);

      const gameWin = list?.find((w) => w.is_game);
      if (gameWin) {
        setSelectedHwnd(gameWin.hwnd);
      } else {
        setSelectedHwnd(null);
      }
    } catch (e) {
      console.warn("Não foi possível enumerar janelas:", e);
    } finally {
      setLoadingWindows(false);
    }
  };

  useEffect(() => {
    void loadWindows();
  }, []);

  const isServerReady =
    selectedServerId && serverStatuses[selectedServerId] === "ready";

  const handleStartSession = () => {
    if (!selectedServerId) {
      toast.error("Seleciona um servidor primeiro.");
      return;
    }

    const status = serverStatuses[selectedServerId];
    if (status && status !== "ready") {
      toast.error("Servidor indisponível no momento.", {
        description: "Tenta selecionar outro servidor suportado ou verifica a tua ligação.",
      });
      return;
    }

    if (!selectedHwnd) {
      toast.error("Nenhuma janela do FiveM detetada.", {
        description: "Inicia o FiveM antes de arrancar a automação.",
      });
      return;
    }

    if (typeof window !== "undefined") {
      sessionStorage.setItem("target_hwnd", String(selectedHwnd || 0));
      sessionStorage.setItem(
        "target_window_title",
        selectedWindow?.title || "FiveM",
      );
    }

    router.push("/session");
  };

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
      {/* Seletores: Servidor e Janela */}
      <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        {/* Seletor de Servidor */}
        <Popover open={serverComboOpen} onOpenChange={setServerComboOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex-1 flex items-center justify-between gap-3 h-11 px-3.5 rounded-xl border border-border/70 bg-background/50 hover:bg-muted/40 hover:border-border transition-colors text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar className="size-6 border border-border/60 shrink-0">
                  {selectedServer?.logo_url && (
                    <AvatarImage
                      src={resolveImageUrl(selectedServer.logo_url)}
                      alt={selectedServer?.name || ""}
                      className="object-cover"
                    />
                  )}
                  <AvatarFallback className="text-[9px] font-semibold bg-muted">
                    {selectedServer?.name
                      ? selectedServer.name.substring(0, 2).toUpperCase()
                      : "SV"}
                  </AvatarFallback>
                </Avatar>
                <span className="text-xs font-medium text-foreground truncate">
                  {selectedServer ? selectedServer.name : "Selecionar servidor"}
                </span>
              </div>
              <ChevronsUpDown className="size-3.5 text-muted-foreground shrink-0 opacity-50" />
            </button>
          </PopoverTrigger>

          <PopoverContent className="w-[260px] p-0" align="start">
            <Command>
              <CommandInput
                placeholder="Procurar servidor..."
                className="text-xs"
              />
              <CommandList>
                <CommandEmpty>Nenhum servidor encontrado.</CommandEmpty>
                <CommandGroup heading="Servidores Suportados">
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
                          setServerComboOpen(false);
                        }}
                        className={cn(
                          "flex items-center justify-between text-xs py-2 cursor-pointer",
                          !isReady && "opacity-50 cursor-not-allowed",
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar className="size-6 border border-border ring-1 ring-border/50 shrink-0">
                            <AvatarImage
                              src={resolveImageUrl(server.logo_url)}
                              alt={server.name}
                              className="object-cover"
                            />
                            <AvatarFallback className="bg-secondary text-[9px] font-bold text-foreground">
                              {server.name.substring(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <span className="truncate">{server.name}</span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isReady ? (
                            <span className="text-[10px] text-muted-foreground/70">
                              Indisponível
                            </span>
                          ) : (
                            <Check
                              className={cn(
                                "size-3.5 text-primary",
                                selectedServerId === server.id
                                  ? "opacity-100"
                                  : "opacity-0",
                              )}
                            />
                          )}
                        </div>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {/* Seletor de Janela */}
        <Popover open={windowComboOpen} onOpenChange={setWindowComboOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex-1 flex items-center justify-between gap-3 h-11 px-3.5 rounded-xl border border-border/70 bg-background/50 hover:bg-muted/40 hover:border-border transition-colors text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Monitor className="size-4 text-muted-foreground shrink-0" />
                <span className="text-xs font-medium text-foreground truncate">
                  {selectedWindow ? selectedWindow.title : "Selecionar janela"}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(e) => {
                    e.stopPropagation();
                    void loadWindows();
                  }}
                  className="p-1 rounded-md text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  title="Atualizar lista de janelas"
                >
                  <RefreshCw
                    className={cn("size-3", loadingWindows && "animate-spin")}
                  />
                </span>
                <ChevronsUpDown className="size-3.5 text-muted-foreground opacity-50" />
              </div>
            </button>
          </PopoverTrigger>

          <PopoverContent className="w-[280px] p-0" align="start">
            <Command>
              <div className="flex items-center justify-between border-b border-border pr-2">
                <CommandInput
                  placeholder="Procurar janela..."
                  className="text-xs border-0"
                />
                <span
                  role="button"
                  tabIndex={0}
                  onClick={loadWindows}
                  className="p-1.5 rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Atualizar janelas"
                >
                  <RefreshCw
                    className={cn("size-3", loadingWindows && "animate-spin")}
                  />
                </span>
              </div>
              <CommandList>
                <CommandEmpty>Nenhuma janela encontrada.</CommandEmpty>
                <CommandGroup>
                  {windows.map((win) => (
                    <CommandItem
                      key={win.hwnd}
                      value={win.title}
                      onSelect={() => {
                        setSelectedHwnd(win.hwnd);
                        setWindowComboOpen(false);
                      }}
                      className="flex items-center justify-between text-xs py-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Monitor
                          className={cn(
                            "size-3.5 shrink-0",
                            win.is_game
                              ? "text-primary"
                              : "text-muted-foreground",
                          )}
                        />
                        <span className="truncate">{win.title}</span>
                      </div>
                      {selectedHwnd === win.hwnd && (
                        <Check className="size-3.5 text-primary shrink-0" />
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>

      {/* Ações: Preferências e Iniciar Agente */}
      <div className="flex items-center gap-2 shrink-0">
        <PreferencesPopover />

        <Button
          onClick={handleStartSession}
          disabled={!isServerReady}
          size="lg"
          className="h-11 px-6 rounded-xl text-xs font-semibold gap-2 shrink-0 shadow-xs cursor-pointer transition-all hover:shadow-md"
        >
          <Play className="size-3.5 fill-current" />
          <span>Iniciar Automação</span>
        </Button>
      </div>
    </div>
  );
}
