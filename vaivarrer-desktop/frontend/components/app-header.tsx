"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LogOut, User } from "lucide-react";

import { cn } from "@/lib/utils";
import { clienteMe, type ClientePerfil, clearClientTokens } from "@/lib/api";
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
import { EventsOn, EventsOff } from "@/wailsjs/runtime/runtime";
import { WindowControls } from "@/components/window-controls";

const NAV = [
  { href: "/", label: "Centro de Controlo" },
  { href: "/servers", label: "Servidores" },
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

export function AppHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<ClientePerfil | null>(null);

  const fetchProfile = () => {
    clienteMe()
      .then((data) => setProfile(data))
      .catch(() => setProfile(null));
  };

  const handleLogout = async () => {
    await clearClientTokens();
    router.push("/login");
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
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("")
      .slice(0, 2) || "VV";

  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-border/80 dark:border-white/[0.08] bg-background/95 backdrop-blur shadow-[0_1px_0_0_rgba(0,0,0,0.05)] dark:shadow-[0_1px_0_0_rgba(255,255,255,0.02)] select-none"
      style={{ "--wails-draggable": "drag" } as any}
    >
      <div className="flex h-11 items-center justify-between pl-4 pr-1">
        {/* Left: Brand + Navigation (Discord Channel / Tab style) */}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 no-drag rounded-md px-1.5 py-1 text-foreground transition-opacity hover:opacity-80 focus:outline-none"
          >
            <LogoSvg className="h-5 w-5 shrink-0" />
            <span className="text-xs font-semibold tracking-tight text-foreground">
              VaiVarrer
            </span>
          </Link>

          <Separator
            orientation="vertical"
            className="h-3.5 w-px bg-border/60 dark:bg-white/10 hidden sm:block"
          />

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
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-all",
                    active
                      ? "bg-white/[0.08] text-foreground font-semibold shadow-2xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Right: User Profile + Window Controls */}
        <div className="flex items-center gap-1.5 no-drag">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 gap-1.5 rounded-full px-2 text-xs font-normal text-muted-foreground hover:bg-white/[0.06] hover:text-foreground focus:outline-none"
              >
                <div className="relative flex items-center justify-center">
                  <Avatar className="h-5 w-5">
                    <AvatarFallback className="bg-secondary text-[9px] font-medium text-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <span className="absolute -bottom-0.5 -right-0.5 size-1.5 rounded-full bg-emerald-500 ring-1 ring-background" />
                </div>
                <span className="hidden md:inline-block max-w-[100px] truncate text-xs">
                  {displayName}
                </span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{displayName}</span>
                  {profile?.chave_tipo && (
                    <Badge
                      variant="secondary"
                      className="font-mono text-[10px] uppercase tracking-wider"
                    >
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
                <Link href="/profile" className="cursor-pointer">
                  <User className="mr-2 h-4 w-4" />
                  Perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleLogout}
                className="cursor-pointer text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 h-4 w-4" />
                Terminar sessão
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Separator
            orientation="vertical"
            className="h-3.5 w-px bg-border/60 dark:bg-white/10"
          />

          <WindowControls />
        </div>
      </div>
    </header>
  );
}
