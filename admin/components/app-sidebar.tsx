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
      title: "Licenças & Utilizadores",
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
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={navData.navMain} />
        <NavSecondary items={navData.navSecondary} className="mt-auto" />
      </SidebarContent>
    </Sidebar>
  );
}
