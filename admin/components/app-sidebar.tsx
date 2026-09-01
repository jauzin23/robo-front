"use client";

import * as React from "react";
import { NavMain } from "@/components/nav-main";
import { NavSecondary } from "@/components/nav-secondary";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import {
  LayoutDashboardIcon,
  KeyRoundIcon,
  ServerIcon,
  ActivityIcon,
  ShieldCheckIcon,
  Settings2Icon,
  CpuIcon,
  RadioIcon,
} from "lucide-react";

const navData = {
  navMain: [
    {
      title: "Visão Geral",
      url: "/",
      icon: <LayoutDashboardIcon className="size-4" />,
    },
    {
      title: "Licenças",
      url: "/licencas",
      icon: <KeyRoundIcon className="size-4" />,
    },
    {
      title: "Servidores GTA",
      url: "/servidores",
      icon: <ServerIcon className="size-4" />,
    },
    {
      title: "Sessões Ativas",
      url: "/sessoes",
      icon: <ActivityIcon className="size-4" />,
    },
    {
      title: "Logs de Auditoria",
      url: "/auditoria",
      icon: <ShieldCheckIcon className="size-4" />,
    },
  ],
  navSecondary: [
    {
      title: "Configurações",
      url: "/configuracoes",
      icon: <Settings2Icon className="size-4" />,
    },
  ],
};

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="data-[slot=sidebar-menu-button]:p-1.5!"
              href="/"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <CpuIcon className="size-4.5" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold tracking-tight">
                  VaiVarrer
                </span>
                <span className="truncate text-xs text-muted-foreground font-mono">
                  Admin Console v2.0
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navData.navMain} />
        <NavSecondary items={navData.navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter className="border-t p-3">
        <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex size-2 rounded-full bg-emerald-500"></span>
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">API Node:3001</span>
          </div>
          <span className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground border">
            MVP
          </span>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
