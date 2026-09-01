"use client";

import { usePathname } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { MoonIcon, SunIcon, ShieldCheckIcon, RadioIcon } from "lucide-react";
import * as React from "react";

const routeTitles: Record<string, { title: string; subtitle?: string }> = {
  "/": { title: "Visão Geral", subtitle: "Métricas globais, sessões ativas e estado do sistema" },
  "/licencas": { title: "Gestão de Licenças", subtitle: "Criação, renovação e controlo de chaves HWID" },
  "/servidores": { title: "Servidores GTA & Modelos AI", subtitle: "Gestão de servidores e upload de pesos .pt encriptados" },
  "/sessoes": { title: "Sessões e Execuções", subtitle: "Monitorização em tempo real das instâncias ativas" },
  "/auditoria": { title: "Logs de Auditoria", subtitle: "Registo histórico de ações administrativas e alterações" },
  "/configuracoes": { title: "Configurações do Sistema", subtitle: "Estado da API, segurança e parâmetros gerais" },
};

export function SiteHeader({ title: customTitle }: { title?: string }) {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const pageInfo = routeTitles[pathname] || { title: customTitle || "Painel de Administração" };
  const title = customTitle || pageInfo.title;

  return (
    <header className="flex h-(--header-height) shrink-0 items-center justify-between gap-2 border-b bg-background/80 backdrop-blur-md px-4 lg:px-6 transition-[width,height] ease-linear">
      <div className="flex items-center gap-3 min-w-0">
        <SidebarTrigger className="-ml-1 text-muted-foreground hover:text-foreground transition-colors" />
        <Separator orientation="vertical" className="h-4 w-px bg-border self-center" />
        <div className="flex flex-col min-w-0">
          <h1 className="text-sm font-semibold tracking-tight sm:text-base truncate">{title}</h1>
          {pageInfo.subtitle && (
            <span className="text-[11px] text-muted-foreground hidden sm:block truncate">
              {pageInfo.subtitle}
            </span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {/* Status indicator */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-muted/40 text-xs font-mono">
          <span className="relative flex size-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
          </span>
          <span className="text-muted-foreground font-sans text-[11px]">Sistema Operacional</span>
        </div>

        {/* Theme Toggle */}
        {mounted && (
          <Button
            variant="ghost"
            size="icon-sm"
            onPress={() => setTheme(theme === "dark" ? "light" : "dark")}
            className="rounded-full text-muted-foreground hover:text-foreground"
            aria-label="Alternar tema"
          >
            {theme === "dark" ? (
              <SunIcon className="size-4 text-amber-400" />
            ) : (
              <MoonIcon className="size-4 text-zinc-700" />
            )}
          </Button>
        )}
      </div>
    </header>
  );
}
