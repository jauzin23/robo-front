"use client";
import { useEffect, useState, useCallback } from "react";
import { usePathname } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { useUpdaterContext } from "@/components/updater-context";

const HIDE_HEADER_PATHS = ["/login"];

export function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { isReady: updaterReady } = useUpdaterContext();

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    window.addEventListener("contextmenu", handleContextMenu);
    return () => {
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, []);

  const hideHeader =
    !updaterReady || HIDE_HEADER_PATHS.some((p) => pathname.startsWith(p));

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {!hideHeader && <AppHeader />}
      <div className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden">
        {children}
      </div>
    </div>
  );
}
