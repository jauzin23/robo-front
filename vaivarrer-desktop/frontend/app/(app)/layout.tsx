"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { AppHeader } from "@/components/app-header";
import { restoreSession, clienteMe, clearClientTokens } from "@/lib/api";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [allowed, setAllowed] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      let ok = false;
      try {
        await clienteMe();
        ok = true;
      } catch {
        ok = await restoreSession();
      }

      if (!ok) {
        await clearClientTokens();
        router.replace("/login");
      } else {
        setAllowed(true);
      }
      setChecked(true);
    }
    checkAuth();
  }, [router]);

  if (!checked || !allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground font-sans">
        <div className="flex items-center gap-2.5">
          <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <span>A verificar sessão...</span>
        </div>
      </div>
    );
  }

  const isSessionPage = pathname === "/session";

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <AppHeader />
      <div className="flex-1 overflow-y-auto">
        <main className="flex min-h-full flex-col">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="flex-1"
            >
              {children}
            </motion.div>
          </AnimatePresence>
          {!isSessionPage && (
            <footer className="mt-auto border-t border-border/60 bg-muted/20">
              <div className="mx-auto flex w-full max-w-5xl flex-col items-center justify-between gap-2 px-6 py-3 text-xs text-muted-foreground sm:flex-row">
                <p className="font-mono text-[11px]">
                  © {new Date().getFullYear()}
                </p>
                <p className="font-mono text-[11px]">by jauzin23</p>
              </div>
            </footer>
          )}
        </main>
      </div>
    </div>
  );
}
