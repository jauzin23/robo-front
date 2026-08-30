"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, User } from "lucide-react";

import { cn } from "@/lib/utils";
import { clienteMe, type ClientePerfil } from "@/lib/api";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";

const NAV = [
  { href: "/", label: "Centro de Controlo" },
  { href: "/servers", label: "Servidores" },
  { href: "/dependencies", label: "Dependências" },
  { href: "/guide", label: "Guia" },
];

export function LogoSvg({
  className,
}: {
  viewBox?: string;
  className: string;
}) {
  return (
    <img
      src="/app-logo.png"
      alt="VaiVarrer"
      className={cn("object-contain", className)}
    />
  );
}

import { EventsOn, EventsOff } from "@/wailsjs/runtime/runtime";
import { WindowControls } from "@/components/window-controls";

export function AppHeader() {
  const pathname = usePathname();
  const [profile, setProfile] = useState<ClientePerfil | null>(null);

  const fetchProfile = () => {
    clienteMe()
      .then((data) => setProfile(data))
      .catch(() => setProfile(null));
  };

  useEffect(() => {
    fetchProfile();

    const off = EventsOn("profile-updated", () => {
      fetchProfile();
    });

    return () => {
      EventsOff("profile-updated");
      void off;
    };
  }, []);

  const displayName = profile?.nome_utilizador ?? "Utilizador";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 2) || "VV";

  return (
    <header 
      className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60 select-none"
      style={{ "--wails-draggable": "drag" } as any}
    >
      <div className="mx-auto flex h-14 items-center gap-6 px-6 pr-3">
        <Link href="/" className="flex items-center gap-2 no-drag">
          <div className="flex h-8 w-8 items-center justify-center overflow-hidden text-foreground">
            <LogoSvg viewBox="0 0 1500 1500" className="h-10 w-10 shrink-0" />
          </div>
        </Link>

        <Separator orientation="vertical" className="hidden h-5 sm:block" />

        <nav className="hidden items-center gap-1 sm:flex no-drag">
          {NAV.map((item) => {
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                {active && (
                  <span
                    className="absolute inset-x-3 -bottom-3.25 h-px bg-foreground"
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild className="no-drag">
              <Button variant="ghost" size="sm" className="h-8 w-8 rounded-full p-0">
                <Avatar className="h-6 w-6">
                  <AvatarFallback className="bg-secondary text-[10px] font-medium">
                    {initials}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{displayName}</span>
                  {profile?.chave_tipo && (
                    <Badge variant="secondary" className="font-mono text-[10px] uppercase tracking-wider">
                      {profile.chave_tipo}
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-xs font-normal text-muted-foreground">
                  {profile?.pais ?? "-"} · {profile?.fuso_horario ?? "-"}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/profile">
                  <User className="mr-2 h-4 w-4" />
                  Perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/login">
                  <LogOut className="mr-2 h-4 w-4" />
                  Terminar sessão
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <WindowControls className="ml-1 border-l border-border/50 pl-2" />
        </div>
      </div>
    </header>
  );
}
