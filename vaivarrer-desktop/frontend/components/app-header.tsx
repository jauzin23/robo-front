"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { UserIcon, LogoutIcon } from "@/components/ui/icons";

import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import {
  clienteMe,
  getCachedProfile,
  type ClientePerfil,
  clearClientTokens,
  PROFILE_UPDATED_EVENT,
} from "@/lib/api";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Events, Window } from "@wailsio/runtime";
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

export function AppHeader({ minimal = false }: { minimal?: boolean } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<ClientePerfil | null>(
    getCachedProfile,
  );

  const fetchProfile = (force = false) => {
    clienteMe(force)
      .then((data) => setProfile(data))
      .catch(() => setProfile(null));
  };

  const handleLogout = async () => {
    await clearClientTokens();
    router.push("/login");
  };

  useEffect(() => {
    fetchProfile();

    const handleProfileUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<ClientePerfil | null>;
      if (customEvent.detail) {
        setProfile(customEvent.detail);
      } else if (customEvent.detail === null) {
        setProfile(null);
      } else {
        fetchProfile();
      }
    };

    window.addEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);

    const handleOnline = () => {
      fetchProfile(true);
    };
    window.addEventListener("online", handleOnline);

    let offWails: (() => void) | undefined;
    try {
      offWails = Events.On("profile-updated", (event?: any) => {
        if (event?.data) {
          setProfile(event.data);
        } else {
          fetchProfile();
        }
      });
    } catch {
      // Browser preview mode
    }

    return () => {
      window.removeEventListener(PROFILE_UPDATED_EVENT, handleProfileUpdated);
      window.removeEventListener("online", handleOnline);
      if (offWails) {
        offWails();
      }
    };
  }, []);

  useEffect(() => {
    if (!profile) {
      const cached = getCachedProfile();
      if (cached?.nome_utilizador) {
        setProfile(cached);
      }
    }
  }, [pathname, profile]);

  const displayName = profile?.nome_utilizador ?? "Utilizador";
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("")
      .slice(0, 2) || "VV";

  const licenseLabel =
    profile?.chave_tipo === "vitalicio" || (!profile?.expira_em && profile)
      ? "Vitalício"
      : profile?.expira_em
        ? new Date(profile.expira_em).toLocaleDateString("pt-PT")
        : (profile?.chave_tipo ?? null);

  const handleHeaderDoubleClick = (e: React.MouseEvent) => {
    if (
      (e.target as HTMLElement).closest(".no-drag, button, a, input, select")
    ) {
      return;
    }
    try {
      Window.ToggleMaximise();
    } catch {}
  };

  return (
    <header
      className="sticky top-0 z-40 w-full shrink-0 border-b border-border bg-background/95 backdrop-blur-sm select-none px-1"
      style={{ "--wails-draggable": "drag" } as any}
      onDoubleClick={handleHeaderDoubleClick}
    >
      <div className="flex h-11 w-full items-center justify-between">
        {/* Lado Esquerdo*/}
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            style={{ "--wails-draggable": "no-drag" } as React.CSSProperties}
            className="flex items-center gap-2 no-drag rounded-md px-1.5 py-1 text-foreground transition-opacity hover:opacity-80 focus-visible:outline-hidden"
          >
            <LogoSvg className="size-5 shrink-0" />
            <span className="text-xs font-semibold tracking-tight text-foreground">
              VaiVarrer
            </span>
          </Link>

          {!minimal &&
            profile?.nome_utilizador &&
            (pathname === "/session" ? (
              <div className="flex items-center gap-2"></div>
            ) : (
              <>
                <Separator
                  orientation="vertical"
                  className="h-3.5 w-px bg-border"
                />

                <nav
                  className="flex items-center gap-1 no-drag"
                  data-wails-no-drag="true"
                  style={
                    { "--wails-draggable": "no-drag" } as React.CSSProperties
                  }
                >
                  {NAV.map((item) => {
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        prefetch={true}
                        data-wails-no-drag="true"
                        onClick={(e) => {
                          if (pathname !== item.href) {
                            router.push(item.href);
                          }
                        }}
                        style={
                          {
                            "--wails-draggable": "no-drag",
                          } as React.CSSProperties
                        }
                        className={cn(
                          "relative rounded-md px-3 py-1 text-xs font-medium transition-colors no-drag cursor-pointer",
                          active
                            ? "text-foreground font-semibold"
                            : "text-muted-foreground hover:text-foreground hover:bg-secondary/40",
                        )}
                      >
                        {active && (
                          <motion.div
                            layoutId="active-nav-tab"
                            className="absolute inset-0 rounded-md bg-secondary shadow-xs pointer-events-none"
                            transition={{
                              type: "spring",
                              stiffness: 500,
                              damping: 38,
                            }}
                          />
                        )}
                        <span className="relative z-10 text-xs font-medium pointer-events-none">
                          {item.label}
                        </span>
                      </Link>
                    );
                  })}
                </nav>
              </>
            ))}
        </div>

        {/* Right: User Profile + Window Controls */}
        <div
          className="flex items-center gap-2 no-drag"
          style={{ "--wails-draggable": "no-drag" } as React.CSSProperties}
        >
          {!minimal && profile?.nome_utilizador && (
            <>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="size-7 rounded-full p-0 transition-transform active:scale-95 hover:ring-2 hover:ring-primary/20 focus-visible:outline-hidden"
                    aria-label="Menu de utilizador"
                  >
                    <Avatar className="size-7">
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className="w-56 p-1.5 rounded-xl border border-border shadow-md bg-popover"
                >
                  {/* User identity header */}
                  <div className="flex items-center gap-2.5 px-2 py-1.5">
                    <Avatar className="size-8 shrink-0">
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                      <span className="text-xs font-semibold text-foreground truncate leading-none">
                        {displayName}
                      </span>
                      {licenseLabel && (
                        <div className="flex items-center min-w-0">
                          <Badge
                            variant="outline"
                            className="font-mono text-[9px] uppercase px-1.5 border-primary/30 text-primary bg-primary/5 shrink-0 font-medium h-4 inline-flex items-center leading-none"
                          >
                            {licenseLabel}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>

                  <DropdownMenuSeparator className="my-1" />

                  <DropdownMenuItem
                    asChild
                    className="rounded-lg text-xs py-1.5 cursor-pointer"
                  >
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 w-full"
                    >
                      <UserIcon size={14} className="text-muted-foreground" />
                      <span>Conta</span>
                    </Link>
                  </DropdownMenuItem>

                  <DropdownMenuSeparator className="my-1" />

                  <DropdownMenuItem
                    variant="destructive"
                    onClick={handleLogout}
                    className="rounded-lg text-xs py-1.5 cursor-pointer"
                  >
                    <LogoutIcon size={14} />
                    <span>Terminar sessão</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Separator
                orientation="vertical"
                className="h-3.5 w-px bg-border"
              />
            </>
          )}

          <WindowControls />
        </div>
      </div>
    </header>
  );
}
