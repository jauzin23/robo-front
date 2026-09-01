"use client";

import { usePathname } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import {
  MoonIcon,
  SunIcon,
  LayoutDashboardIcon,
  KeyRoundIcon,
  ServerIcon,
  ActivityIcon,
  ShieldCheckIcon,
  Settings2Icon,
  HashIcon,
} from "lucide-react";
import * as React from "react";

const routeConfig: Record<
  string,
  { title: string; subtitle?: string; icon: React.ReactNode }
> = {
  "/": {
    title: "Visão Geral",
    subtitle: "Métricas globais, sessões ativas e estado do sistema",
    icon: <LayoutDashboardIcon className="size-4 text-muted-foreground" />,
  },
  "/licencas": {
    title: "Gestão de Licenças",
    subtitle: "Criação, renovação e controlo de chaves HWID",
    icon: <KeyRoundIcon className="size-4 text-muted-foreground" />,
  },
  "/servidores": {
    title: "Servidores GTA & Modelos AI",
    subtitle: "Gestão de servidores e upload de pesos .pt encriptados",
    icon: <ServerIcon className="size-4 text-muted-foreground" />,
  },
  "/sessoes": {
    title: "Sessões e Execuções",
    subtitle: "Monitorização em tempo real das instâncias ativas",
    icon: <ActivityIcon className="size-4 text-muted-foreground" />,
  },
  "/auditoria": {
    title: "Logs de Auditoria",
    subtitle: "Registo histórico de ações administrativas e alterações",
    icon: <ShieldCheckIcon className="size-4 text-muted-foreground" />,
  },
  "/configuracoes": {
    title: "Configurações do Sistema",
    subtitle: "Estado da API, segurança e parâmetros gerais",
    icon: <Settings2Icon className="size-4 text-muted-foreground" />,
  },
};

export function SiteHeader({ title: customTitle }: { title?: string }) {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const pageInfo = routeConfig[pathname] || {
    title: customTitle || "Painel de Administração",
    icon: <HashIcon className="size-4 text-muted-foreground" />,
  };
  const title = customTitle || pageInfo.title;

  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/80 dark:border-white/[0.08] bg-background/95 backdrop-blur-md px-4 shadow-[0_1px_0_0_rgba(0,0,0,0.05)] dark:shadow-[0_1px_0_0_rgba(255,255,255,0.02)] select-none">
      {/* Left: Sidebar Trigger + Channel/View Title (Discord style) */}
      <div className="flex items-center gap-2.5 min-w-0">
        <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors rounded-md size-7 flex items-center justify-center" />

        <Separator
          orientation="vertical"
          className="h-3.5 w-px bg-border/60 dark:bg-white/10 self-center"
        />

        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 flex items-center justify-center">
            {pageInfo.icon}
          </span>
          <h1 className="text-xs sm:text-sm font-semibold tracking-tight text-foreground truncate">
            {title}
          </h1>
          {pageInfo.subtitle && (
            <>
              <span className="text-muted-foreground/40 text-xs hidden md:inline">
                |
              </span>
              <span className="text-xs text-muted-foreground hidden md:inline-block truncate max-w-sm lg:max-w-md font-normal">
                {pageInfo.subtitle}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Theme Toggle */}
      <div className="flex items-center gap-2">
        {mounted && (
          <Button
            variant="ghost"
            size="icon-xs"
            onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="size-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-white/[0.06] transition-colors"
            title="Alternar tema"
            aria-label="Alternar tema"
          >
            {theme === "dark" ? (
              <SunIcon className="size-3.5 text-amber-400" />
            ) : (
              <MoonIcon className="size-3.5 text-zinc-600 dark:text-zinc-400" />
            )}
          </Button>
        )}
      </div>
    </header>
  );
}

