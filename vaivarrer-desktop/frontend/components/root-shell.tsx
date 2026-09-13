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

    const handleKeyDown = (e: KeyboardEvent) => {
      // Bloquear F12
      if (e.key === "F12") {
        e.preventDefault();
        return;
      }
      // Bloquear Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        ["I", "i", "J", "j", "C", "c"].includes(e.key)
      ) {
        e.preventDefault();
        return;
      }
      // Bloquear Ctrl+U (Ver Código-Fonte)
      if ((e.ctrlKey || e.metaKey) && (e.key === "u" || e.key === "U")) {
        e.preventDefault();
        return;
      }
    };

    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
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
