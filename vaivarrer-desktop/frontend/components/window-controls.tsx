"use client";

import * as React from "react";
import {
  WindowMinimise,
  WindowToggleMaximise,
  WindowIsMaximised,
  Quit,
} from "@/wailsjs/runtime/runtime";
import { cn } from "@/lib/utils";

export function WindowControls({ className }: { className?: string }) {
  const [isMaximized, setIsMaximized] = React.useState(false);

  React.useEffect(() => {
    // Check initial maximized state
    try {
      if (typeof window !== "undefined" && (window as any).runtime?.WindowIsMaximised) {
        WindowIsMaximised().then((max) => {
          if (typeof max === "boolean") setIsMaximized(max);
        }).catch(() => {});
      }
    } catch {
      // Browser preview mode fallback
    }

    const handleResize = () => {
      try {
        if (typeof window !== "undefined" && (window as any).runtime?.WindowIsMaximised) {
          WindowIsMaximised().then((max) => {
            if (typeof max === "boolean") setIsMaximized(max);
          }).catch(() => {});
        }
      } catch {
        // Browser fallback
      }
    };

    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleMinimize = () => {
    try {
      WindowMinimise();
    } catch (e) {
      console.log("[WindowControls] WindowMinimise", e);
    }
  };

  const handleToggleMaximize = () => {
    try {
      WindowToggleMaximise();
      setIsMaximized((prev) => !prev);
    } catch (e) {
      console.log("[WindowControls] WindowToggleMaximise", e);
    }
  };

  const handleClose = () => {
    try {
      Quit();
    } catch (e) {
      console.log("[WindowControls] Quit", e);
    }
  };

  return (
    <div
      className={cn("flex items-center no-drag h-full select-none", className)}
      style={{ "--wails-draggable": "no-drag" } as React.CSSProperties}
    >
      {/* Minimize Button */}
      <button
        type="button"
        title="Minimizar"
        aria-label="Minimizar janela"
        onClick={handleMinimize}
        className="inline-flex h-8 w-10 items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors focus:outline-none"
      >
        <svg
          width="10"
          height="1"
          viewBox="0 0 10 1"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none"
        >
          <rect width="10" height="1" fill="currentColor" />
        </svg>
      </button>

      {/* Maximize / Restore Button */}
      <button
        type="button"
        title={isMaximized ? "Restaurar" : "Maximizar"}
        aria-label={isMaximized ? "Restaurar janela" : "Maximizar janela"}
        onClick={handleToggleMaximize}
        className="inline-flex h-8 w-10 items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] active:bg-white/[0.12] transition-colors focus:outline-none"
      >
        {isMaximized ? (
          /* Restore icon: two overlapping squares */
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="pointer-events-none"
          >
            <path
              d="M2.5 2.5V0.5H9.5V7.5H7.5M0.5 2.5H7.5V9.5H0.5V2.5Z"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
        ) : (
          /* Maximize icon: single square */
          <svg
            width="10"
            height="10"
            viewBox="0 0 10 10"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="pointer-events-none"
          >
            <rect
              x="0.5"
              y="0.5"
              width="9"
              height="9"
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
        )}
      </button>

      {/* Close Button */}
      <button
        type="button"
        title="Fechar"
        aria-label="Fechar aplicação"
        onClick={handleClose}
        className="inline-flex h-8 w-10 items-center justify-center text-zinc-400 hover:text-white hover:bg-[#e81123] active:bg-[#f1707a] transition-colors focus:outline-none"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 10 10"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none"
        >
          <path
            d="M0.5 0.5L9.5 9.5M9.5 0.5L0.5 9.5"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  );
}

