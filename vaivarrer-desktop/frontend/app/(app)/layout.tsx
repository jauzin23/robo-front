"use client";

import type React from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/app-header";
import { restoreSession, clienteMe } from "@/lib/api";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [allowed, setAllowed] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    async function checkAuth() {
      const token = localStorage.getItem("cliente_access_token");
      let ok = false;

      if (token) {
        try {
          await clienteMe();
          ok = true;
        } catch {
          ok = await restoreSession();
        }
      } else {
        ok = await restoreSession();
      }

      if (!ok) {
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
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        A verificar sessão...
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <AppHeader />
      <div className="flex-1 overflow-y-auto">
        <main className="flex min-h-full flex-col">
          <div className="flex-1">{children}</div>
          <footer className="mt-auto border-t border-border">
            <div className="mx-auto flex w-full flex-col items-center justify-between gap-2 px-6 py-4 text-xs text-muted-foreground sm:flex-row">
              <p className="font-mono">© {new Date().getFullYear()} · Portugal</p>
              <p className="font-mono">Todos os direitos reservados</p>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
