"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { PlusIcon } from "lucide-react";

export function NavMain({
  items,
  onQuickAction,
}: {
  items: {
    title: string;
    url: string;
    icon?: React.ReactNode;
    badge?: string | number;
  }[];
  onQuickAction?: () => void;
}) {
  const pathname = usePathname();

  return (
    <SidebarGroup>
      <SidebarGroupContent className="flex flex-col gap-2">
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center gap-2">
            <SidebarMenuButton
              href="/licencas"
              tooltip="Criar Nova Licença"
              className="min-w-8 bg-primary text-primary-foreground duration-200 ease-linear hover:bg-primary/90 hover:text-primary-foreground active:bg-primary/90 active:text-primary-foreground font-medium shadow-xs"
            >
              <PlusIcon className="size-4" />
              <span>Nova Licença</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <SidebarMenu>
          {items.map((item) => {
            const isActive =
              item.url === "/"
                ? pathname === "/"
                : pathname === item.url || pathname.startsWith(`${item.url}/`);

            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  href={item.url}
                  tooltip={item.title}
                  isActive={isActive}
                  className={isActive ? "font-medium text-foreground bg-sidebar-accent" : "text-muted-foreground hover:text-foreground"}
                >
                  {item.icon}
                  <span>{item.title}</span>
                  {item.badge !== undefined && (
                    <span className="ml-auto rounded-md bg-muted px-1.5 py-0.5 text-xs font-mono font-medium text-muted-foreground">
                      {item.badge}
                    </span>
                  )}
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
