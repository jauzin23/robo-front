"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronsUpDown,
  Monitor,
} from "lucide-react";
import { PlayIcon, RefreshCwIcon } from "@/components/ui/icons";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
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
  GetSettings,
} from "@/bindings/vaivarrer-desktop/backend/config/service";
import { GetOpenWindows } from "@/bindings/vaivarrer-desktop/backend/app/service";
import type { WindowEntry } from "@/bindings/vaivarrer-desktop/backend/app";
import { UserSettings } from "@/bindings/vaivarrer-desktop/backend/config/models";
import { PreferencesPopover } from "@/components/settings/preferences-popover";

export function StartControl() {
  const router = useRouter();

  // Servidores
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null);
  const [servers, setServers] = useState<ServerInfo[]>([]);
  const [serverStatuses, setServerStatuses] = useState<Record<string, string>>({});
  const [loadingServers, setLoadingServers] = useState(true);
  const [serverComboOpen, setServerComboOpen] = useState(false);

  // Janelas
  const [windows, setWindows] = useState<WindowEntry[]>([]);
  const [selectedHwnd, setSelectedHwnd] = useState<number | null>(null);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [windowComboOpen, setWindowComboOpen] = useState(false);

  // Definições
  const [settings, setSettings] = useState<UserSettings | null>(null);

  const selectedServer = useMemo(
    () => servers.find((s) => s.id === selectedServerId),
    [servers, selectedServerId],
  );

  const selectedWindow = useMemo(
    () => windows.find((w) => w.hwnd === selectedHwnd),
    [windows, selectedHwnd],
  );

  // 1. Carregar definições e servidores
  useEffect(() => {
    let active = true;
    setLoadingServers(true);

    Promise.all([
      GetConfig().catch(() => ({ selectedServerId: "" })),
      getModels().catch(() => []),
      GetSettings().catch(() => null),
    ])
      .then(async ([cfg, srvsRaw, userSettings]) => {
        if (!active) return;
        const srvs = Array.isArray(srvsRaw) ? srvsRaw : [];
        setServers(srvs);
        if (userSettings) setSettings(userSettings);

        const statuses: Record<string, string> = {};
        await Promise.all(
          srvs.map(async (s) => {
            statuses[s.id] = await CheckStatus(
              s.id,
              s.latest_bot?.version ?? "",
            ).catch(() => "ready");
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
        console.error("Erro ao carregar servidores:", err);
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

  const handleStartAutomation = () => {
    if (!selectedServerId) {
      toast.error("Seleciona um servidor primeiro.");
      return;
    }

    const status = serverStatuses[selectedServerId];
    if (status && status !== "ready") {
      toast.error("Servidor indisponível no momento.", {
        description: "Tenta selecionar outro servidor suportado.",
      });
      return;
    }

    if (!selectedHwnd) {
      toast.warning("FiveM não detetado", {
        description: "Certifica-te de que o FiveM está aberto antes de arrancar.",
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
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 w-full">
      {/* Grupo de Configurações da Sessão (Servidor, Janela Alvo, Definições) */}
      <div className="flex flex-1 items-center gap-2 min-w-0">
        {/* 1. Seletor de Servidor */}
        <Popover open={serverComboOpen} onOpenChange={setServerComboOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex-1 flex items-center justify-between gap-2 h-9 px-3 rounded-xl border border-input bg-background/50 hover:bg-muted/40 transition-colors text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring cursor-pointer min-w-0 select-none shadow-xs",
                serverComboOpen && "border-ring ring-1 ring-ring/50",
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0 overflow-hidden">
                <Avatar className="size-5 rounded-full border border-border/70 shrink-0">
                  {selectedServer?.logo_url && (
                    <AvatarImage
                      src={resolveImageUrl(selectedServer.logo_url)}
                      alt={selectedServer?.name || ""}
                      className="object-cover"
                    />
                  )}
                  <AvatarFallback className="text-[9px] font-semibold bg-muted text-foreground">
                    {selectedServer?.name
                      ? selectedServer.name.substring(0, 2).toUpperCase()
                      : "SV"}
                  </AvatarFallback>
                </Avatar>
                <span className="text-xs font-medium text-foreground truncate">
                  {selectedServer ? selectedServer.name : "Selecionar servidor"}
                </span>
              </div>
              <ChevronsUpDown className="size-3.5 text-muted-foreground/60 shrink-0" />
            </button>
          </PopoverTrigger>

          <PopoverContent className="w-[280px] p-0 rounded-xl" align="start">
            <Command className="rounded-xl">
              <CommandInput
                placeholder="Procurar servidor..."
                className="text-xs"
              />
              <CommandList>
                {loadingServers && (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                    <RefreshCwIcon loading size={14} className="text-primary" />
                    <span>A carregar servidores...</span>
                  </div>
                )}
                {!loadingServers && (
                  <>
                    <CommandEmpty>Nenhum servidor encontrado.</CommandEmpty>
                    <CommandGroup heading="Servidores Suportados">
                      {(Array.isArray(servers) ? servers : []).map((server) => {
                        if (!server || !server.id) return null;
                        const status = serverStatuses[server.id] || "not_installed";
                        const isReady = status === "ready";
                        const serverName = server.name || "Servidor";
                        const initials = serverName.substring(0, 2).toUpperCase();

                        return (
                          <CommandItem
                            key={server.id}
                            value={serverName}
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
                              <Avatar className="size-6 border border-border shrink-0">
                                <AvatarImage
                                  src={resolveImageUrl(server.logo_url)}
                                  alt={serverName}
                                  className="object-cover"
                                />
                                <AvatarFallback className="bg-secondary text-[9px] font-bold text-foreground">
                                  {initials}
                                </AvatarFallback>
                              </Avatar>
                              <span className="truncate text-xs font-medium">{serverName}</span>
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
                  </>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        {/* 2. Seletor de Janela Alvo */}
        <Popover open={windowComboOpen} onOpenChange={setWindowComboOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                "flex-1 flex items-center justify-between gap-2 h-9 px-3 rounded-xl border border-input bg-background/50 hover:bg-muted/40 transition-colors text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring cursor-pointer min-w-0 select-none shadow-xs",
                windowComboOpen && "border-ring ring-1 ring-ring/50",
              )}
            >
              <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                <Monitor className="size-4 text-muted-foreground shrink-0" />
                <span className="text-xs font-medium text-foreground truncate">
                  {selectedWindow ? selectedWindow.title : "Nenhuma janela"}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {selectedWindow?.is_game && (
                  <span
                    className="size-1.5 rounded-full bg-emerald-500 shrink-0"
                    title="FiveM detetado"
                  />
                )}
                <ChevronsUpDown className="size-3.5 text-muted-foreground/60 shrink-0" />
              </div>
            </button>
          </PopoverTrigger>

          <PopoverContent className="w-[300px] p-0 rounded-xl" align="start">
            <Command className="rounded-xl">
              <div className="flex items-center justify-between border-b border-border px-2">
                <CommandInput
                  placeholder="Procurar janela..."
                  className="text-xs border-0"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={loadWindows}
                  className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Atualizar janelas"
                >
                  <RefreshCwIcon
                    loading={loadingWindows}
                    size={12}
                  />
                </Button>
              </div>
              <CommandList>
                <CommandEmpty>Nenhuma janela encontrada.</CommandEmpty>
                <CommandGroup heading="Janelas Abertas">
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
                              ? "text-primary font-medium"
                              : "text-muted-foreground",
                          )}
                        />
                        <span
                          className={cn(
                            "truncate text-xs font-medium",
                            win.is_game && "font-semibold text-foreground",
                          )}
                        >
                          {win.title}
                        </span>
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

        {/* 3. Botão de Definições */}
        <PreferencesPopover
          settings={settings}
          onSettingsChange={(newSettings) => setSettings(newSettings)}
        />
      </div>

      {/* Ação Primária: Iniciar Automação */}
      <div className="shrink-0 flex items-center">
        <Button
          onClick={handleStartAutomation}
          disabled={!isServerReady}
          size="default"
          className="h-9 px-4 rounded-xl text-xs font-semibold gap-2 shadow-xs cursor-pointer shrink-0 transition-all hover:shadow-sm"
          title="Iniciar Automação"
        >
          <PlayIcon size={14} className="shrink-0" />
          <span>Iniciar Automação</span>
        </Button>
      </div>
    </div>
  );
}
