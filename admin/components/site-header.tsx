"use client";

import * as React from "react";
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

const routeConfig: Record<
  string,
  { title: string; subtitle?: string; icon: React.ReactNode }
> = {
  "/": {
    title: "Visão Geral",
    subtitle: "Estado das instâncias, licenças e modelos",
    icon: <LayoutDashboardIcon className="size-4 text-muted-foreground" />,
  },
  "/licencas": {
    title: "Gestão de Licenças",
    subtitle: "Criação, renovação e controlo de vínculos HWID",
    icon: <KeyRoundIcon className="size-4 text-muted-foreground" />,
  },
  "/servidores": {
    title: "Servidores e Modelos",
    subtitle: "Servidores GTA e modelos de visão computorizada",
    icon: <ServerIcon className="size-4 text-muted-foreground" />,
  },
  "/sessoes": {
    title: "Sessões e Execuções",
    subtitle: "Monitorização em tempo real das instâncias ativas",
    icon: <ActivityIcon className="size-4 text-muted-foreground" />,
  },
  "/auditoria": {
    title: "Logs de Auditoria",
    subtitle: "Registo histórico de ações administrativas",
    icon: <ShieldCheckIcon className="size-4 text-muted-foreground" />,
  },
  "/configuracoes": {
    title: "Configurações",
    subtitle: "Conexão com a API e parâmetros do sistema",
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
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-4 select-none">
      <div className="flex items-center gap-3 min-w-0">
        <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground transition-colors rounded-md size-9 flex items-center justify-center focus-visible:ring-2 focus-visible:ring-ring" />

        <Separator
          orientation="vertical"
          className="h-4 w-px bg-border self-center"
        />

        <div className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 flex items-center justify-center">
            {pageInfo.icon}
          </span>
          <h1 className="text-sm font-semibold tracking-tight text-foreground truncate">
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

      <div className="flex items-center gap-2">
        {mounted && (
          <Button
            variant="ghost"
            size="icon"
            onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="size-9 rounded-md text-muted-foreground hover:text-foreground transition-colors"
            title="Alternar tema"
            aria-label="Alternar tema"
          >
            {theme === "dark" ? (
              <SunIcon className="size-4 text-foreground" />
            ) : (
              <MoonIcon className="size-4 text-foreground" />
            )}
          </Button>
        )}
      </div>
    </header>
  );
}
